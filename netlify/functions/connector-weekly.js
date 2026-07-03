// Netlify Scheduled Function — Weekly Connector Scan
// Runs every Monday at 9am UTC
// Reads vault contact files from GitHub, runs pairwise matching, pushes report to vault

export const config = {
  schedule: '0 9 * * 1',
};

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_OWNER = process.env.GITHUB_OWNER;
const GITHUB_REPO  = process.env.GITHUB_REPO;
const GITHUB_API   = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;

// Fetch a file from GitHub and return its decoded text content + sha
async function getGithubFile(path) {
  const res = await fetch(`${GITHUB_API}/contents/${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) return null;
  const json = await res.json();
  const content = Buffer.from(json.content, 'base64').toString('utf8');
  return { content, sha: json.sha };
}

// List all files in a GitHub directory
async function listGithubDir(path) {
  const res = await fetch(`${GITHUB_API}/contents/${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json) ? json : [];
}

// Push a file to GitHub (create or update)
async function putGithubFile(path, content, message, sha = null) {
  const body = {
    message,
    content: Buffer.from(content, 'utf8').toString('base64'),
    ...(sha ? { sha } : {}),
  };
  await fetch(`${GITHUB_API}/contents/${path}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

// Parse a contact MD file into structured fields
function parseContact(filename, md) {
  const get = (header) => {
    const regex = new RegExp(`## ${header}[\\s\\S]*?\\n([\\s\\S]*?)(?=\\n---|\n## |$)`);
    const match = md.match(regex);
    return match ? match[1].replace(/^[-_*\s]+/gm, '').replace(/_[^_]+_/g, '').trim() : '';
  };

  const meta = (key) => {
    const m = md.match(new RegExp(`\\*\\*${key}\\*\\*:\\s*(.+)`));
    return m ? m[1].trim() : '';
  };

  return {
    filename,
    name: (md.match(/^# (.+)/m) || [])[1] || filename.replace('.md',''),
    status: meta('Status'),
    email: meta('Email'),
    x: get('X -- Deeper Pain Point'),
    y: get('Y -- Why Now'),
    z: get('Z -- The F\\*ck YES Vision'),
    superpowers: get('Superpowers'),
    offer: get('Offer / Program'),
    tags: (md.match(/#[\w-]+/g) || []).join(' '),
  };
}

// Score a pair: returns 0-100 based on how well they complement each other
function scorePair(a, b) {
  let score = 0;

  // Both active/warm (not pending/TBD-heavy)
  const aActive = /active|warm|client/i.test(a.status);
  const bActive = /active|warm|client/i.test(b.status);
  if (aActive) score += 15;
  if (bActive) score += 15;

  // Check if A's superpowers address B's pain, and vice versa
  const aSuper = a.superpowers.toLowerCase();
  const bSuper = b.superpowers.toLowerCase();
  const aPain  = a.x.toLowerCase();
  const bPain  = b.x.toLowerCase();

  // Keywords that suggest complementarity
  const businessKw  = ['business', 'revenue', 'sales', 'marketing', 'offer', 'funnel', 'scaling'];
  const healingKw   = ['healing', 'peace', 'inner', 'spiritual', 'wellness', 'energy', 'freedom'];
  const communityKw = ['community', 'connector', 'network', 'event', 'collaboration', 'retreat'];
  const contentKw   = ['content', 'brand', 'visibility', 'social', 'keynote', 'speaker', 'author'];

  const categoryMatch = (kws, text) => kws.some(k => text.includes(k));

  // Complementarity: one has what the other needs
  if (categoryMatch(businessKw, aSuper) && categoryMatch(businessKw, bPain)) score += 20;
  if (categoryMatch(businessKw, bSuper) && categoryMatch(businessKw, aPain)) score += 20;
  if (categoryMatch(healingKw, aSuper) && categoryMatch(healingKw, bPain)) score += 15;
  if (categoryMatch(healingKw, bSuper) && categoryMatch(healingKw, aPain)) score += 15;
  if (categoryMatch(communityKw, aSuper) || categoryMatch(communityKw, bSuper)) score += 10;
  if (categoryMatch(contentKw, aSuper) && categoryMatch(contentKw, bPain)) score += 10;
  if (categoryMatch(contentKw, bSuper) && categoryMatch(contentKw, aPain)) score += 10;

  // Shared vision keywords (Z alignment)
  const aVision = a.z.toLowerCase();
  const bVision = b.z.toLowerCase();
  const visionKws = ['legacy', 'community', 'impact', 'freedom', 'scale', 'movement'];
  const sharedVision = visionKws.filter(k => aVision.includes(k) && bVision.includes(k));
  score += sharedVision.length * 5;

  return Math.min(score, 100);
}

// Generate the intro framing for a pair
function buildMatchEntry(a, b, score) {
  const aFirst = a.name.split(' ')[0];
  const bFirst = b.name.split(' ')[0];

  return `### ${a.name} x ${b.name}
**Match score**: ${score}/100

**Why this works**: ${aFirst}'s superpowers (${a.superpowers.split('\n')[0].slice(0,80)}...) directly address what ${bFirst} is navigating right now. Their visions share common ground around ${
    ['legacy','community','freedom','scale','impact'].find(k =>
      a.z.toLowerCase().includes(k) && b.z.toLowerCase().includes(k)
    ) || 'transformation and growth'
  }.

**What to say to ${aFirst}**: "I want to connect you with someone whose work complements yours in a way I think you'll immediately feel."

**What to say to ${bFirst}**: "There's someone in this community I've been wanting to introduce you to — I think the timing is right."

**Suggested intro medium**: WhatsApp voice note → follow up with email intro

**Timing**: Now
`;
}

export async function handler() {
  if (!GITHUB_TOKEN || !GITHUB_OWNER || !GITHUB_REPO) {
    console.log('GitHub env vars not set — skipping connector scan');
    return { statusCode: 200, body: 'Skipped: GitHub not configured' };
  }

  try {
    // 1. Read all contact files from vault/contacts/
    const files = await listGithubDir('contacts');
    const mdFiles = files.filter(f => f.name.endsWith('.md') && !f.name.startsWith('_'));

    const contacts = [];
    for (const file of mdFiles) {
      const result = await getGithubFile(`contacts/${file.name}`);
      if (result) {
        contacts.push(parseContact(file.name, result.content));
      }
    }

    if (contacts.length < 2) {
      console.log('Not enough contacts for matching');
      return { statusCode: 200, body: 'Not enough contacts' };
    }

    // 2. Run pairwise scoring
    const pairs = [];
    for (let i = 0; i < contacts.length; i++) {
      for (let j = i + 1; j < contacts.length; j++) {
        const score = scorePair(contacts[i], contacts[j]);
        if (score > 20) { // Only surface meaningful matches
          pairs.push({ a: contacts[i], b: contacts[j], score });
        }
      }
    }

    // Sort by score, take top 5
    pairs.sort((a, b) => b.score - a.score);
    const top = pairs.slice(0, 5);

    if (top.length === 0) {
      console.log('No strong matches found this week');
      return { statusCode: 200, body: 'No strong matches' };
    }

    // 3. Build report
    const today = new Date().toISOString().split('T')[0];
    const report = `# Connector Report — ${today}

_Weekly matchmaking scan across ${contacts.length} contacts. Top ${top.length} introductions surfaced._

---

${top.map(p => buildMatchEntry(p.a, p.b, p.score)).join('\n---\n\n')}

---

_Generated by Manifest X connector-weekly Netlify function. Miro's intuition makes the final call._
`;

    // 4. Push report to vault
    const reportPath = `connections-reports/report-${today}.md`;
    const existing = await getGithubFile(reportPath);
    await putGithubFile(reportPath, report, `connector scan: ${today}`, existing?.sha);

    // Also overwrite latest.md for easy access
    const latest = await getGithubFile('connections-reports/latest.md');
    await putGithubFile('connections-reports/latest.md', report, `connector latest: ${today}`, latest?.sha);

    console.log(`Connector scan complete: ${top.length} matches surfaced`);
    return { statusCode: 200, body: JSON.stringify({ matches: top.length, date: today }) };

  } catch (err) {
    console.error('Connector scan error:', err);
    return { statusCode: 500, body: 'Error running connector scan' };
  }
}
