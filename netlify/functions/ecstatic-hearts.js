/**
 * Ecstatic Hearts — General Form Handler
 * Handles: festival name poll, retreat inquiry, festival ticket request
 * POST /netlify/functions/ecstatic-hearts
 * Body: { formType, firstName, lastName, email, phone?, ...formSpecificFields }
 */
export async function handler(event) {
  const CORS = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: CORS };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed', headers: CORS };
  }

  const GHL_API_KEY     = process.env.SCOTTIEO_GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.SCOTTIEO_GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';
  const NOTIFY_EMAIL    = 'tantra@ecstatichearts.com';

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }), headers: CORS }; }

  const {
    formType = 'unknown',
    firstName = 'Festival',
    lastName  = 'Visitor',
    email     = '',
    phone     = '',
    pollVote,
    ticketTier,
    message,
    retreatInterest,
  } = data;

  // ── TAG MAP ──
  const tagMap = {
    festivalNamePoll:  ['rhf-festival-poll', 'rhf-austin-2026'],
    festivalTicket:    ['rhf-ticket-request', 'rhf-austin-2026'],
    earlyAccess:       ['rhf-early-access', 'rhf-austin-2026'],
    retreatInquiry:    ['rhf-retreat-inquiry'],
    generalContact:    ['rhf-contact'],
  };
  const tags = tagMap[formType] || ['rhf-website-form'];

  // ── BUILD NOTE ──
  const noteLines = [
    `FORM: ${formType.toUpperCase()}`,
    `Name: ${firstName} ${lastName}`,
    `Email: ${email || 'Not provided'}`,
    `Phone: ${phone || 'Not provided'}`,
  ];
  if (pollVote)        noteLines.push(`Festival Name Vote: ${pollVote}`);
  if (ticketTier)      noteLines.push(`Ticket Tier: ${ticketTier}`);
  if (retreatInterest) noteLines.push(`Retreat Interest: ${retreatInterest}`);
  if (message)         noteLines.push(`Message: ${message}`);
  noteLines.push('', `Source: RadiantHearts Festival Website`, `Submitted: ${new Date().toISOString()}`);

  const note = noteLines.join('\n');

  // ── GHL: UPSERT CONTACT ──
  let contactId = null;
  if (GHL_API_KEY && email) {
    try {
      const ghlHeaders = {
        Authorization:  `Bearer ${GHL_API_KEY}`,
        'Content-Type': 'application/json',
        Version:        '2021-07-28',
      };

      // Search for existing contact by email
      const searchRes = await fetch(
        `${GHL_BASE}/contacts/?locationId=${GHL_LOCATION_ID}&email=${encodeURIComponent(email)}`,
        { headers: ghlHeaders }
      );
      const searchData = await searchRes.json();
      contactId = searchData?.contacts?.[0]?.id || null;

      if (contactId) {
        // Update existing
        await fetch(`${GHL_BASE}/contacts/${contactId}`, {
          method:  'PUT',
          headers: ghlHeaders,
          body:    JSON.stringify({ firstName, lastName, phone }),
        });
      } else {
        // Create new
        const createRes = await fetch(`${GHL_BASE}/contacts/`, {
          method:  'POST',
          headers: ghlHeaders,
          body:    JSON.stringify({
            locationId: GHL_LOCATION_ID,
            firstName, lastName, email, phone,
            source: 'RadiantHearts Festival Website',
          }),
        });
        const created = await createRes.json();
        contactId = created?.contact?.id || null;
      }

      // Add tags
      if (contactId && tags.length) {
        await fetch(`${GHL_BASE}/contacts/${contactId}/tags`, {
          method:  'POST',
          headers: ghlHeaders,
          body:    JSON.stringify({ tags }),
        });
      }

      // Add note
      if (contactId) {
        await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
          method:  'POST',
          headers: ghlHeaders,
          body:    JSON.stringify({ userId: contactId, body: note }),
        });
      }
    } catch (err) {
      console.error('GHL error:', err.message);
    }
  }

  return {
    statusCode: 200,
    headers: { ...CORS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ success: true, contactId }),
  };
}
