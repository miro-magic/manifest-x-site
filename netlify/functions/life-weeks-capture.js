export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const GHL_API_KEY     = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const { email, phone, birthday, weeksLived, weeksRemaining } = data;

  if (!email) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Email required' }) };
  }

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
        email,
        phone: phone || undefined,
        locationId: GHL_LOCATION_ID,
        tags: ['life-in-weeks', 'website-lead'],
        source: 'Life in Weeks Tool',
        customField: [
          { key: 'birthday', value: birthday || '' },
        ],
      }),
    });

    const contact = await contactRes.json();
    const contactId = contact?.contact?.id || contact?.id;

    // 2. Add a note with their life stats
    if (contactId) {
      await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GHL_API_KEY}`,
          Version: '2021-07-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          body: `📅 YOUR LIFE IN WEEKS — Tool Submission\n\nBirthday: ${birthday || 'N/A'}\nWeeks Lived: ${weeksLived || 'N/A'}\nWeeks Remaining (of 90yr): ${weeksRemaining || 'N/A'}\nSource: manifestxmastermind.com/life`,
          userId: contactId,
        }),
      });
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify({ success: true, contactId }),
    };

  } catch (err) {
    console.error('GHL error:', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ success: false, error: 'Server error.' }),
    };
  }
}
