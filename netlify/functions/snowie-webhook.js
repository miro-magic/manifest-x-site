/**
 * Snowie AI → GHL Bridge
 * Receives lead data from Donna (Snowie AI voice agent) and creates/tags
 * a contact in GoHighLevel, triggering the Sovereign Clarity Session automation.
 *
 * Snowie webhook URL: https://manifestxmastermind.com/.netlify/functions/snowie-webhook
 */

export async function handler(event) {
  // Allow OPTIONS for CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const GHL_API_KEY     = process.env.GHL_API_KEY;
  const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
  const GHL_BASE        = 'https://services.leadconnectorhq.com';

  let payload;
  try {
    payload = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  // Snowie sends various field names — normalize them
  const firstName = payload.first_name || payload.firstName || (payload.name || '').split(' ')[0] || '';
  const lastName  = payload.last_name  || payload.lastName  || (payload.name || '').split(' ').slice(1).join(' ') || '';
  const email     = payload.email      || payload.email_address || '';
  const phone     = payload.phone      || payload.phone_number  || '';
  const agentName = payload.agent_name || 'Donna';
  const sessionId = payload.session_id || payload.conversation_id || '';

  if (!email && !phone) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'At least email or phone is required' }),
    };
  }

  const headers = {
    'Authorization': `Bearer ${GHL_API_KEY}`,
    'Content-Type': 'application/json',
    'Version': '2021-07-28',
  };

  try {
    // 1. Search for existing contact by email
    let contactId = null;

    if (email) {
      const searchRes = await fetch(
        `${GHL_BASE}/contacts/search/duplicate?locationId=${GHL_LOCATION_ID}&email=${encodeURIComponent(email)}`,
        { headers }
      );
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        contactId = searchData?.contact?.id || null;
      }
    }

    // 2. Create or update contact
    const contactPayload = {
      locationId: GHL_LOCATION_ID,
      firstName,
      lastName,
      email,
      phone,
      source: `Snowie AI — ${agentName}`,
      tags: ['snowie-lead', 'sovereign-clarity-session'],
      customFields: sessionId
        ? [{ key: 'snowie_session_id', field_value: sessionId }]
        : [],
    };

    let contactRes;
    if (contactId) {
      // Update existing
      contactRes = await fetch(`${GHL_BASE}/contacts/${contactId}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(contactPayload),
      });
    } else {
      // Create new
      contactRes = await fetch(`${GHL_BASE}/contacts/`, {
        method: 'POST',
        headers,
        body: JSON.stringify(contactPayload),
      });
    }

    if (!contactRes.ok) {
      const errText = await contactRes.text();
      console.error('GHL contact error:', errText);
      return {
        statusCode: 502,
        body: JSON.stringify({ error: 'GHL contact creation failed', detail: errText }),
      };
    }

    const contactData = await contactRes.json();
    const finalContactId = contactData?.contact?.id || contactId;

    // 3. Add a note with conversation context if provided
    if (sessionId && finalContactId) {
      const noteBody = [
        `Snowie AI conversation via ${agentName}`,
        `Session ID: ${sessionId}`,
        payload.summary ? `Summary: ${payload.summary}` : '',
        payload.transcript ? `Transcript snippet: ${payload.transcript.slice(0, 500)}` : '',
      ].filter(Boolean).join('\n');

      await fetch(`${GHL_BASE}/contacts/${finalContactId}/notes`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ body: noteBody, userId: '8h3sDQFWDUzUGc1GrT6Z' }),
      });
    }

    return {
      statusCode: 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        success: true,
        contactId: finalContactId,
        action: contactId ? 'updated' : 'created',
        tags: ['snowie-lead', 'sovereign-clarity-session'],
      }),
    };

  } catch (err) {
    console.error('Snowie webhook error:', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Internal server error', message: err.message }),
    };
  }
}
