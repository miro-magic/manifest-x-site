export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const GHL_API_KEY      = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID  = process.env.GHL_LOCATION_ID;
  const GHL_BASE         = 'https://services.leadconnectorhq.com';

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const { firstName, lastName, email, phone, business, revenue, goal, challenge, source } = data;

  // Build notes string for the GHL contact
  const notes = [
    `Business: ${business || 'N/A'}`,
    `Monthly Revenue: ${revenue || 'N/A'}`,
    `6-Month Income Goal: ${goal || 'N/A'}`,
    `Biggest Challenge: ${challenge || 'N/A'}`,
    `Source: ${source || 'N/A'}`,
    `Applied via: manifestxmastermind.com/apply`,
  ].join('\n');

  try {
    // 1. Create / upsert contact in GHL
    const contactRes = await fetch(`${GHL_BASE}/contacts/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${GHL_API_KEY}`,
        Version: '2021-07-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        firstName,
        lastName,
        email,
        phone,
        locationId: GHL_LOCATION_ID,
        tags: ['website-applicant', 'clarity-session-request'],
        source: 'Manifest X Website',
      }),
    });

    const contact = await contactRes.json();
    const contactId = contact?.contact?.id || contact?.id;

    // 2. Add a note with all the application details
    if (contactId) {
      await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GHL_API_KEY}`,
          Version: '2021-07-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          body: `🔥 NEW CLARITY SESSION APPLICATION\n\n${notes}`,
          userId: contactId,
        }),
      });
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: true, contactId }),
    };

  } catch (err) {
    console.error('GHL error:', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ success: false, error: 'Server error. Please try again.' }),
    };
  }
}
