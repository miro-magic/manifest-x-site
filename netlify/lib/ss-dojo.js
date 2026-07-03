// Shared Dojo Board helpers — belts, stripes, and week/sprint time buckets.
// Used by sales-samurai-sync.js (writes) and sales-samurai-leaderboard.js (reads).

export const BELTS = [
  { name: 'White Belt',  color: '#ECE9E2', min: 0 },
  { name: 'Blue Belt',   color: '#2F6FB0', min: 100 },
  { name: 'Purple Belt', color: '#6B4E9E', min: 400 },
  { name: 'Brown Belt',  color: '#6B4A2B', min: 1000 },
  { name: 'Black Belt',  color: '#1f1f22', min: 2500 },
  { name: 'Red Belt',    color: '#B01E28', min: 5000 },
  { name: 'Gold Belt',   color: '#c9a84c', min: 10000 },
];

export function beltIndexFor(xp) {
  let i = 0;
  for (let k = 0; k < BELTS.length; k++) if (xp >= BELTS[k].min) i = k;
  return i;
}
export function beltName(xp) { return BELTS[beltIndexFor(xp)].name; }

// Stripes 0–4: progress within the current belt toward the next.
export function stripesFor(xp) {
  const i = beltIndexFor(xp);
  const next = BELTS[i + 1];
  if (!next) return 4;
  const frac = (xp - BELTS[i].min) / (next.min - BELTS[i].min);
  return Math.max(0, Math.min(4, Math.floor(frac * 4)));
}

// Monday-anchored week key: 'YYYY-MM-DD' of this week's Monday (UTC).
export function weekKey(now = Date.now()) {
  const d = new Date(now);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow));
  return monday.toISOString().slice(0, 10);
}

// Sprint windows: the current sprint ends 2026-08-15, then rolling 90-day quarters.
const SPRINT_ANCHOR_END = Date.UTC(2026, 7, 15); // Aug 15 2026 (month index 7 = August)
const SPRINT_MS = 90 * 24 * 60 * 60 * 1000;
export function currentSprint(now = Date.now()) {
  let end = SPRINT_ANCHOR_END;
  while (now > end) end += SPRINT_MS;
  while (now <= end - SPRINT_MS) end -= SPRINT_MS;
  const endDate = new Date(end);
  const label = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const endsInDays = Math.max(0, Math.ceil((end - now) / (24 * 60 * 60 * 1000)));
  return { key: 's-' + endDate.toISOString().slice(0, 10), label: `→ ${label}`, endsInDays };
}

// "Miro Heyink" -> "Miro H." (privacy on a shared board)
export function displayName(fullName) {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A Samurai';
  const li = parts.length > 1 ? ' ' + parts[parts.length - 1][0].toUpperCase() + '.' : '';
  return (parts[0] + li).slice(0, 40);
}
