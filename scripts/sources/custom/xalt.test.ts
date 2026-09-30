import assert from 'node:assert/strict';
import test from 'node:test';
import { scrapeXalt } from './xalt.js';

const roles = [
  ['project-manager-digitalization-projects', 'Project Manager, Digitalization Projects', '23881'],
  ['atlassian-ai-consultant', 'Atlassian AI Consultant', '34117'],
  ['lead-atlassian-consultant', 'Lead Atlassian Consultant', '18922'],
  ['senior-atlassian-consultant', 'Senior Atlassian Consultant', '27373'],
  ['jira-confluence-administrator', 'Jira/Confluence Administrator', '23602'],
  ['junior-atlassian-consultant', 'Junior Atlassian Consultant', '29316'],
  ['new-atlassian-role', 'New Atlassian Role', 'new-atlassian-role'],
];
const card = (slug: string, title: string) => `<a href="/en/job/${slug}/"><h3>${title}</h3><p>Deliver Atlassian projects.</p></a>`;
const detail = (department = 'Atlassian', location = 'Munich') => `<main><section><h1>Role (m/f/x)</h1><ul><li><span>${department}</span></li></ul></section></main>
<script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'JobPosting', title: 'Ohne Titel', jobLocation: [{address:{addressLocality:location}}, {address:{addressLocality:'Remote'}}], employmentType:['Full-time'] }] })}</script>`;

test('reads redesigned XALT cards while preserving all six legacy identities and department filtering', async (t) => {
  const landing = `<section id="jobs">${roles.map(([slug,title])=>card(slug,title)).join('')}${card('marketing','Account Manager')}${card('junior-atlassian-consultant','Junior Atlassian Consultant')}</section>`;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = String(input);
    if (!url.includes('/job/')) return new Response(landing);
    return new Response(detail(url.includes('/marketing/') ? 'Marketing & Sales' : 'Atlassian', url.includes('atlassian-ai-') ? 'United States' : 'Munich'));
  });
  const jobs = await scrapeXalt();
  assert.deepEqual(jobs.map(j=>j.id), roles.map(([, ,id])=>`xalt-${id}`));
  assert.equal(jobs[0].title, roles[0][1]);
  assert.equal(jobs[0].url, 'https://www.xalt.de/en/job/project-manager-digitalization-projects/');
  assert.deepEqual(jobs[0].locationNormalised, ['remote','europe']);
  assert.deepEqual(jobs[1].locationNormalised, ['remote','usa']);
  assert.equal(jobs[0].department, 'Atlassian');
});

test('reports XALT HTTP failures instead of silently returning zero', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status:429 }));
  await assert.rejects(scrapeXalt(), /HTTP 429/);
});

test('rejects unrecognized XALT markup', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>New careers layout</html>'));
  await assert.rejects(scrapeXalt(), /XALT.*(layout|positions|section)/i);
});

test('does not mistake an unsolicited application for an advertised XALT job', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    assert.ok(!String(input).includes('/job/'), 'unsolicited applications have no job detail to scrape');
    return new Response(`<section id="jobs">${card('unsolicited-application','Unsolicited Application')}</section>`);
  });
  assert.deepEqual(await scrapeXalt(), []);
});

for (const status of [404, 410]) {
  test(`skips a XALT role removed between listing and detail requests (HTTP ${status})`, async (t) => {
    t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) =>
      String(input).includes('/job/')
        ? new Response('', { status })
        : new Response(`<section id="jobs">${card('junior-atlassian-consultant','Junior Atlassian Consultant')}</section>`));
    assert.deepEqual(await scrapeXalt(), []);
  });
}

test('reports missing XALT location metadata rather than inventing a location', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) =>
    new Response(String(input).includes('/job/')
      ? '<main><section><h1>Junior Atlassian Consultant</h1><ul><li><span>Atlassian</span></li></ul></section></main>'
      : `<section id="jobs">${card('junior-atlassian-consultant','Junior Atlassian Consultant')}</section>`));
  await assert.rejects(scrapeXalt(), /location metadata missing/);
});
