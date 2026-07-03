// push-token.js
// Receives device push tokens from the Manifest X mobile app
// Stores them on the GHL contact record as a custom field
// so GHL workflows can target push notifications per-device

const GHL_API_KEY      = process.env.GHL_API_KEY;
const GHL_LOCATION_ID  = process.env.GHL_LOCATION_ID;

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  const { token, platform, contactId, email } = body;

  if (!token) {
    return { statusCode: 400, body: 'Missing token' };
  }

  // If we have a contactId or email, update the GHL contact record
  // with the push token so workflows can use it
  if (contactId || email) {
    try {
      // Search for contact by email if no ID
      let ghlContactId = contactId;
      if (!ghlContactId && email) {
        const search = await fetch(
          `https://rest.gohighlevel.com/v1/contacts/search?email=${encodeURIComponent(email)}`,
          { headers: { Authorization: `Bearer ${GHL_API_KEY}` } }
        );
        const data = await search.json();
        ghlContactId = data?.contacts?.[0]?.id;
      }

      if (ghlContactId) {
        // Update contact with push token custom field
        await fetch(`https://rest.gohighlevel.com/v1/contacts/${ghlContactId}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${GHL_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            customField: {
              push_token:    token,
              push_platform: platform || 'unknown',
            },
          }),
        });
      }
    } catch (err) {
      // Non-fatal — token is logged, contact update failed
      console.error('GHL update failed:', err.message);
    }
  }

  // Always return 200 so the app doesn't retry on GHL failures
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true, platform: platform || 'unknown' }),
  };
};
