// Sales Samurai — Dojo Board leaderboard (read-only).
// Reads the ss-leaderboard blob store (mirrored on every profile save) and
// returns three views: Week (movers), Sprint (90-day + collective goal), and
// Belt Rank (all-time). Plus the caller's rank + a small "circle" around them.
import { BELTS, beltIndexFor, stripesFor, weekKey, currentSprint, displayName } from '../lib/ss-dojo.js';

const ALLOWED_ORIGINS = ['https://manifestxmastermind.com', 'https://www.manifestxmastermind.com'];
function isAllowedOrigin(o) {
  let h; try { h = new URL(o).hostname; } catch { return false; }
  return h === 'manifestxmastermind.com'
    || h === 'www.manifestxmastermind.com'
    || h === 'manifest-x-mastermind.netlify.app'
    || h.endsWith('--manifest-x-mastermind.netlify.app');
}
function corsHeaders(event) {
  const o = event && event.headers && (event.headers.origin || event.headers.Origin);
  const allow = (o && isAllowedOrigin(o)) ? o : 'https://manifestxmastermind.com';
  return { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allow, 'Access-Control-Allow-Headers': 'Content-Type, x-ss-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
}

export async function handler(event) {
  const headers = corsHeaders(event);
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: 'Method Not Allowed' };
  const origin = event.headers.origin || event.headers.Origin;
  if (origin && !isAllowedOrigin(origin)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };

  let email = '';
  try { email = (JSON.parse(event.body || '{}').email || '').trim().toLowerCase(); } catch {}

  const sp = currentSprint();
  const emptyView = { top: [], you: null, circle: [], total: 0 };
  const fail = { week: emptyView, sprint: { ...emptyView, collective: collective(0, sp) }, belt: emptyView };

  try {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore('ss-leaderboard');
    // Single strongly-consistent aggregate blob (see sync.js note).
    const all = (await store.get('ss-lb-all', { type: 'json' }).catch(() => null)) || {};
    const members = Object.values(all).filter(m => m && typeof m.xp === 'number');
    if (!members.length) return ok(headers, fail);

    const wk = weekKey();
    const rows = members.map(m => {
      const i = beltIndexFor(m.xp);
      return {
        email: (m.email || '').toLowerCase(),
        name: displayName(m.name),
        xp: m.xp,
        belt: BELTS[i].name,
        beltColor: BELTS[i].color,
        stripes: stripesFor(m.xp),
        isMaster: i === BELTS.length - 1, // Gold = Master Closer
        weekGain: m.weekKey === wk ? Math.max(0, m.xp - (m.weekStartXp || 0)) : 0,
        sprintGain: m.sprintKey === sp.key ? Math.max(0, m.xp - (m.sprintStartXp || 0)) : 0,
      };
    });

    const pick = (r) => ({
      name: r.name, belt: r.belt, beltColor: r.beltColor, stripes: r.stripes,
      xp: r.xp, rank: r.rank, weekGain: r.weekGain, sprintGain: r.sprintGain,
      isMaster: r.isMaster, you: r.email === email,
    });

    const view = (metric) => {
      const sorted = [...rows].sort((a, b) => b[metric] - a[metric] || b.xp - a.xp);
      sorted.forEach((r, i) => (r.rank = i + 1));
      const myIdx = sorted.findIndex(r => r.email === email);
      return {
        top: sorted.slice(0, 3).map(pick),
        you: myIdx >= 0 ? pick(sorted[myIdx]) : null,
        circle: myIdx >= 0 ? sorted.slice(Math.max(0, myIdx - 1), myIdx + 2).map(pick) : [],
        total: sorted.length,
      };
    };

    const sprintTotal = rows.reduce((s, r) => s + r.sprintGain, 0);
    return ok(headers, {
      week: view('weekGain'),
      sprint: { ...view('sprintGain'), collective: collective(sprintTotal, sp) },
      belt: view('xp'),
    });
  } catch (e) {
    console.error('leaderboard error:', e);
    return ok(headers, fail);
  }
}

function collective(total, sp) {
  return { total, goal: Number(process.env.SS_SPRINT_GOAL) || 20000, endsInDays: sp.endsInDays, label: sp.label };
}
function ok(headers, body) { return { statusCode: 200, headers, body: JSON.stringify(body) }; }
