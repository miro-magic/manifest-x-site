export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders() };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders(), body: 'Method Not Allowed' };
  }

  let payload;
  try {
    payload = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  // Only process registration/RSVP events
  const eventType = payload.event_type || payload.type || '';
  const isRegistration = eventType.includes('registered') || eventType.includes('rsvp') || eventType.includes('guest');
  if (!isRegistration) {
    return { statusCode: 200, headers: corsHeaders(), body: JSON.stringify({ skipped: true, reason: 'not a registration event', eventType }) };
  }

  // Extract attendee + event data (Luma payload shapes vary by version)
  const guest = payload.data?.guest || payload.guest || {};
  const lumaEvent = payload.data?.event || payload.event || {};

  const name  = guest.name || guest.full_name || '';
  const email = guest.email || '';
  const phone = guest.phone_number || guest.phone || undefined;
  const eventName = lumaEvent.name || lumaEvent.title || 'Luma Event';
  const eventUrl  = lumaEvent.url || lumaEvent.event_url || undefined;

  if (!email) {
    return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'No email in webhook payload' }) };
  }

  // Slug the event name into a GHL tag: "Theta Thursday" → "luma-theta-thursday"
  const eventTag = 'luma-' + eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  try {
    // Upsert contact with event tags
    const upsertRes = await fetch('https://services.leadconnectorhq.com/contacts/upsert', {
      method: 'POST',
      headers: ghlHeaders(),
      body: JSON.stringify({
        locationId: process.env.GHL_LOCATION_ID,
        name,
        email,
        phone,
        tags: ['luma-rsvp', eventTag],
        source: `Luma — ${eventName}`,
      }),
    });
    const upsertData = await upsertRes.json();
    const contactId = upsertData?.contact?.id;

    // Add a note with event details
    if (contactId) {
      await fetch(`https://services.leadconnectorhq.com/contacts/${contactId}/notes`, {
        method: 'POST',
        headers: ghlHeaders(),
        body: JSON.stringify({
          body: `📅 LUMA RSVP\n\nEvent: ${eventName}${eventUrl ? `\nURL: ${eventUrl}` : ''}\nType: ${eventType}\n\nVia: Luma webhook`,
          userId: contactId,
        }),
      });
    }

    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({ success: true, contactId, tags: ['luma-rsvp', eventTag] }),
    };
  } catch (err) {
    console.error('luma-webhook error:', err);
    return { statusCode: 500, headers: corsHeaders(), body: JSON.stringify({ error: err.message }) };
  }
}

function ghlHeaders() {
  return {
    Authorization: `Bearer ${process.env.GHL_API_KEY}`,
    Version: '2021-04-15',
    'Content-Type': 'application/json',
  };
}

function corsHeaders() {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}
