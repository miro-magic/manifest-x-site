export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const GHL_API_KEY     = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';
  const ghlHeaders = {
    Authorization: `Bearer ${GHL_API_KEY}`,
    Version: '2021-07-28',
    'Content-Type': 'application/json',
  };

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const {
    formType,            // 'investor' | 'newsletter'
    firstName, lastName, email, phone,
    // investor fields
    fund, pledge, whyItResonates, accredited, hearAbout,
    // newsletter fields
    role, howHelp,
  } = data;

  const isInvestor = formType === 'investor';

  const tags = isInvestor
    ? ['octane-angel-investor', 'social-impact-fund', 'octane-foundation-interest']
    : ['octane-newsletter', 'social-impact-supporter', 'octane-foundation-interest'];

  const notes = isInvestor
    ? [
        `📋 OCTANE THERAPY — ANGEL INVESTOR INTEREST`,
        ``,
        `Fund Interest: ${fund || 'N/A'}`,
        `Pledge Amount: ${pledge ? '$' + pledge : 'N/A'}`,
        `Accredited Investor: ${accredited || 'N/A'}`,
        `How They Found Us: ${hearAbout || 'N/A'}`,
        ``,
        `Why It Resonates:`,
        whyItResonates || 'N/A',
        ``,
        `Source: manifestxmastermind.com/octane-therapy`,
      ].join('\n')
    : [
        `📋 OCTANE THERAPY — NEWSLETTER / GET INVOLVED`,
        ``,
        `Role: ${role || 'N/A'}`,
        `How They Want to Help: ${howHelp || 'N/A'}`,
        ``,
        `Source: manifestxmastermind.com/octane-therapy`,
      ].join('\n');

  try {
    // 1. Create / upsert contact in GHL
    const contactRes = await fetch(`${GHL_BASE}/contacts/`, {
      method: 'POST',
      headers: ghlHeaders,
      body: JSON.stringify({
        firstName,
        lastName,
        email,
        phone,
        locationId: GHL_LOCATION_ID,
        tags,
        source: 'Octane Therapy Foundation',
      }),
    });

    const contact = await contactRes.json();
    const contactId = contact?.contact?.id || contact?.id;

    // 2. Add rich note
    if (contactId) {
      await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: ghlHeaders,
        body: JSON.stringify({ body: notes, userId: contactId }),
      }).catch(() => {});
    }

    // 3. Notify Miro via GHL email
    const sh  = (label) => `<tr><td colspan="2" style="padding:18px 0 6px;"><div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#c9a84c;border-bottom:1px solid #2a2a2a;padding-bottom:6px;">${label}</div></td></tr>`;
    const row = (label, val, color) => val && val !== 'N/A' ? `<tr><td style="padding:6px 0;color:#666;font-size:13px;width:160px;vertical-align:top;">${label}</td><td style="padding:6px 0;font-size:13px;color:${color||'#e8e8e8'};vertical-align:top;">${val}</td></tr>` : '';
    const big = (label, val) => val && val !== 'N/A' ? `<tr><td colspan="2" style="padding:4px 0 12px;"><div style="font-size:11px;color:#666;margin-bottom:4px;">${label}</div><div style="font-size:13px;color:#e8e8e8;background:#161616;border-left:3px solid #c9a84c;padding:10px 14px;border-radius:4px;line-height:1.7;">${val.replace(/\n/g,'<br/>')}</div></td></tr>` : '';

    const typeLabel = isInvestor ? '🚀 Angel Investor Interest' : '📬 Newsletter Sign-Up';
    const ghlLink   = contactId ? `https://app.gohighlevel.com/v2/location/${GHL_LOCATION_ID}/contacts/detail/${contactId}` : '';

    const bodyRows = isInvestor
      ? `${sh('Contact')}${row('Email',`<a href="mailto:${email}" style="color:#c9a84c;">${email}</a>`)}${row('Phone',phone?`<a href="tel:${phone}" style="color:#c9a84c;">${phone}</a>`:'—')}
         ${sh('Investment Details')}${row('Fund', fund, '#a3e635')}${row('Pledge', pledge ? '$' + pledge : null, '#e4c97e')}${row('Accredited Investor', accredited)}${row('How Found Us', hearAbout)}
         ${sh('Why It Resonates')}${big('', whyItResonates)}`
      : `${sh('Contact')}${row('Email',`<a href="mailto:${email}" style="color:#c9a84c;">${email}</a>`)}
         ${sh('Involvement')}${row('Their Role', role)}${row('How They Want to Help', howHelp)}`;

    const notifyHtml = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0a0a0a;">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:620px;margin:0 auto;background:#111;border:1px solid #222;border-radius:12px;overflow:hidden;">
  <div style="background:linear-gradient(135deg,#1a1400,#2a1f00);padding:24px 28px;border-bottom:1px solid #2a2a2a;">
    <div style="font-size:11px;color:#c9a84c;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:6px;">Octane Therapy Foundation</div>
    <div style="font-size:22px;font-weight:700;color:#fff;margin-bottom:4px;">${firstName||''} ${lastName||''}</div>
    <div style="display:inline-block;background:#c9a84c;color:#000;font-size:10px;font-weight:700;letter-spacing:0.1em;padding:3px 12px;border-radius:20px;">${typeLabel}</div>
  </div>
  <div style="padding:24px 28px;">
    <table style="width:100%;border-collapse:collapse;">${bodyRows}</table>
    ${ghlLink ? `<div style="margin-top:20px;"><a href="${ghlLink}" style="display:inline-block;background:#c9a84c;color:#000;font-size:13px;font-weight:700;padding:12px 24px;border-radius:6px;text-decoration:none;">View in GHL →</a></div>` : ''}
    <div style="margin-top:10px;font-size:10px;color:#333;word-break:break-all;">${ghlLink}</div>
  </div>
</div>
</body></html>`;

    await fetch(`${GHL_BASE}/conversations/messages`, {
      method: 'POST',
      headers: ghlHeaders,
      body: JSON.stringify({
        type: 'Email',
        conversationId: 'Q5NRvRV1MXVJ0DVnpRbC',
        contactId: '0e2vasXAMBO5oGsnJoJo',
        subject: `${isInvestor ? '🚀 Angel Investor' : '📬 Newsletter'} — ${firstName||''} ${lastName||''} — Octane Therapy`,
        html: notifyHtml,
      }),
    }).catch(() => {});

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: true, contactId }),
    };

  } catch (err) {
    console.error('Octane Foundation error:', err);
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: false, error: 'Server error. Please try again.' }),
    };
  }
}
