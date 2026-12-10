import { startTestServer, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createMember, importScore, loginRoot, type ApiSession } from '../support/api-session';

let server: TestServer;
let member: ApiSession;

before(async () => {
  server = await startTestServer();
  member = (await createMember(server.baseUrl, await loginRoot(server.baseUrl))).session;
});
after(() => server.stop());

async function createSetlist(name = 'Sunday', space = 'personal') {
  const reply = await member.send('POST', '/api/setlist', { space, name, description: 'Morning service' });
  assert.equal(reply.status, 201);
  return reply.body.id as string;
}

async function scoreIdsOf(setlistId: string) {
  return (await member.send('GET', `/api/setlist/${setlistId}`)).body.scores.map((score: { id: string }) => score.id);
}

test('the item list is replaced as a whole and keeps its order', async () => {
  const setlistId = await createSetlist();
  const [a, b, c] = await Promise.all([importScore(member), importScore(member), importScore(member)]);
  const ids = [c!.score.id, a!.score.id, b!.score.id];
  assert.equal((await member.send('PUT', `/api/setlist/${setlistId}/item`, { scoreIds: ids })).status, 204);
  assert.deepEqual(await scoreIdsOf(setlistId), ids);
  assert.equal((await member.send('PUT', `/api/setlist/${setlistId}/item`, { scoreIds: [ids[0], ids[0]] })).status, 400);
  assert.deepEqual(await scoreIdsOf(setlistId), ids, 'a rejected replace must leave the list untouched');
});

test('appending twice and removing twice are both harmless', async () => {
  const setlistId = await createSetlist();
  const { score } = await importScore(member);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    assert.equal((await member.send('POST', `/api/setlist/${setlistId}/item`, { scoreId: score.id })).status, 204);
  }
  assert.deepEqual(await scoreIdsOf(setlistId), [score.id]);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    assert.equal((await member.send('DELETE', `/api/setlist/${setlistId}/item/${score.id}`)).status, 204);
  }
  assert.deepEqual(await scoreIdsOf(setlistId), []);
});

test('a partial edit keeps the description', async () => {
  const setlistId = await createSetlist();
  await member.send('PATCH', `/api/setlist/${setlistId}`, { name: 'Renamed' });
  const detail = (await member.send('GET', `/api/setlist/${setlistId}`)).body;
  assert.equal(detail.name, 'Renamed');
  assert.equal(detail.description, 'Morning service');
});

test('copying setlists to Team copies a shared score once and keeps each order', async () => {
  const [a, b, c] = await Promise.all([importScore(member), importScore(member), importScore(member)]);
  const first = await createSetlist('First');
  const second = await createSetlist('Second');
  await member.send('PUT', `/api/setlist/${first}/item`, { scoreIds: [a!.score.id, b!.score.id] });
  await member.send('PUT', `/api/setlist/${second}/item`, { scoreIds: [c!.score.id, a!.score.id] });

  const teamBefore = (await member.send('GET', '/api/score?space=team')).body.length;
  const copies = await member.send('POST', '/api/setlist/copy', { to: 'team', setlistIds: [first, second] });
  assert.equal(copies.status, 201);
  assert.equal((await member.send('GET', '/api/score?space=team')).body.length, teamBefore + 3);

  const titlesOf = async (id: string) => (await member.send('GET', `/api/setlist/${id}`)).body.scores.map((score: { title: string }) => score.title);
  const byName = Object.fromEntries(copies.body.map((copy: { name: string; id: string }) => [copy.name, copy.id]));
  assert.deepEqual(await titlesOf(byName.First), [a!.score.title, b!.score.title]);
  assert.deepEqual(await titlesOf(byName.Second), [c!.score.title, a!.score.title]);
});

test('copying the same score to Team twice merges into one team score without repeating its part', async () => {
  const { score } = await importScore(member, { title: 'Merge me' });
  await member.send('POST', '/api/score/copy', { to: 'team', scoreIds: [score.id] });
  await member.send('POST', '/api/score/copy', { to: 'team', scoreIds: [score.id] });
  const teamCopies = (await member.send('GET', `/api/score?space=team&query=${encodeURIComponent('Merge me')}`)).body;
  assert.equal(teamCopies.length, 1);
  assert.equal(teamCopies[0].parts.length, 1);
});

test('validation rejects blank names and oversize lists', async () => {
  assert.equal((await member.send('POST', '/api/setlist', { space: 'personal', name: '  ' })).status, 400);
  assert.equal((await member.send('POST', '/api/setlist', { space: 'elsewhere', name: 'x' })).status, 400);
  const setlistId = await createSetlist();
  const tooMany = Array.from({ length: 501 }, () => crypto.randomUUID());
  assert.equal((await member.send('PUT', `/api/setlist/${setlistId}/item`, { scoreIds: tooMany })).status, 400);
});
