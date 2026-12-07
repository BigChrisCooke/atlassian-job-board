import assert from 'node:assert/strict';
import test from 'node:test';
import { scrapeTrundl } from './trundl.js';

const card = (dept: string, slug: string, title: string, location: string, type: string) =>
  `<div><div>${dept}</div><h1 class="elementor-heading-title"><a href="https://trundl.com/job-listing/${slug}/">${title}</a></h1></div>` +
  `<div>${location}</div><div>${type}</div><a href="https://trundl.com/job-listing/${slug}/">View role</a>`;

test('scrapes Trundl listings with per-role URLs, deduping repeated filter-tab cards', async (t) => {
  let requested = '';
  const one = card('Engineering', 'atlassian-solutions-engineer', 'Atlassian Solutions Engineer', 'Hyderabad (Hybrid)', 'Full-Time');
  const two = card('Operations', 'assistant-manager-finance', 'Assistant Manager &#8211; Finance', 'Hyederabad/Hybrid', 'Full-time');
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    requested = String(input);
    return new Response(`<p>2 open positions</p>${one}${two}${one}`);
  });
  const jobs = await scrapeTrundl();
  assert.equal(requested, 'https://trundl.com/job-listings/');
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].id, 'trundl-atlassian-solutions-engineer');
  assert.equal(jobs[0].url, 'https://trundl.com/job-listing/atlassian-solutions-engineer/');
  assert.equal(jobs[0].location, 'Hyderabad (Hybrid)');
  assert.equal(jobs[0].department, 'Engineering');
  assert.equal(jobs[0].type, 'Full-Time');
  assert.equal(jobs[1].title, 'Assistant Manager – Finance');
  assert.deepEqual(jobs[1].locationNormalised, ['india']);
});

test('accepts an explicitly empty Trundl board', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<p>0 open positions</p><p>No Current Openings</p>'));
  assert.deepEqual(await scrapeTrundl(), []);
});

test('fails loudly when Trundl listings disappear without an empty state', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>redesigned again</html>'));
  await assert.rejects(scrapeTrundl(), /Trundl.*no job-listing links/);
});

test('reports a moved Trundl page as an HTTP failure', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));
  await assert.rejects(scrapeTrundl(), /Trundl: HTTP 404/);
});
