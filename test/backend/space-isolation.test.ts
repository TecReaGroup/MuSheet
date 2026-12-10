import { startTestServer, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createMember, importScore, loginRoot, type ApiSession } from '../support/api-session';

const EDITED_AT = new Date().toISOString();
const STROKE = { tool: 'pen', color: '#111111', width: 0.003, points: [[0.1, 0.1, 0.5], [0.2, 0.2, 0.5]] };

let server: TestServer;
let alice: ApiSession;
let bob: ApiSession;

before(async () => {
  server = await startTestServer();
  const root = await loginRoot(server.baseUrl);
  alice = (await createMember(server.baseUrl, root)).session;
  bob = (await createMember(server.baseUrl, root)).session;
});
after(() => server.stop());

test('a personal score is invisible and untouchable for other members', async () => {
  const { score, partId } = await importScore(alice, { title: 'Private piece' });

  const bobList = await bob.send('GET', '/api/score?space=personal');
  assert.ok(!bobList.body.some((item: { id: string }) => item.id === score.id));
  const forbidden = [
    await bob.send('GET', `/api/score/${score.id}`),
    await bob.send('PATCH', `/api/score/${score.id}`, { title: 'Hijacked' }),
    await bob.send('POST', `/api/score/${score.id}/open`),
    await bob.send('POST', `/api/score/${score.id}/part`, { pdfSha256: score.parts[0]!.sha256, partName: 'Bass' }),
    await bob.send('PUT', `/api/score/${score.id}/part-order`, { partIds: [partId] }),
    await bob.send('GET', `/api/part/${partId}`),
    await bob.send('GET', `/api/part/${partId}/annotation`),
    await bob.send('PUT', `/api/part/${partId}/annotation/1`, { strokes: [STROKE], editedAt: EDITED_AT }),
    await bob.send('DELETE', `/api/part/${partId}`),
    await bob.send('DELETE', `/api/score/${score.id}`),
    await bob.send('POST', '/api/score/copy', { to: 'team', scoreIds: [score.id] }),
  ];
  for (const reply of forbidden) assert.equal(reply.status, 404);

  const stillThere = await alice.send('GET', `/api/score/${score.id}`);
  assert.equal(stillThere.body.title, 'Private piece');
  assert.equal(stillThere.body.parts.length, 1);
  assert.deepEqual((await alice.send('GET', `/api/part/${partId}/annotation`)).body.pages, {});
});

test('team scores and their annotations are shared by every member', async () => {
  const { score, partId } = await importScore(alice, { space: 'team', title: 'Team piece' });
  const bobView = await bob.send('GET', `/api/score/${score.id}`);
  assert.equal(bobView.status, 200);
  assert.equal(bobView.body.space, 'team');

  assert.equal((await bob.send('PUT', `/api/part/${partId}/annotation/1`, { strokes: [STROKE], editedAt: EDITED_AT })).status, 204);
  const aliceBook = await alice.send('GET', `/api/part/${partId}/annotation`);
  assert.equal(aliceBook.body.pages['1'].strokes.length, 1);
});

test('a team setlist never takes a personal score', async () => {
  const { score } = await importScore(alice, { title: 'Personal only' });
  const setlist = await alice.send('POST', '/api/setlist', { space: 'team', name: 'Gig' });
  assert.equal(setlist.status, 201);
  assert.equal((await alice.send('POST', `/api/setlist/${setlist.body.id}/item`, { scoreId: score.id })).status, 404);
  assert.equal((await alice.send('PUT', `/api/setlist/${setlist.body.id}/item`, { scoreIds: [score.id] })).status, 404);
  assert.equal((await bob.send('GET', `/api/setlist/${setlist.body.id}`)).body.scoreCount, 0);
});

test('a personal setlist is invisible to other members', async () => {
  const setlist = await alice.send('POST', '/api/setlist', { space: 'personal', name: 'Mine' });
  for (const reply of [
    await bob.send('GET', `/api/setlist/${setlist.body.id}`),
    await bob.send('PATCH', `/api/setlist/${setlist.body.id}`, { name: 'Ours' }),
    await bob.send('PUT', `/api/setlist/${setlist.body.id}/item`, { scoreIds: [] }),
    await bob.send('DELETE', `/api/setlist/${setlist.body.id}`),
    await bob.send('POST', '/api/setlist/copy', { to: 'team', setlistIds: [setlist.body.id] }),
  ]) assert.equal(reply.status, 404);
  assert.equal((await alice.send('GET', `/api/setlist/${setlist.body.id}`)).body.name, 'Mine');
});

test('the personal list of one member never shows another member\'s scores', async () => {
  await importScore(alice, { title: 'Alice list item' });
  await importScore(bob, { title: 'Bob list item' });
  const titles = (await bob.send('GET', '/api/score?space=personal')).body.map((item: { title: string }) => item.title);
  assert.ok(titles.includes('Bob list item'));
  assert.ok(!titles.includes('Alice list item'));
});
