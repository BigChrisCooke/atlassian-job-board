import type { Job } from '../../types.js';
import { buildStableJobId, decodeEntities, normaliseLocation } from '../../utils/normalise.js';

const BASE_URL = 'https://www.communardo.de';
// The site's own "show all" link. TYPO3 404s on unknown query params, so the
// old `?limit=all` broke in Nov 2026 (issue #62). Fall back to the plain page,
// which currently lists every vacancy anyway.
const LIST_URLS = [
  `${BASE_URL}/karriere/?tx_commjobs_list%5Baction%5D=list&tx_commjobs_list%5Bcontroller%5D=Job&tx_commjobs_list%5BelementLimit%5D=all`,
  `${BASE_URL}/karriere/`,
];

// Speculative "open application" cards are not vacancies.
const NOT_A_JOB = /initiativbewerbung|open application|initiative application/i;

async function fetchListPage(): Promise<string> {
  let lastStatus = 0;
  for (const url of LIST_URLS) {
    const res = await fetch(url, { headers: { 'User-Agent': 'ApwideJobBot/1.0' } });
    if (res.ok) return res.text();
    lastStatus = res.status;
  }
  throw new Error(`Communardo: HTTP ${lastStatus}`);
}

export async function scrapeCommunardo(): Promise<Job[]> {
  const html = await fetchListPage();
  const now = new Date().toISOString();

  const jobPattern = /href="(\/karriere\/stellenangebot\/[^"]+)"[^>]*>\s*([^<]{5,200})/g;
  const matches = [...html.matchAll(jobPattern)];
  if (matches.length === 0) {
    throw new Error('Communardo: no vacancy links found — page layout may have changed');
  }

  const seen = new Set<string>();
  const jobs: Job[] = [];

  for (let i = 0; i < matches.length; i++) {
    const [, path, rawTitle] = matches[i];
    const title = decodeEntities(rawTitle).replace(/\s+/g, ' ').trim();
    if (seen.has(path) || !title || NOT_A_JOB.test(title) || NOT_A_JOB.test(path)) continue;
    seen.add(path);

    // The card's tag list (location etc.) sits between this link and the next one.
    const cardEnd = matches[i + 1]?.index ?? html.length;
    const card = html.slice(matches[i].index, cardEnd);
    const locMatch = card.match(/ico-location"[\s\S]*?<\/span>\s*([^<]+?)\s*</);
    const location = locMatch ? decodeEntities(locMatch[1]).trim() : 'Germany';

    const slug = path.split('/').filter(Boolean).pop() ?? path;

    jobs.push({
      id: buildStableJobId('communardo', slug),
      sourceId: slug,
      source: 'Communardo',
      title,
      company: 'Communardo',
      location,
      locationNormalised: normaliseLocation(location),
      url: `${BASE_URL}${path}`,
      firstSeen: now,
      lastSeen: now,
      isActive: true,
    });
  }

  return jobs;
}
