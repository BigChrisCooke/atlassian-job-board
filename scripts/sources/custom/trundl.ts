import type { Job } from '../../types.js';
import { buildStableJobId, decodeEntities, normaliseLocation } from '../../utils/normalise.js';

// Trundl (Platinum Enterprise Atlassian Solution Partner - US/Canada/India).
// They're a pure Atlassian shop with a small board, so we scrape all roles
// (no title filter).
//
// In late 2026 Trundl redesigned: the old /trundl-careers/ page now 404s and
// roles moved to an Elementor listings page with one URL per role:
//   <h1><a href="https://trundl.com/job-listing/{slug}/">Title</a></h1>
// Each card reads, as text: Department, Title, Location, Type, "View role".
// The page repeats each card for its filter tabs, so dedupe by slug.
const LISTINGS_URL = 'https://trundl.com/job-listings/';

function htmlToLines(html: string): string[] {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(h[1-6]|p|div|li|span|a)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export async function scrapeTrundl(): Promise<Job[]> {
  const res = await fetch(LISTINGS_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ApwideJobBot/1.0)' },
  });
  if (!res.ok) throw new Error(`Trundl: HTTP ${res.status}`);

  const html = await res.text();
  const links = [...html.matchAll(/href="(https:\/\/trundl\.com\/job-listing\/([^"/]+)\/?)"[^>]*>([^<]+)</g)];

  // An explicit empty board is fine; a page with neither roles nor the
  // empty-state text means the layout changed under us.
  if (links.length === 0) {
    if (/\b0 open positions\b/i.test(html)) return [];
    throw new Error('Trundl: no job-listing links found — page layout may have changed');
  }

  const lines = htmlToLines(html);
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const jobs: Job[] = [];

  for (const [, url, slug, rawTitle] of links) {
    if (seen.has(slug)) continue;
    seen.add(slug);

    const title = decodeEntities(rawTitle).replace(/\s+/g, ' ').trim();
    const at = lines.indexOf(title);
    const card = at >= 0 ? lines.slice(at + 1, at + 4) : [];
    const end = card.indexOf('View role');
    const [location = '', type] = end >= 0 ? card.slice(0, end) : card;
    const department = at > 0 ? lines[at - 1] : undefined;

    jobs.push({
      id: buildStableJobId('trundl', slug),
      sourceId: slug,
      source: 'Trundl',
      title,
      company: 'Trundl',
      location,
      // Trundl's board misspells Hyderabad ("Hyederabad") on some cards.
      locationNormalised: normaliseLocation(location.replace(/hyederabad/i, 'Hyderabad')),
      department: department && department !== 'View role' ? department : undefined,
      type: type || undefined,
      url,
      firstSeen: now,
      lastSeen: now,
      isActive: true,
    });
  }

  return jobs;
}
