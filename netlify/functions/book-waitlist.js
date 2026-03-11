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

  const { firstName, lastName, email } = data;

  if (!email) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Email is required' }) };
  }

  try {
    // Create / upsert contact in GHL with book-waitlist tag
    const contactRes = await fetch(`${GHL_BASE}/contacts/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${GHL_API_KEY}`,
        Version: '2021-07-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        firstName: firstName || '',
        lastName:  lastName  || '',
        email,
        locationId: GHL_LOCATION_ID,
        tags: ['book-waitlist', 'generational-worth'],
        source: 'Manifest X Website — Book Waitlist',
      }),
    });

    const contact = await contactRes.json();
    const contactId = contact?.contact?.id || contact?.id;

    // Add a note marking the waitlist sign-up
    if (contactId) {
      await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GHL_API_KEY}`,
          Version: '2021-07-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          body: `📚 BOOK WAITLIST SIGN-UP\n\nGenerational Worth: Abundance is an Inside Job\nLaunching: October 30, 2026\n\nJoined via: manifestxmastermind.com/book`,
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
    console.error('GHL book-waitlist error:', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ success: false, error: 'Server error. Please try again.' }),
    };
  }
}
