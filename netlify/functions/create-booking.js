export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders() };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders(), body: 'Method Not Allowed' };
  }

  let body;
  try { body = JSON.parse(event.body); }
  catch { return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'Invalid JSON' }) }; }

  const { calendarId, startTime, name, email, phone, notes } = body;
  if (!calendarId || !startTime || !name || !email) {
    return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'Missing required fields' }) };
  }

  const CALENDAR_TAGS = {
    'XpkvPoWCFcqFg8yrelTd': 'connection-call',
    'J7oUqNhBDznauOzKpTlo': 'strategy-session'
  };
  const callTypeTag = CALENDAR_TAGS[calendarId] || 'booking-form';

  try {
    // Step 1: upsert contact
    const contactRes = await fetch('https://services.leadconnectorhq.com/contacts/upsert', {
      method: 'POST',
      headers: ghlHeaders(),
      body: JSON.stringify({
        locationId: process.env.GHL_LOCATION_ID,
        name,
        email,
        phone: phone || undefined,
        tags: ['booking-form', callTypeTag]
      })
    });
    const contactData = await contactRes.json();
    const contactId = contactData?.contact?.id;

    // Step 2: create appointment
    const CALL_NAMES = {
      'XpkvPoWCFcqFg8yrelTd': 'Connection Call',
      'J7oUqNhBDznauOzKpTlo': 'Soul Aligned Strategy Session'
    };
    const ZOOM = 'https://us06web.zoom.us/j/9990861653 (Passcode: Hello)';
    const apptPayload = {
      calendarId,
      locationId: process.env.GHL_LOCATION_ID,
      assignedUserId: '8h3sDQFWDUzUGc1GrT6Z', // Miro — drives Google Calendar sync + user notification
      title: `${CALL_NAMES[calendarId] || 'Call'} — ${name} × Miro`,
      appointmentStatus: 'confirmed',
      address: ZOOM,
      meetingLocationType: 'custom',
      startTime,
      name,
      email,
      phone: phone || undefined,
      timezone: 'America/Los_Angeles',
      toNotify: true,
      notes: notes || undefined
    };
    if (contactId) apptPayload.contactId = contactId;

    const apptRes = await fetch('https://services.leadconnectorhq.com/calendars/events/appointments', {
      method: 'POST',
      headers: ghlHeaders(),
      body: JSON.stringify(apptPayload)
    });
    const apptData = await apptRes.json();

    if (!apptRes.ok) {
      return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: apptData?.message || 'Booking failed', details: apptData }) };
    }

    // Step 3: best-effort SMS confirmation — never blocks the booking
    let smsSent = false;
    if (contactId && phone) {
      try {
        const when = new Date(startTime).toLocaleString('en-US', {
          timeZone: 'America/Los_Angeles',
          weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
        });
        const smsRes = await fetch('https://services.leadconnectorhq.com/conversations/messages', {
          method: 'POST',
          headers: ghlHeaders(),
          body: JSON.stringify({
            type: 'SMS',
            contactId,
            message: `You're confirmed! ${CALL_NAMES[calendarId] || 'Your call'} with Miro — ${when} PT. Zoom: https://us06web.zoom.us/j/9990861653 Passcode: Hello`
          })
        });
        smsSent = smsRes.ok;
      } catch { /* SMS is best-effort */ }
    }

    return { statusCode: 200, headers: corsHeaders(), body: JSON.stringify({ success: true, id: apptData?.id, smsSent }) };
  } catch (err) {
    return { statusCode: 500, headers: corsHeaders(), body: JSON.stringify({ error: err.message }) };
  }
}

function ghlHeaders() {
  return {
    'Authorization': `Bearer ${process.env.GHL_API_KEY}`,
    'Version': '2021-07-28',
    'Content-Type': 'application/json'
  };
}

function corsHeaders() {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}
