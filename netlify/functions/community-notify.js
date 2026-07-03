/**
 * community-notify.js
 * Manifest X Mastermind — Community Event Fan-Out
 *
 * Receives webhook POSTs from GHL when community events fire,
 * then fans out notifications to Slack (and logs for debugging).
 *
 * GHL Webhook URL (paste into each GHL workflow):
 *   https://manifestxmastermind.com/.netlify/functions/community-notify
 *
 * Required Netlify env vars:
 *   SLACK_WEBHOOK_URL  — Incoming webhook URL from your Slack app
 *                        Create at: https://api.slack.com/apps → Incoming Webhooks
 *   GHL_API_KEY        — Already set
 */

const SLACK_WEBHOOK_URL = process.env.SLACK_WEBHOOK_URL;
const GHL_API_KEY = process.env.GHL_API_KEY;

// ─── Slack message builders ──────────────────────────────────────────────────

const LEVEL_EMOJI = {
  'chain_breaker':  '⛓️',
  'sovereign':      '👑',
  'mastermind':     '🧠',
  'empire_builder': '🏆',
};

function buildNewMemberSlack(member) {
  return {
    username: 'MXM Community',
    icon_emoji: ':sparkles:',
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: '🔑 New Member Joined', emoji: true }
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Name:*\n${member.name || 'Unknown'}` },
          { type: 'mrkdwn', text: `*Email:*\n${member.email || '—'}` },
          { type: 'mrkdwn', text: `*Level:*\n${member.level || 'Connect'}` },
          { type: 'mrkdwn', text: `*Phone:*\n${member.phone || '—'}` },
        ]
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: `_"${member.message || 'A new chain breaker has entered the room.'}"_` }
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'View in GHL', emoji: true },
            url: `https://app.gohighlevel.com/location/55OHM3Qw8fMK9RyQzTsj/contacts/detail/${member.contactId || ''}`,
            style: 'primary'
          }
        ]
      },
      { type: 'divider' }
    ]
  };
}

function buildWinSpotlightSlack(member) {
  return {
    username: 'MXM Community',
    icon_emoji: ':fire:',
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: '🔥 Win to Spotlight', emoji: true }
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${member.name || 'A member'}* just posted a win worth amplifying:\n\n> ${member.message || '(see community)'}`
        }
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: '👉 *Action:* Screenshot this win for Instagram + celebrate them publicly in the community.' }
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'View Community Post', emoji: true },
            url: 'https://members.manifestxmastermind.com',
            style: 'primary'
          }
        ]
      },
      { type: 'divider' }
    ]
  };
}

function buildLevelUpSlack(member) {
  const emoji = LEVEL_EMOJI[member.level?.toLowerCase().replace(/\s/g, '_')] || '⭐';
  return {
    username: 'MXM Community',
    icon_emoji: ':crown:',
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `${emoji} Level Up Alert`, emoji: true }
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${member.name || 'A member'}* just hit *${member.level || 'a new level'}* in the MXM community! 🎉\n\n_Consider giving them a personal shoutout in #leaderboard-flex._`
        }
      },
      { type: 'divider' }
    ]
  };
}

function buildMiroLiveSlack(member) {
  return {
    username: 'MXM Community',
    icon_emoji: ':red_circle:',
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: '🔴 Miro is Going Live', emoji: true }
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${member.message || 'Miro is live in the community right now.'}*\n\nSMS + Email + WhatsApp blast has been triggered to all members.`
        }
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Join Live Session', emoji: true },
            url: 'https://members.manifestxmastermind.com',
            style: 'danger'
          }
        ]
      },
      { type: 'divider' }
    ]
  };
}

function buildLessonCompleteSlack(member) {
  return {
    username: 'MXM Community',
    icon_emoji: ':white_check_mark:',
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `✅ *${member.name || 'A member'}* just completed *${member.lesson || 'a course lesson'}*.\n_Points awarded. Keep the momentum going._`
        }
      }
    ]
  };
}

function buildGenericSlack(event, member) {
  return {
    username: 'MXM Community',
    icon_emoji: ':bell:',
    text: `*[${event}]* ${member.name || 'Member'} — ${member.message || 'Community event fired.'}`
  };
}

// ─── Slack poster ─────────────────────────────────────────────────────────────

async function postToSlack(payload) {
  if (!SLACK_WEBHOOK_URL) {
    console.warn('SLACK_WEBHOOK_URL not set — skipping Slack notification');
    return { skipped: true };
  }
  const res = await fetch(SLACK_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Slack webhook failed: ${res.status} ${text}`);
  }
  return { ok: true };
}

// ─── Main handler ─────────────────────────────────────────────────────────────

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      },
      body: ''
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  // Normalise payload — GHL webhooks send different shapes depending on trigger
  // We also accept direct POSTs from our own workflows with explicit fields
  const eventType = (body.event || body.type || body.workflow_event || 'unknown').toLowerCase();
  const member = {
    name:      body.member?.name  || body.contact_name || body.full_name  || body.name  || '',
    email:     body.member?.email || body.contact_email || body.email || '',
    phone:     body.member?.phone || body.phone || '',
    level:     body.member?.level || body.level || body.reward_level || '',
    lesson:    body.member?.lesson || body.lesson_name || body.lesson || '',
    message:   body.member?.message || body.message || body.note || '',
    contactId: body.member?.contactId || body.contact_id || body.contactId || '',
  };

  console.log(`[community-notify] event=${eventType}`, JSON.stringify(member));

  // Build the right Slack message
  let slackPayload;
  switch (eventType) {
    case 'new_member':
    case 'group_access_granted':
    case 'membership_granted':
      slackPayload = buildNewMemberSlack(member);
      break;

    case 'win_posted':
    case 'win_spotlight':
      slackPayload = buildWinSpotlightSlack(member);
      break;

    case 'level_up':
    case 'leaderboard_level_changed':
    case 'reward_level_changed':
      slackPayload = buildLevelUpSlack(member);
      break;

    case 'miro_live':
    case 'going_live':
      slackPayload = buildMiroLiveSlack(member);
      break;

    case 'lesson_complete':
    case 'course_lesson_completed':
      slackPayload = buildLessonCompleteSlack(member);
      break;

    default:
      slackPayload = buildGenericSlack(eventType, member);
  }

  try {
    const slackResult = await postToSlack(slackPayload);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ok: true,
        event: eventType,
        slack: slackResult
      })
    };
  } catch (err) {
    console.error('[community-notify] Error:', err.message);
    // Return 200 so GHL doesn't retry endlessly — just log the failure
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: err.message })
    };
  }
};
