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
