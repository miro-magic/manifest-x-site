export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' } };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const GHL_API_KEY     = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';
  const GITHUB_TOKEN    = process.env.GITHUB_TOKEN;
  const GITHUB_OWNER    = process.env.GITHUB_OWNER;
  const GITHUB_REPO     = process.env.GITHUB_REPO;

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const {
    level, firstName, lastName, email, phone, city,
    bio, roles, revenue, goals,
    painPoint, whyNow, visionZ,
    dietary, dietaryOther, passport,
    communityPrefs,
    vipLocation, vipDates, vipFocus,
    brandColors, brandVibe, offerSuite, socialLinks, keynoteTopics,
    legalName, passportExpiry, citizenship, emergencyName, emergencyPhone,
    emergencyRelation, roomingPref, retreatSelection, travelExperience, retreatIntentions,
    tags: payloadTags,
    source: payloadSource,
    uploadedFiles,
  } = data;

  const levelTags = {
    connect:     ['onboarding-connect',    'level-1-connect'],
    collaborate: ['onboarding-collaborate','level-2-vip-day'],
    cocreate:    ['onboarding-cocreate',   'level-3-co-create'],
    retreat:     ['onboarding-retreat',    'retreat-thailand-oct2026'],
  };
  // Merge: always include mxm-onboarding + level tags + any custom tags from payload
  const extraTags = Array.isArray(payloadTags) ? payloadTags : [];
  const tags = [...new Set(['mxm-onboarding', ...(levelTags[level] || []), ...extraTags])];

  // Build rich GHL note
  const lines = [
    `LEVEL: ${level?.toUpperCase()}`,
    `City: ${city || 'N/A'}`,
    `Bio: ${bio || 'N/A'}`,
    `Role(s): ${Array.isArray(roles) ? roles.join(', ') : roles || 'N/A'}`,
    `Revenue: ${revenue || 'N/A'}`,
    `90-Day Goal: ${goals || 'N/A'}`,
    '',
    `--- X: DEEPER PAIN POINT ---`,
    painPoint || 'Not provided',
    '',
    `--- Y: WHY NOW ---`,
    whyNow || 'Not provided',
    '',
    `--- Z: F*CK YES VISION ---`,
    visionZ || 'Not provided',
    '',
    `Dietary: ${dietary ? (Array.isArray(dietary) ? dietary.join(', ') : dietary) : 'None'} ${dietaryOther ? '| Notes: ' + dietaryOther : ''}`,
    `Passport: ${passport || 'N/A'}`,
  ];

  if (level === 'collaborate') {
    lines.push(`VIP Day Location: ${vipLocation || 'N/A'}`);
    lines.push(`VIP Day Dates: ${vipDates || 'N/A'}`);
    lines.push(`VIP Focus: ${Array.isArray(vipFocus) ? vipFocus.join(', ') : vipFocus || 'N/A'}`);
  }
  if (level === 'cocreate') {
    lines.push(`Brand Colors: ${brandColors || 'N/A'}`);
    lines.push(`Brand Vibe: ${brandVibe || 'N/A'}`);
    lines.push(`Offer Suite: ${offerSuite || 'N/A'}`);
    lines.push(`Social: ${socialLinks || 'N/A'}`);
    lines.push(`Keynote Topics: ${keynoteTopics || 'N/A'}`);
  }
  if (level === 'retreat') {
    lines.push(`Legal Name: ${legalName || 'N/A'}`);
    lines.push(`Passport Expiry: ${passportExpiry || 'N/A'}`);
    lines.push(`Citizenship: ${citizenship || 'N/A'}`);
    lines.push(`Emergency Contact: ${emergencyName || 'N/A'} (${emergencyRelation || 'N/A'}) -- ${emergencyPhone || 'N/A'}`);
    lines.push(`Rooming Preference: ${roomingPref || 'N/A'}`);
    lines.push(`Retreat: ${retreatSelection || 'N/A'}`);
    lines.push(`Travel History: ${travelExperience || 'N/A'}`);
    lines.push(`Retreat Intentions: ${retreatIntentions || 'N/A'}`);
  }

  // Uploaded files section
  if (uploadedFiles && typeof uploadedFiles === 'object') {
    const fileLines = Object.entries(uploadedFiles)
      .filter(([, urls]) => Array.isArray(urls) && urls.length > 0)
      .map(([zone, urls]) => `${zone}:\n${urls.map(u => '  • ' + u).join('\n')}`);
    if (fileLines.length > 0) {
      lines.push('');
      lines.push('--- UPLOADED FILES ---');
      lines.push(fileLines.join('\n'));
    }
  }

  const submitPage = extraTags.includes('workshop-may-2') ? 'manifestxmastermind.com/workshop'
    : extraTags.includes('groundbreakers-reunion') ? 'manifestxmastermind.com/groundbreakers-reunion'
    : 'manifestxmastermind.com/onboarding';
  lines.push(`\nSubmitted via: ${submitPage}`);
  const notes = lines.join('\n');

  // Build vault MD content
  const today = new Date().toISOString().split('T')[0];
  const fullName = `${firstName || ''} ${lastName || ''}`.trim();
  const levelLabel = { connect: 'Connect', collaborate: 'Collaborate (VIP Day)', cocreate: 'Co-Create', retreat: 'Retreat (Thailand)' }[level] || level;
  const vaultMD = `# ${fullName}

**Status**: New onboarding -- ${levelLabel}
**Email**: ${email || ''}
**Last Updated**: ${today}

---

## X -- Deeper Pain Point

_What is the real problem underneath the surface? What are they actually struggling with right now -- in business, identity, relationships, money, energy?_

- ${painPoint ? painPoint.replace(/\n/g, '\n- ') : 'TBD -- not provided at onboarding'}

---

## Y -- Why Now

_Why is THIS the moment they are ready for change? What happened, shifted, or became undeniable that makes transformation urgent and non-negotiable right now?_

- ${whyNow ? whyNow.replace(/\n/g, '\n- ') : 'TBD -- not provided at onboarding'}

---

## Z -- The F*ck YES Vision

_What is their dream? The outcome in life and/or business that would make them say "F*ck YES" to working with Miro? Paint the picture they described in their own words._

- ${visionZ ? visionZ.replace(/\n/g, '\n- ') : 'TBD -- not provided at onboarding'}

---

## Superpowers

_What do they naturally do better than most people? What gifts do they bring?_

- TBD -- to be surfaced through sessions
- **Roles**: ${Array.isArray(roles) ? roles.join(', ') : roles || 'N/A'}
- **Bio**: ${bio || 'N/A'}

---

## Offer / Program

- **Level**: ${levelLabel}
- **Revenue stage**: ${revenue || 'N/A'}
- **90-Day Goal**: ${goals || 'N/A'}

---

## Potential Connections

- _To be surfaced by /connector scan_

---

## Pipeline / Next Actions

- [x] Completed onboarding at manifestxmastermind.com/onboarding (${today})
- [ ] Welcome email sent
- [ ] Schedule first session

---

## Tags

#new-client #${level || 'onboarding'} #onboarding-complete
`;

  let contactId = null;

  try {
    const ghlHeaders = {
      Authorization: `Bearer ${GHL_API_KEY}`,
      Version: '2021-07-28',
      'Content-Type': 'application/json',
    };

    // 1. Look up existing contact by email first
    const lookupRes = await fetch(
      `${GHL_BASE}/contacts/?locationId=${GHL_LOCATION_ID}&query=${encodeURIComponent(email)}&limit=1`,
      { headers: ghlHeaders }
    );
    const lookupData = await lookupRes.json();
    const existing = lookupData?.contacts?.[0];

    if (existing?.id) {
      // Contact exists — merge tags only (GHL rejects extra fields on PUT)
      contactId = existing.id;
      const mergedTags = [...new Set([...(existing.tags || []), ...tags])];
      const putRes = await fetch(`${GHL_BASE}/contacts/${contactId}`, {
        method: 'PUT',
        headers: ghlHeaders,
        body: JSON.stringify({ tags: mergedTags }),
      });
      if (!putRes.ok) {
        console.error('GHL tag update failed:', putRes.status, await putRes.text());
      }
    } else {
      // New contact — POST to create
      const contactRes = await fetch(`${GHL_BASE}/contacts/`, {
        method: 'POST',
        headers: ghlHeaders,
        body: JSON.stringify({
          firstName, lastName, email, phone, city,
          locationId: GHL_LOCATION_ID,
          tags,
          source: payloadSource || 'MXM Website',
        }),
      });
      const contact = await contactRes.json();
      contactId = contact?.contact?.id || contact?.id;
    }

    // 2. Add detailed note to GHL contact
    if (contactId) {
      await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GHL_API_KEY}`,
          Version: '2021-07-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ body: `MXM ONBOARDING SUBMISSION\n\n${notes}`, userId: contactId }),
      });
    }

    // 3. Write vault MD file to GitHub (if configured)
    if (GITHUB_TOKEN && GITHUB_OWNER && GITHUB_REPO && firstName) {
      const slug = `${firstName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${(lastName || '').toLowerCase().replace(/[^a-z0-9]/g, '-')}`.replace(/-+/g, '-').replace(/-$/, '');
      const filePath = `contacts/${slug}.md`;
      const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${filePath}`;

      // Check if file exists (to get sha for update)
      let sha = null;
      try {
        const check = await fetch(apiUrl, {
          headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
        });
        if (check.ok) {
          const existing = await check.json();
          sha = existing.sha;
        }
      } catch {}

      // Create or update file
      const body = {
        message: `onboarding: ${fullName} (${level})`,
        content: Buffer.from(vaultMD, 'utf8').toString('base64'),
        ...(sha ? { sha } : {}),
      };

      await fetch(apiUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${GITHUB_TOKEN}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    }

    // 4. Notify Miro — full-data email
    if (contactId) {
      const pageLabel = extraTags.includes('workshop-may-2') ? 'Workshop'
        : extraTags.includes('groundbreakers-reunion') ? 'Groundbreakers Reunion'
        : extraTags.includes('arc-member') ? 'ARC Member'
        : (payloadSource || level || 'Onboarding');

      const levelLabel = { connect: 'Connect — Community', collaborate: 'Collaborate — VIP Day', cocreate: 'Co-Create — Brand Build', retreat: 'Retreat — Thailand' }[level] || level;
      const roleDisplay = Array.isArray(roles) ? roles.join(', ') : roles || '—';
      const ghlLink = `https://app.gohighlevel.com/v2/location/55OHM3Qw8fMK9RyQzTsj/contacts/detail/${contactId}`;

      // Helper: section header
      const sh = (label) => `<tr><td colspan="2" style="padding:18px 0 6px;"><div style="font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#c9a84c;border-bottom:1px solid #2a2a2a;padding-bottom:6px;">${label}</div></td></tr>`;
      const row = (label, val, highlight) => val && val !== 'N/A' && val !== '—' ? `<tr><td style="padding:6px 0;color:#666;font-size:13px;width:140px;vertical-align:top;">${label}</td><td style="padding:6px 0;font-size:13px;color:${highlight || '#e8e8e8'};vertical-align:top;">${val}</td></tr>` : '';
      const bigRow = (label, val) => val && val !== 'Not provided' ? `<tr><td colspan="2" style="padding:4px 0 12px;"><div style="font-size:11px;color:#666;margin-bottom:4px;">${label}</div><div style="font-size:13px;color:#e8e8e8;background:#161616;border-left:3px solid #c9a84c;padding:10px 14px;border-radius:4px;line-height:1.7;">${val.replace(/\n/g,'<br/>')}</div></td></tr>` : '';

      // Uploaded files HTML
      let filesHtml = '';
      if (uploadedFiles && typeof uploadedFiles === 'object') {
        const entries = Object.entries(uploadedFiles).filter(([,urls]) => Array.isArray(urls) && urls.length > 0);
        if (entries.length > 0) {
          const zoneLabel = { connectHeadshot:'Headshot', 'collab-headshot':'Headshot', 'collab-bio':'Speaker Bio', 'collab-docs':'Docs', 'up-logo':'Logo', 'up-photos':'Brand Photos', 'up-video':'Video', 'up-testimonials':'Testimonials', 'up-passport':'Passport', 'up-retreat-headshot':'Headshot', 'up-retreat-docs':'Docs' };
          filesHtml = `<table style="width:100%;border-collapse:collapse;">${sh('Uploaded Files')}`;
          for (const [zone, urls] of entries) {
            const label = zoneLabel[zone] || zone;
            const linksHtml = urls.map(url => {
              const isImg = /\.(jpg|jpeg|png|gif|webp|svg|avif)/i.test(url);
              const isVid = /\.(mp4|mov|webm|avi)/i.test(url);
              if (isImg) return `<div style="margin-bottom:8px;"><img src="${url}" style="max-width:200px;max-height:140px;border-radius:6px;border:1px solid #2a2a2a;display:block;" /><a href="${url}" style="font-size:11px;color:#c9a84c;text-decoration:none;display:block;margin-top:3px;">View full size ↗</a></div>`;
              if (isVid) return `<div style="margin-bottom:6px;">🎬 <a href="${url}" style="color:#c9a84c;font-size:13px;">Watch video ↗</a></div>`;
              return `<div style="margin-bottom:6px;">📎 <a href="${url}" style="color:#c9a84c;font-size:13px;">Download file ↗</a></div>`;
            }).join('');
            filesHtml += `<tr><td style="padding:8px 0;color:#666;font-size:13px;width:140px;vertical-align:top;">${label}</td><td style="padding:8px 0;vertical-align:top;">${linksHtml}</td></tr>`;
          }
          filesHtml += '</table>';
        }
      }

      // Level-specific section
      let levelHtml = '';
      if (level === 'connect' && communityPrefs?.length) {
        levelHtml = `<table style="width:100%;border-collapse:collapse;">${sh('Community Preferences')}${row('Interests', communityPrefs.join(', '))}</table>`;
      } else if (level === 'collaborate') {
        levelHtml = `<table style="width:100%;border-collapse:collapse;">${sh('VIP Day Details')}${row('Location', vipLocation)}${row('Preferred Dates', vipDates)}${row('Focus Areas', Array.isArray(vipFocus) ? vipFocus.join(', ') : vipFocus)}</table>`;
      } else if (level === 'cocreate') {
        const { brandName, brandTagline, brandWords, brandICA } = data;
        levelHtml = `<table style="width:100%;border-collapse:collapse;">${sh('Brand Details')}${row('Brand Name', brandName)}${row('Tagline', brandTagline)}${row('3 Words', brandWords)}${row('Ideal Client', brandICA)}${row('Colors', brandColors)}${row('Vibe', Array.isArray(brandVibe) ? brandVibe.join(', ') : brandVibe)}${offerSuite ? `<tr><td colspan="2" style="padding:6px 0 12px;"><div style="font-size:11px;color:#666;margin-bottom:4px;">Offer Suite</div><div style="font-size:12px;color:#e8e8e8;background:#161616;border-left:3px solid #c9a84c;padding:10px 14px;border-radius:4px;white-space:pre-line;">${offerSuite}</div></td></tr>` : ''}${row('Social', socialLinks)}${row('Keynote Topics', Array.isArray(keynoteTopics) ? keynoteTopics.join(', ') : keynoteTopics)}</table>`;
      } else if (level === 'retreat') {
        levelHtml = `<table style="width:100%;border-collapse:collapse;">${sh('Retreat Details')}${row('Retreat', retreatSelection)}${row('Legal Name', legalName)}${row('Passport Expiry', passportExpiry)}${row('Citizenship', citizenship)}${row('Rooming', roomingPref)}${row('Travel History', travelExperience)}${bigRow('Intentions', retreatIntentions)}${row('Emergency Contact', `${emergencyName || ''} (${emergencyRelation || ''}) — ${emergencyPhone || ''}`)}</table>`;
      }

      const notifyHtml = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#0a0a0a;">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:620px;margin:0 auto;background:#111;border:1px solid #222;border-radius:12px;overflow:hidden;">

  <!-- Header -->
  <div style="background:linear-gradient(135deg,#1a1400,#2a1f00);padding:24px 28px;border-bottom:1px solid #2a2a2a;">
    <div style="font-size:11px;color:#c9a84c;letter-spacing:0.12em;text-transform:uppercase;margin-bottom:6px;">New Onboarding — ${pageLabel}</div>
    <div style="font-size:22px;font-weight:700;color:#fff;margin-bottom:4px;">${firstName || ''} ${lastName || ''}</div>
    <div style="display:inline-block;background:#c9a84c;color:#000;font-size:10px;font-weight:700;letter-spacing:0.1em;padding:3px 10px;border-radius:20px;text-transform:uppercase;">${levelLabel}</div>
  </div>

  <div style="padding:24px 28px;">

    <!-- Contact -->
    <table style="width:100%;border-collapse:collapse;">
      ${sh('Contact')}
      ${row('Email', `<a href="mailto:${email}" style="color:#c9a84c;">${email}</a>`)}
      ${row('Phone', phone ? `<a href="tel:${phone}" style="color:#c9a84c;">${phone}</a>` : '—')}
      ${row('City', city)}
      ${row('Role', roleDisplay)}
      ${row('Revenue', revenue, '#a3e635')}
      ${row('Source', payloadSource)}
      ${row('Dietary', dietary?.join(', '))}
      ${row('Passport', passport)}
    </table>

    <!-- Bio -->
    ${bio ? `<table style="width:100%;border-collapse:collapse;">${sh('Bio')}${bigRow('', bio)}</table>` : ''}

    <!-- X Y Z -->
    <table style="width:100%;border-collapse:collapse;">
      ${sh('X · Y · Z Intake')}
      ${bigRow('X — Deeper Pain Point', painPoint)}
      ${bigRow('Y — Why Now', whyNow)}
      ${bigRow('Z — F*ck YES Vision', visionZ)}
      ${bigRow('90-Day Goal', goals)}
    </table>

    <!-- Level-specific -->
    ${levelHtml}

    <!-- Files -->
    ${filesHtml}

    <!-- Tags -->
    <table style="width:100%;border-collapse:collapse;">
      ${sh('Tags Applied')}
      <tr><td colspan="2" style="padding:6px 0;font-size:11px;color:#555;">${tags.join(' · ')}</td></tr>
    </table>

    <!-- CTA -->
    <div style="margin-top:24px;padding-top:20px;border-top:1px solid #222;display:flex;gap:12px;flex-wrap:wrap;">
      <a href="${ghlLink}" style="display:inline-block;background:#c9a84c;color:#000;font-size:13px;font-weight:700;padding:11px 24px;border-radius:6px;text-decoration:none;">Open in GHL →</a>
      <a href="mailto:${email}" style="display:inline-block;background:#1e1e1e;color:#c9a84c;font-size:13px;font-weight:600;padding:11px 24px;border-radius:6px;text-decoration:none;border:1px solid #333;">Reply to ${firstName} →</a>
    </div>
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
          subject: `🔥 New ${levelLabel}: ${firstName || ''} ${lastName || ''} — ${revenue || 'Revenue N/A'}`,
          html: notifyHtml,
        }),
      }).catch(() => {});
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: true, contactId }),
    };

  } catch (err) {
    console.error('Onboarding error:', err);
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: false, error: 'Server error. Please try again.' }),
    };
  }
}
