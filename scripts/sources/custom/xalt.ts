import * as cheerio from 'cheerio';
import type { Job } from '../../types.js';
import { buildStableJobId, normaliseLocation } from '../../utils/normalise.js';

const CAREERS_URL = 'https://www.xalt.de/en/careers/';

// The September 2026 redesign replaced WordPress post IDs with URL slugs.
// Keep the original identities so dedupe preserves firstSeen and updates URLs.
const LEGACY_IDS: Record<string, string> = {
  'project-manager-digitalization-projects': '23881',
  'atlassian-ai-consultant': '34117',
  'lead-atlassian-consultant': '18922',
  'senior-atlassian-consultant': '27373',
  'jira-confluence-administrator': '23602',
  'junior-atlassian-consultant': '29316',
};

interface PostingSchema {
  '@type'?: string;
  '@graph'?: PostingSchema[];
  jobLocation?: Array<{ address?: { addressLocality?: string } }>;
  employmentType?: string[];
}

export async function scrapeXalt(): Promise<Job[]> {
  const res = await fetch(CAREERS_URL, {
    headers: { 'User-Agent': 'ApwideJobBot/1.0' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`XALT: HTTP ${res.status}`);
  const $ = cheerio.load(await res.text());
  if (!$('#jobs').length) throw new Error('XALT: open positions section missing; check careers layout');

  const cards = new Map<string, { title: string; description: string }>();
  $('#jobs a[href]').each((_, element) => {
    const card = $(element);
    const url = new URL(card.attr('href')!, CAREERS_URL);
    const title = card.find('h3').text().trim();
    if (url.origin !== new URL(CAREERS_URL).origin || !/^\/en\/job\/[^/]+\/$/.test(url.pathname) || !title) return;
    cards.set(url.href, { title, description: card.find('p').first().text().trim() });
  });
  if (!cards.size && !/no (?:open positions|vacancies|jobs)/i.test($('#jobs').text())) {
    throw new Error('XALT: no recognizable job cards; check careers layout');
  }

  const jobs: Job[] = [];
  for (const [url, card] of cards) {
    if (new URL(url).pathname === '/en/job/unsolicited-application/') continue;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const detail = await fetch(url, {
      headers: { 'User-Agent': 'ApwideJobBot/1.0' },
      signal: AbortSignal.timeout(30_000),
    });
    // Removed between the list and detail requests.
    if (detail.status === 404 || detail.status === 410) continue;
    if (!detail.ok) throw new Error(`XALT: HTTP ${detail.status} for ${url}`);
    const page = cheerio.load(await detail.text());
    const hero = page('main section').first();
    const labels = hero.find('li span').map((_, el) => page(el).text().trim()).get();
    if (!hero.find('h1').length || !labels.length) throw new Error(`XALT: job detail layout changed for ${url}`);
    // Preserve the original department-based scope, excluding DevOps and sales.
    if (!labels.includes('Atlassian')) continue;

    const schemas = page('script[type="application/ld+json"]').toArray()
      .flatMap((element) => {
        const schema = JSON.parse(page(element).text()) as PostingSchema;
        return schema['@graph'] ?? [schema];
      });
    const posting = schemas.find((schema) => schema['@type'] === 'JobPosting');
    const locations = posting?.jobLocation?.map((place) => place.address?.addressLocality).filter(Boolean);
    if (!locations?.length) throw new Error(`XALT: job location metadata missing for ${url}`);
    const location = locations.join(', ');
    const slug = new URL(url).pathname.split('/').filter(Boolean).pop()!;
    const sourceId = LEGACY_IDS[slug] ?? slug;
    const now = new Date().toISOString();
    jobs.push({
      id: buildStableJobId('xalt', sourceId), sourceId, source: 'XALT', company: 'XALT',
      // The redesigned site's JSON-LD title is "Ohne Titel"; use the visible card.
      title: card.title, description: card.description, department: 'Atlassian',
      location, locationNormalised: normaliseLocation(location),
      type: posting?.employmentType?.join(', '), url,
      firstSeen: now, lastSeen: now, isActive: true,
    });
  }
  return jobs;
}
