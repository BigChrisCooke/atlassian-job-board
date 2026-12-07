import assert from 'node:assert/strict';
import test from 'node:test';
import { scrapeCommunardo } from './communardo.js';

const card = (slug: string, title: string, city: string) =>
  `<li><div class="teaser-text"><div class="teaser-text__header h4"><a href="/karriere/stellenangebot/${slug}/">
          ${title}
        </a></div><div class="teaser-text__tags"><div class="tag-list"><ul><li><span class="tag"><span class="icon-container"><svg class="icon icon--location"><use xlink:href="/assets/img/icon-sprite.svg#ico-location"></use></svg></span>
      ${city}
    </span></li></ul></div></div></div></li>`;

test('scrapes Communardo vacancies with per-card locations, skipping open applications', async (t) => {
  const requested: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    requested.push(String(input));
    return new Response(
      card('it-consultant-fuer-atlassian-loesungen-m-w-d', 'IT-Consultant für Atlassian Lösungen (m/w/d)', 'Dresden') +
      card('initiativbewerbung-deutschland-oesterreich-schweiz', 'Initiativbewerbung', 'Dresden') +
      card('senior-sales-m-w-d', 'Senior Sales &amp; Ops (m/w/d)', 'München'),
    );
  });
  const jobs = await scrapeCommunardo();
  assert.match(requested[0], /elementLimit%5D=all$/);
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].id, 'communardo-it-consultant-fuer-atlassian-loesungen-m-w-d');
  assert.equal(jobs[0].location, 'Dresden');
  assert.deepEqual(jobs[0].locationNormalised, ['europe']);
  assert.equal(jobs[1].title, 'Senior Sales & Ops (m/w/d)');
  assert.equal(jobs[1].url, 'https://www.communardo.de/karriere/stellenangebot/senior-sales-m-w-d/');
});

test('falls back to the plain careers page when the full-list URL 404s', async (t) => {
  const requested: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    requested.push(String(input));
    if (requested.length === 1) return new Response('nope', { status: 404 });
    return new Response(card('consultant-m-w-d', 'Consultant (m/w/d)', 'Dresden'));
  });
  const jobs = await scrapeCommunardo();
  assert.equal(requested[1], 'https://www.communardo.de/karriere/');
  assert.equal(jobs.length, 1);
});

test('fails loudly when the page has no vacancy links', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>redesigned</html>'));
  await assert.rejects(scrapeCommunardo(), /Communardo.*no vacancy links/);
});
