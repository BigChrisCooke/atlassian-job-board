import assert from 'node:assert/strict';
import test from 'node:test';
import { scrapeTeamtailor } from './teamtailor.js';

const source = { name: 'TECHNIA', baseUrl: 'https://careers.technia.com', titleFilter: /atlassian/i };
const feed = '<rss><channel><item><title>Atlassian Consultant</title><link>https://careers.technia.com/jobs/123</link></item></channel></rss>';

for (const failure of [400, 429, 503, 'network'] as const) {
  test(`recovers from one transient Teamtailor ${failure} failure`, async (t) => {
    let calls = 0;
    t.mock.method(globalThis, 'fetch', async () => {
      if (++calls === 1) {
        if (failure === 'network') throw new TypeError('fetch failed');
        return new Response('', { status: failure });
      }
      return new Response(feed);
    });
    const jobs = await scrapeTeamtailor(source);
    assert.equal(calls, 2);
    assert.equal(jobs[0].title, 'Atlassian Consultant');
  });
}

test('limits Teamtailor retries and reports a persistent error', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('', { status: 503 }); });
  await assert.rejects(scrapeTeamtailor(source), /HTTP 503/);
  assert.equal(calls, 2);
});

test('does not retry a missing Teamtailor feed', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('', { status: 404 }); });
  await assert.rejects(scrapeTeamtailor(source), /HTTP 404/);
  assert.equal(calls, 1);
});

test('rejects an HTML challenge instead of treating it as an empty feed', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Verification required</html>'));
  await assert.rejects(scrapeTeamtailor(source), /RSS/i);
});

test('pages through Teamtailor feeds larger than the 100-item RSS limit', async (t) => {
  const item = (n: number, title: string) =>
    `<item><title>${title}</title><link>https://careers.technia.com/jobs/${n}-role</link></item>`;
  const requested: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = String(input);
    requested.push(url);
    const offset = Number(new URL(url).searchParams.get('offset') ?? 0);
    const count = offset === 0 ? 100 : offset === 100 ? 3 : 0;
    const items = Array.from({ length: count }, (_, i) => {
      const n = offset + i;
      return item(n, n === 101 ? 'Atlassian Technical Consultant' : `Other role ${n}`);
    }).join('');
    return new Response(`<rss><channel>${items}</channel></rss>`);
  });
  const jobs = await scrapeTeamtailor(source);
  assert.deepEqual(requested, [
    'https://careers.technia.com/jobs.rss',
    'https://careers.technia.com/jobs.rss?offset=100',
  ]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, 'Atlassian Technical Consultant');
});

test('stops paging if a Teamtailor feed ignores offset and repeats page one', async (t) => {
  const full = `<rss><channel>${Array.from({ length: 100 }, (_, i) => `<item><title>Role ${i}</title><link>https://x/jobs/${i}</link></item>`).join('')}</channel></rss>`;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response(full); });
  await scrapeTeamtailor({ ...source, titleFilter: undefined });
  assert.equal(calls, 2);
});
