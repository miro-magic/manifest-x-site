export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const GHL_API_KEY     = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';
  const HEADERS = {
    Authorization: `Bearer ${GHL_API_KEY}`,
    Version: '2021-07-28',
    'Content-Type': 'application/json',
  };

  let data;
  try { data = JSON.parse(event.body); }
  catch { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const { firstName, lastName, email } = data;
  if (!email) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Email is required' }) };
  }

  try {
    // Step 1: Look up contact by email first
    const searchRes = await fetch(
      `${GHL_BASE}/contacts/?locationId=${GHL_LOCATION_ID}&query=${encodeURIComponent(email)}`,
      { headers: HEADERS }
    );
    const searchData = await searchRes.json();
    const existing = searchData?.contacts?.find(
      c => c.email?.toLowerCase() === email.toLowerCase()
    );

    let contactId;

    if (existing) {
      // Step 2a: Contact exists — update tags via PATCH
      contactId = existing.id;
      const existingTags = existing.tags || [];
      const newTags = [...new Set([...existingTags, 'book-waitlist', 'generational-worth', 'workbook-access'])];

      await fetch(`${GHL_BASE}/contacts/${contactId}`, {
        method: 'PUT',
        headers: HEADERS,
        body: JSON.stringify({ tags: newTags }),
      });
    } else {
      // Step 2b: New contact — create with tags
      const createRes = await fetch(`${GHL_BASE}/contacts/`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({
          firstName: firstName || '',
          lastName:  lastName  || '',
          email,
          locationId: GHL_LOCATION_ID,
          tags: ['book-waitlist', 'generational-worth', 'workbook-access'],
          source: 'Manifest X Website — Book Waitlist',
        }),
      });
      const created = await createRes.json();
      contactId = created?.contact?.id || created?.id;
    }

    // Step 3: Add waitlist note
    if (contactId) {
      await fetch(`${GHL_BASE}/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: HEADERS,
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
