// Sales Samurai member sync + access gate.
//
// Membership model:
//   - Entry requires a valid access code (exclusivity). Codes map to a tier:
//       SS_PAID_CODES  -> 'paid'  (progress synced to GHL, cross-device, advanced features)
//       SS_FREE_CODES  -> 'free'  (device-only progress, no server memory)
//   - Members are GHL contacts. Tier is stored as a tag: 'sales-samurai-paid'
//     or 'sales-samurai-free'. Miro can upgrade anyone by adding the paid tag in GHL.
//   - Referral capture: new members may name who invited them (an invite code);
//     stored as an [SS_REF] note — the foundation the Crown will run on.
//
// Profile (XP / belt / sessions) is stored as an [SS_PROFILE] note, PAID tier only.
//
// Guards: origin allowlist + payload caps + rate limit + server-side XP clamp.

import { beltName, weekKey, currentSprint } from '../lib/ss-dojo.js';

const ALLOWED_ORIGINS = [
  'https://manifestxmastermind.com',
  'https://www.manifestxmastermind.com',
];
const EMAIL_RE        = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_CHARS = 254;
const MAX_NAME_CHARS  = 100;
const MAX_CODE_CHARS  = 60;
const MAX_PROFILE_JSON = 2000;
const MAX_XP_DELTA     = 200;
const MAX_SESSION_DELTA = 20;
const MAX_XP_ABS       = 1000000;
const RATE_PER_MIN     = 60;

const MEMBER_TAG   = 'sales-samurai-member';
const PAID_TAG     = 'sales-samurai-paid';
const FREE_TAG     = 'sales-samurai-free';
const PROFILE_MARK = '[SS_PROFILE]';
const REF_MARK     = '[SS_REF]';

function isAllowedOrigin(o) {
  let h;
  try { h = new URL(o).hostname; } catch { return false; }
  return h === 'manifestxmastermind.com'
    || h === 'www.manifestxmastermind.com'
    || h === 'manifest-x-mastermind.netlify.app'          // Netlify subdomain
    || h.endsWith('--manifest-x-mastermind.netlify.app');  // deploy previews
}

function clientIp(event) {
  const h = event.headers || {};
  return h['x-nf-client-connection-ip']
    || (h['x-forwarded-for'] || '').split(',')[0].trim()
    || '';
}

// Which tier does this access code grant? null = invalid.
function codeTier(code) {
  const norm = (code || '').trim().toUpperCase();
  if (!norm) return null;
  const list = (v) => (v || '').toUpperCase().split(',').map(s => s.trim()).filter(Boolean);
  if (list(process.env.SS_PAID_CODES).includes(norm)) return 'paid';
  if (list(process.env.SS_FREE_CODES).includes(norm)) return 'free';
  return null;
}

function contactTier(contact) {
  const t = contact?.tags || [];
  return t.includes(PAID_TAG) ? 'paid' : 'free';
}

async function rateLimited(ns, ip) {
  if (!ip) return false;
  try {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore('ss-ratelimit');
    const bucket = Math.floor(Date.now() / 60000);
    const key = `${ns}:${ip}:${bucket}`;
    const cur = parseInt(await store.get(key) || '0', 10);
    if (cur >= RATE_PER_MIN) return true;
    await store.set(key, String(cur + 1));
    return false;
  } catch { return false; }
}

function corsHeaders(event) {
  const o = event && event.headers && (event.headers.origin || event.headers.Origin);
  const allow = (o && isAllowedOrigin(o)) ? o : 'https://manifestxmastermind.com';
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'Content-Type, x-ss-token',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export async function handler(event) {
  const headers = corsHeaders(event);

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: 'Method Not Allowed' };

  const origin = event.headers.origin || event.headers.Origin;
  if (origin && !isAllowedOrigin(origin)) {
    return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };
  }
  if (await rateLimited('sync', clientIp(event))) {
    return { statusCode: 429, headers, body: JSON.stringify({ error: 'Slow down' }) };
  }

  const GHL_API_KEY     = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';
  const GHL_HEADERS = {
    Authorization: `Bearer ${GHL_API_KEY}`,
    Version: '2021-07-28',
    'Content-Type': 'application/json',
  };

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const { action, profile } = data;
  let { email, name, code, referrer } = data;

  if (!['access', 'load', 'save'].includes(action)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid action' }) };
  }
  if (typeof email !== 'string') {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'email required' }) };
  }
  email = email.trim().toLowerCase();
  if (email.length > MAX_EMAIL_CHARS || !EMAIL_RE.test(email)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid email' }) };
  }
  name = (typeof name === 'string' ? name : '').trim().slice(0, MAX_NAME_CHARS);
  code = (typeof code === 'string' ? code : '').trim().slice(0, MAX_CODE_CHARS);
  referrer = (typeof referrer === 'string' ? referrer : '').trim().slice(0, MAX_CODE_CHARS).toUpperCase();

  if (action === 'save' && profile && JSON.stringify(profile).length > MAX_PROFILE_JSON) {
    return { statusCode: 413, headers, body: JSON.stringify({ error: 'Profile too large' }) };
  }

  const ok = (b) => ({ statusCode: 200, headers, body: JSON.stringify(b) });

  const findContact = async () => {
    const res = await fetch(
      `${GHL_BASE}/contacts/?locationId=${GHL_LOCATION_ID}&query=${encodeURIComponent(email)}`,
      { headers: GHL_HEADERS }
    );
    const d = await res.json();
    return d?.contacts?.find(c => c.email?.toLowerCase() === email) || null;
  };

  const getNotes = async (id) => {
    const res = await fetch(`${GHL_BASE}/contacts/${id}/notes`, { headers: GHL_HEADERS });
    const d = await res.json();
    return d?.notes || [];
  };

  const addNote = async (id, body) => {
    await fetch(`${GHL_BASE}/contacts/${id}/notes`, {
      method: 'POST', headers: GHL_HEADERS,
      body: JSON.stringify({ body, userId: id }),
    });
  };

  try {
    // ── ACCESS: validate code, create/tag member, capture referral ──
    if (action === 'access') {
      const tier = codeTier(code);
      if (!tier) return { statusCode: 403, headers, body: JSON.stringify({ ok: false, error: 'Invalid access code' }) };

      const tierTag = tier === 'paid' ? PAID_TAG : FREE_TAG;
      let contact = await findContact();

      if (!contact) {
        const parts = name.split(/\s+/);
        const createRes = await fetch(`${GHL_BASE}/contacts/`, {
          method: 'POST', headers: GHL_HEADERS,
          body: JSON.stringify({
            firstName: parts[0] || '',
            lastName: parts.slice(1).join(' ') || '',
            email, locationId: GHL_LOCATION_ID,
            tags: [MEMBER_TAG, tierTag],
            source: 'Sales Samurai PWA',
          }),
        });
        const created = await createRes.json();
        contact = { id: created?.contact?.id || created?.id, tags: [MEMBER_TAG, tierTag] };
        // capture referral once, on first entry
        if (referrer && contact.id) await addNote(contact.id, REF_MARK + referrer);
      } else {
        const tags = contact.tags || [];
        const want = new Set([...tags, MEMBER_TAG]);
        // a paid code upgrades; a free code never downgrades an existing paid member
        if (tier === 'paid') want.add(PAID_TAG);
        else if (!tags.includes(PAID_TAG)) want.add(FREE_TAG);
        if ([...want].length !== tags.length) {
          await fetch(`${GHL_BASE}/contacts/${contact.id}`, {
            method: 'PUT', headers: GHL_HEADERS,
            body: JSON.stringify({ tags: [...want] }),
          });
        }
        contact.tags = [...want];
      }

      return ok({ ok: true, tier: contactTier(contact) });
    }

    // load / save require an existing member
    const contact = await findContact();

    // ── LOAD (paid only) ──
    if (action === 'load') {
      if (!contact) return ok({ found: false });
      if (contactTier(contact) !== 'paid') return ok({ found: false, tier: 'free' });
      const notes = await getNotes(contact.id);
      const note = notes.find(n => n.body?.startsWith(PROFILE_MARK));
      if (!note) return ok({ found: false, tier: 'paid' });
      try {
        return ok({ found: true, tier: 'paid', profile: JSON.parse(note.body.slice(PROFILE_MARK.length)) });
      } catch { return ok({ found: false, tier: 'paid' }); }
    }

    // ── SAVE (paid only) ──
    if (!contact) return ok({ saved: false, error: 'not a member' });
    if (contactTier(contact) !== 'paid') return ok({ saved: false, tier: 'free' });

    const notes = await getNotes(contact.id);
    const existing = notes.find(n => n.body?.startsWith(PROFILE_MARK));

    let exXp = 0, exSessions = 0;
    if (existing) {
      try {
        const prev = JSON.parse(existing.body.slice(PROFILE_MARK.length));
        exXp = Number(prev.xp) || 0;
        exSessions = Number(prev.sessions) || 0;
      } catch {}
    }

    const incXp = Number(profile?.xp) || 0;
    const incSessions = Number(profile?.sessions) || 0;
    const newXp = Math.max(exXp, Math.min(incXp, exXp + MAX_XP_DELTA, MAX_XP_ABS));
    const newSessions = Math.max(exSessions, Math.min(incSessions, exSessions + MAX_SESSION_DELTA));
    const noteBody = PROFILE_MARK + JSON.stringify({ xp: newXp, sessions: newSessions, updated: Date.now() });

    if (existing) {
      await fetch(`${GHL_BASE}/contacts/${contact.id}/notes/${existing.id}`, {
        method: 'PUT', headers: GHL_HEADERS,
        body: JSON.stringify({ body: noteBody }),
      });
    } else {
      await addNote(contact.id, noteBody);
    }

    // Mirror to the Dojo Board leaderboard store (fail-open — never blocks a save).
    // Tracks per-week / per-sprint baselines so Week/Sprint gains compute cheaply.
    try {
      const { getStore } = await import('@netlify/blobs');
      const store = getStore('ss-leaderboard');
      // One strongly-consistent aggregate blob keyed by email (avoids the
      // eventually-consistent list() API). Last-write-wins is fine here.
      const all = (await store.get('ss-lb-all', { type: 'json' }).catch(() => null)) || {};
      const prev = all[email];
      const wk = weekKey();
      const sp = currentSprint();
      const weekStartXp   = (prev && prev.weekKey === wk)       ? (prev.weekStartXp   || 0) : (prev ? (prev.xp || 0) : 0);
      const sprintStartXp = (prev && prev.sprintKey === sp.key) ? (prev.sprintStartXp || 0) : (prev ? (prev.xp || 0) : 0);
      all[email] = { email, name, xp: newXp, belt: beltName(newXp), updated: Date.now(), weekKey: wk, weekStartXp, sprintKey: sp.key, sprintStartXp };
      await store.setJSON('ss-lb-all', all);
    } catch (e) { /* leaderboard mirror is best-effort */ }

    return ok({ saved: true, tier: 'paid', xp: newXp, sessions: newSessions });
  } catch (err) {
    console.error('sales-samurai-sync error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Server error' }) };
  }
}
