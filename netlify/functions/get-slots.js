export async function handler(event) {
  // CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders() };
  }

  const { calendarId, startDate, endDate, timezone = 'America/Los_Angeles' } = event.queryStringParameters || {};

  if (!calendarId || !startDate || !endDate) {
    return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'Missing required params' }) };
  }

  try {
    const url = `https://services.leadconnectorhq.com/calendars/${calendarId}/free-slots?startDate=${startDate}&endDate=${endDate}&timezone=${timezone}`;
    const res = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${process.env.GHL_API_KEY}`,
        'Version': '2021-07-28'
      }
    });
    const data = await res.json();
    return { statusCode: 200, headers: corsHeaders(), body: JSON.stringify(data) };
  } catch (err) {
    return { statusCode: 500, headers: corsHeaders(), body: JSON.stringify({ error: err.message }) };
  }
}

function corsHeaders() {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}
