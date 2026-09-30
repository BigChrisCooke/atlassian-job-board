import assert from 'node:assert/strict';
import test from 'node:test';
import { scrapeSoftgile } from './softgile.js';

const page = (count: number, items: string) => `<h1>Softgile</h1><div class="b-inner-page-header"><h1>${count} вакансії</h1></div><div id="vacancyListId"><ul>${items}</ul></div>`;
const vacancy = (id: string, title: string, location: string) => `<li class="l-vacancy"><div class="title"><a class="vt" href="https://jobs.dou.ua/companies/softgile/vacancies/${id}/">${title}</a><span class="cities">${location}</span></div><div class="sh-info">A role at Softgile.</div></li>`;

test('scrapes current Softgile DOU vacancies with source IDs and accurate locations', async (t) => {
  let requested = '';
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    requested = String(input);
    return new Response(page(2, vacancy('374558','Tender &amp; Documentation Coordinator','за кордоном') + vacancy('371998','Business Development Manager','Варшава (Польща), віддалено')));
  });
  const jobs = await scrapeSoftgile();
  assert.equal(requested, 'https://jobs.dou.ua/companies/softgile/vacancies/');
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].id, 'softgile-dou-374558');
  assert.equal(jobs[0].title, 'Tender & Documentation Coordinator');
  assert.deepEqual(jobs[0].locationNormalised, ['other']);
  assert.deepEqual(jobs[1].locationNormalised, ['remote','europe']);
  assert.equal(jobs[1].url, 'https://jobs.dou.ua/companies/softgile/vacancies/371998/');
});

test('does not silently accept a blocked Softgile page', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Checking your browser</html>'));
  await assert.rejects(scrapeSoftgile(), /Softgile.*(layout|vacanc)/i);
});

test('detects an incomplete Softgile list instead of dropping unseen jobs', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(page(2,vacancy('1','Consultant','Remote'))));
  await assert.rejects(scrapeSoftgile(), /Softgile.*(incomplete|expected)/i);
});

test('accepts an explicitly empty Softgile vacancy list', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(page(0,'')));
  assert.deepEqual(await scrapeSoftgile(), []);
});
