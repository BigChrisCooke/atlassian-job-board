import * as cheerio from 'cheerio';
import type { Job } from '../../types.js';
import { buildStableJobId, normaliseLocation } from '../../utils/normalise.js';

// Softgile's own careers URL was removed. Its DOU company vacancies page
// provides current listings, individual application URLs and stable IDs.
const VACANCIES_URL = 'https://jobs.dou.ua/companies/softgile/vacancies/';

export async function scrapeSoftgile(): Promise<Job[]> {
  const res = await fetch(VACANCIES_URL, {
    headers: { 'User-Agent': 'ApwideJobBot/1.0' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Softgile DOU: HTTP ${res.status}`);
  const $ = cheerio.load(await res.text());
  const countText = $('.b-inner-page-header h1').text().trim();
  const countMatch = countText.match(/^(\d+)\s/);
  if (!$('#vacancyListId').length || !countMatch || !$('h1').toArray().some(el => $(el).text().trim() === 'Softgile')) {
    throw new Error('Softgile: unrecognized DOU vacancies layout');
  }

  const jobs = new Map<string, Job>();
  $('#vacancyListId li.l-vacancy').each((_, element) => {
    const card = $(element);
    const link = card.find('a.vt');
    const title = link.text().trim();
    const url = new URL(link.attr('href') ?? '', VACANCIES_URL);
    const id = url.pathname.match(/^\/companies\/softgile\/vacancies\/(\d+)\/$/)?.[1];
    if (url.origin !== 'https://jobs.dou.ua' || !id || !title) throw new Error('Softgile: invalid vacancy card');
    const location = card.find('.cities').text().trim()
      .replace(/віддалено/gi, 'Remote')
      .replace(/за кордоном/gi, 'Abroad')
      .replace(/Варшава/gi, 'Warsaw')
      .replace(/Польща/gi, 'Poland');
    const sourceId = `dou-${id}`;
    const now = new Date().toISOString();
    jobs.set(sourceId, {
      id: buildStableJobId('softgile', sourceId), sourceId, source: 'Softgile', company: 'Softgile',
      title, location, locationNormalised: normaliseLocation(location),
      description: card.find('.sh-info').text().replace(/\s+/g, ' ').trim(),
      url: `${url.origin}${url.pathname}`, firstSeen: now, lastSeen: now, isActive: true,
    });
  });
  // Fail visibly if DOU adds pagination or markup changes truncate the results.
  if (jobs.size !== Number(countMatch[1])) {
    throw new Error(`Softgile: incomplete vacancies list; expected ${countMatch[1]}, found ${jobs.size}`);
  }
  return [...jobs.values()];
}
