// Sales Samurai — Slack channel adapter.
//
// Gating: a Slack bot only receives DMs / mentions from members of the workspace
// it's installed in, so workspace membership IS the access gate (naturally
// exclusive). No access code needed here.
//
// Flow: Slack posts an event -> we verify the signature -> dedupe retries ->
// call the shared coach() -> post the reply back with the bot token.
// Synchronous (works on any Netlify plan): the event_id is recorded BEFORE the
// slow model call, so Slack's 3s-timeout retry is deduped instead of doubling up.
//
// Setup (one time):
//   1. api.slack.com/apps -> Create New App -> From scratch -> your workspace
//   2. OAuth & Permissions -> Bot Token Scopes: chat:write, im:history, im:read,
//      im:write, app_mentions:read  -> Install -> copy Bot User OAuth Token (xoxb-)
//   3. Basic Information -> copy Signing Secret
//   4. Netlify env vars: SLACK_BOT_TOKEN + SLACK_SIGNING_SECRET
//   5. Event Subscriptions -> Request URL:
//      https://manifestxmastermind.com/.netlify/functions/sales-samurai-slack
//      Subscribe to bot events: message.im, app_mention -> Save
//   6. App Home -> Messages tab -> allow users to send messages
import crypto from 'node:crypto';
import { coach } from '../lib/ss-brain.js';

function verifySlack(event, secret) {
  const h = event.headers || {};
  const ts = h['x-slack-request-timestamp'];
  const sig = h['x-slack-signature'];
  if (!ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // replay window
  const base = `v0:${ts}:${event.body || ''}`;
  const mine = 'v0=' + crypto.createHmac('sha256', secret).update(base).digest('hex');
  try {
    const a = Buffer.from(mine);
    const b = Buffer.from(sig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}

// Fail-open dedupe so Slack's retries don't post twice. Recorded before the
// slow model call. If Blobs is unavailable, we process (rare duplicate beats
// dropping a real message).
async function seenOrRecord(id) {
  if (!id) return false;
  try {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore('ss-slack-dedupe');
    if (await store.get(id)) return true;
    await store.set(id, '1');
    return false;
  } catch { return false; }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  let body;
  try { body = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: 'bad request' }; }

  // Slack URL-verification handshake (harmless echo — no data, no auth needed)
  if (body.type === 'url_verification') {
    return { statusCode: 200, headers: { 'Content-Type': 'text/plain' }, body: body.challenge || '' };
  }

  const secret = process.env.SLACK_SIGNING_SECRET;
  if (!secret) return { statusCode: 503, body: 'Slack not configured' };
  if (!verifySlack(event, secret)) return { statusCode: 401, body: 'bad signature' };

  const ev = body.event || {};
  const isMsg = body.type === 'event_callback' && (ev.type === 'message' || ev.type === 'app_mention');
  // ignore the bot's own messages, edits, joins, and other subtypes
  if (!isMsg || ev.bot_id || ev.subtype) return { statusCode: 200, body: 'ignored' };

  // dedupe BEFORE the slow model call so 3s-timeout retries are dropped
  if (await seenOrRecord(body.event_id || `${ev.channel}:${ev.ts}`)) {
    return { statusCode: 200, body: 'duplicate' };
  }

  const text = (ev.text || '').replace(/<@[^>]+>/g, '').trim(); // strip @bot mention
  if (!text) return { statusCode: 200, body: 'empty' };

  let reply;
  try { reply = await coach({ message: text }); }
  catch { reply = 'The dojo is quiet for a moment — try again shortly.'; }

  try {
    await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Authorization': `Bearer ${process.env.SLACK_BOT_TOKEN}`,
      },
      body: JSON.stringify({ channel: ev.channel, text: reply, thread_ts: ev.thread_ts || ev.ts }),
    });
  } catch (e) { console.error('Slack postMessage failed:', e); }

  return { statusCode: 200, body: 'ok' };
}
