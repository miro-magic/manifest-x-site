// Legendary Lovers RHF application handler
// 1. Creates applicant in MXM GHL + notifies Miro
// 2. Creates applicant in ScottieO's GHL + notifies ScottieO

const MXM_NOTIFY_ID = process.env.NOTIFY_CONTACT_ID || 'larIjFsCKPuVQKWGassZ';
const GHL_BASE = 'https://services.leadconnectorhq.com';

const TIER_LABELS = {
  pif: 'Pay in Full — $19,995',
  payments: '$5K Deposit + 5 Monthly Payments',
  financing: 'Interested in Financing',
  bundle: 'Facilitator Bundle — $4,995',
  unsure: 'Not sure yet — wants to talk',
};

function buildHtml({ first_name, last_name, email, phone, tierLabel, message, ambassador, contactId, locationId }) {
  const ghlLink = contactId && locationId
    ? `https://app.gohighlevel.com/v2/location/${locationId}/contacts/detail/${contactId}`
    : null;
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0a0a0a;">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#1a0812;border:1px solid #6B1D4A;border-radius:12px;overflow:hidden;">
  <div style="background:linear-gradient(135deg,#26091F,#6B1D4A);padding:24px 28px;border-bottom:1px solid #6B1D4A;">
    <div style="font-size:11px;color:#e8a0be;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:6px;">New Application — Legendary Lovers · Radiant Hearts Fest</div>
    <div style="font-size:22px;font-weight:700;color:#fff;margin-bottom:4px;">${first_name} ${last_name}</div>
    <div style="display:inline-block;background:#B83D74;color:#fff;font-size:10px;font-weight:700;letter-spacing:0.1em;padding:3px 10px;border-radius:20px;text-transform:uppercase;">${tierLabel}</div>
  </div>
  <div style="padding:24px 28px;">
    <table style="width:100%;border-collapse:collapse;">
      <tr><td style="padding:6px 0;color:#888;font-size:13px;width:120px;">Email</td><td style="padding:6px 0;font-size:13px;"><a href="mailto:${email}" style="color:#B83D74;">${email}</a></td></tr>
      ${phone ? `<tr><td style="padding:6px 0;color:#888;font-size:13px;">Phone</td><td style="padding:6px 0;font-size:13px;color:#e8e8e8;">${phone}</td></tr>` : ''}
      <tr><td style="padding:6px 0;color:#888;font-size:13px;">Payment path</td><td style="padding:6px 0;font-size:13px;color:#e8e8e8;">${tierLabel}</td></tr>
      ${ambassador ? `<tr><td style="padding:6px 0;color:#888;font-size:13px;">Referred by</td><td style="padding:6px 0;font-size:13px;color:#e8e8e8;">${ambassador}</td></tr>` : ''}
    </table>
    ${message ? `<div style="margin-top:16px;"><div style="font-size:11px;color:#888;margin-bottom:6px;letter-spacing:0.08em;text-transform:uppercase;">Their message</div><div style="font-size:13px;color:#e8e8e8;background:#2a1020;border-left:3px solid #B83D74;padding:12px 16px;border-radius:4px;line-height:1.75;">${message.replace(/\n/g, '<br/>')}</div></div>` : ''}
    <div style="margin-top:24px;padding-top:20px;border-top:1px solid #3a1030;display:flex;gap:12px;flex-wrap:wrap;">
      ${ghlLink ? `<a href="${ghlLink}" style="display:inline-block;background:#B83D74;color:#fff;font-size:13px;font-weight:700;padding:11px 24px;border-radius:6px;text-decoration:none;">View in GHL →</a>` : ''}
      <a href="mailto:${email}" style="display:inline-block;background:#2a1020;color:#B83D74;font-size:13px;font-weight:600;padding:11px 24px;border-radius:6px;text-decoration:none;border:1px solid #6B1D4A;">Reply to ${first_name} →</a>
    </div>
  </div>
</div>
</body></html>`;
}

async function upsertContact(apiKey, locationId, { first_name, last_name, email, phone, tags, source }) {
  const headers = { Authorization: `Bearer ${apiKey}`, Version: '2021-07-28', 'Content-Type': 'application/json' };

  // Try lookup first
  const lookup = await fetch(
    `${GHL_BASE}/contacts/?locationId=${locationId}&query=${encodeURIComponent(email)}&limit=1`,
    { headers }
  ).catch(() => null);
  if (lookup?.ok) {
    const ld = await lookup.json();
    const existing = ld?.contacts?.find(c => (c.email || '').toLowerCase() === email.toLowerCase());
    if (existing?.id) {
      await fetch(`${GHL_BASE}/contacts/${existing.id}`, {
        method: 'PUT', headers,
        body: JSON.stringify({ tags: [...new Set([...(existing.tags || []), ...tags])] }),
      }).catch(() => {});
      return existing.id;
    }
  }

  const res = await fetch(`${GHL_BASE}/contacts/`, {
    method: 'POST', headers,
    body: JSON.stringify({ firstName: first_name, lastName: last_name, email, phone, locationId, tags, source }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const d = await res.json();
  return d?.contact?.id || d?.id || null;
}

async function sendEmail(apiKey, contactId, subject, html) {
  await fetch(`${GHL_BASE}/conversations/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, Version: '2021-07-28', 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'Email', contactId, subject, html }),
  }).catch(() => {});
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' } };
  }
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  const GHL_API_KEY = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const SCOTT_API_KEY = process.env.SCOTTIEO_GHL_API_KEY;
  const SCOTT_LOCATION_ID = process.env.SCOTTIEO_GHL_LOCATION_ID || 'ZyGpoh1p7oyJ5d9fDwp6';

  const params = new URLSearchParams(event.body || '');
  const first_name = (params.get('first_name') || '').trim();
  const last_name = (params.get('last_name') || '').trim();
  const email = (params.get('email') || '').trim().toLowerCase();
  const phone = (params.get('phone') || '').trim();
  const tier = params.get('tier') || '';
  const message = (params.get('message') || '').trim();
  const ambassador = (params.get('ambassador') || '').trim();
  const botField = params.get('bot-field') || '';

  if (botField) return { statusCode: 200, body: JSON.stringify({ success: true }) };
  if (!email || !first_name) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Missing required fields.' }) };
  }

  const tierLabel = TIER_LABELS[tier] || tier || 'Unknown path';
  const subject = `🌹 New LL Application: ${first_name} ${last_name} — ${tierLabel}`;
  const noteText = [
    'LEGENDARY LOVERS — RHF APPLICATION',
    `Payment path: ${tierLabel}`,
    ambassador ? `Referred by: ${ambassador}` : null,
    message ? `Message: ${message}` : null,
    'Source: Radiant Hearts Fest · manifestxmastermind.com/rhf',
  ].filter(Boolean).join('\n');

  const headers = { Authorization: `Bearer ${GHL_API_KEY}`, Version: '2021-07-28', 'Content-Type': 'application/json' };

  // 1. MXM GHL — create/upsert applicant
  let mxmContactId = null;
  if (GHL_API_KEY && GHL_LOCATION_ID) {
    mxmContactId = await upsertContact(GHL_API_KEY, GHL_LOCATION_ID, {
      first_name, last_name, email, phone,
      tags: ['legendary-lovers-rhf', tier ? `rhf-tier-${tier}` : null].filter(Boolean),
      source: 'Legendary Lovers RHF',
    });

    if (mxmContactId) {
      await fetch(`${GHL_BASE}/contacts/${mxmContactId}/notes`, {
        method: 'POST', headers,
        body: JSON.stringify({ body: noteText }),
      }).catch(() => {});

      const html = buildHtml({ first_name, last_name, email, phone, tierLabel, message, ambassador, contactId: mxmContactId, locationId: GHL_LOCATION_ID });
      await sendEmail(GHL_API_KEY, MXM_NOTIFY_ID, subject, html);
    }
  }

  // 2. ScottieO GHL — create/upsert applicant + notify ScottieO
  if (SCOTT_API_KEY) {
    const scottApplicantId = await upsertContact(SCOTT_API_KEY, SCOTT_LOCATION_ID, {
      first_name, last_name, email, phone,
      tags: ['legendary-lovers-application'],
      source: 'Legendary Lovers RHF',
    });

    if (scottApplicantId) {
      await fetch(`${GHL_BASE}/contacts/${scottApplicantId}/notes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${SCOTT_API_KEY}`, Version: '2021-07-28', 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: noteText }),
      }).catch(() => {});

      // Find ScottieO's own contact record in his location to send him the notification email
      const scottLookup = await fetch(
        `${GHL_BASE}/contacts/?locationId=${SCOTT_LOCATION_ID}&query=${encodeURIComponent('scottmcclure000@gmail.com')}&limit=1`,
        { headers: { Authorization: `Bearer ${SCOTT_API_KEY}`, Version: '2021-07-28', 'Content-Type': 'application/json' } }
      ).catch(() => null);

      if (scottLookup?.ok) {
        const ld = await scottLookup.json();
        const scottSelf = ld?.contacts?.find(c => (c.email || '').toLowerCase() === 'scottmcclure000@gmail.com');
        if (scottSelf?.id) {
          const html = buildHtml({ first_name, last_name, email, phone, tierLabel, message, ambassador, contactId: scottApplicantId, locationId: SCOTT_LOCATION_ID });
          await sendEmail(SCOTT_API_KEY, scottSelf.id, subject, html);
        }
      }
    }
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify({ success: true }),
  };
}
