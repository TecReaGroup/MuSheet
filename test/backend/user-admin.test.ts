import { startTestServer, TEST_DATA_DIR, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createMember, importScore, loginRoot, samplePdf, type ApiSession } from '../support/api-session';

// Smallest byte run the server accepts as a JPEG: it only checks the signature.
const FAKE_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('avatar')]);

let server: TestServer;
let root: ApiSession;

before(async () => {
  server = await startTestServer();
  root = await loginRoot(server.baseUrl);
});
after(() => server.stop());

function avatarFileOf(url: string) {
  return join(TEST_DATA_DIR, url.replace('/file/', ''));
}

test('deleting a member removes their library but keeps what they shared with Team', async () => {
  const member = await createMember(server.baseUrl, root);
  const personalOnly = samplePdf();
  const shared = samplePdf();
  await importScore(member.session, { title: 'Private', pdf: personalOnly });
  const sharedScore = await importScore(member.session, { title: 'Shared', pdf: shared });
  await member.session.send('POST', '/api/score/copy', { to: 'team', scoreIds: [sharedScore.score.id] });
  await member.session.send('POST', '/api/setlist', { space: 'personal', name: 'Mine' });

  assert.equal((await root.send('DELETE', `/api/user/${member.id}`)).status, 204);

  const [{ scores }] = await server.sqlClient`select count(*)::int as scores from score where space_key = ${member.id}`;
  const [{ setlists }] = await server.sqlClient`select count(*)::int as setlists from setlist where space_key = ${member.id}`;
  assert.equal(scores, 0);
  assert.equal(setlists, 0);
  assert.equal(existsSync(join(TEST_DATA_DIR, 'pdf', `${personalOnly.sha256}.pdf`)), false, 'private PDF left on disk');
  assert.ok(existsSync(join(TEST_DATA_DIR, 'pdf', `${shared.sha256}.pdf`)), 'PDF still used by Team was removed');
  const team = (await root.send('GET', '/api/score?space=team')).body;
  assert.ok(team.some((score: { title: string }) => score.title === 'Shared'));
});

test('deleting an unknown member is a 404', async () => {
  assert.equal((await root.send('DELETE', `/api/user/${crypto.randomUUID()}`)).status, 404);
});

test('an avatar image shared by two accounts is kept until neither uses it', async () => {
  const first = await createMember(server.baseUrl, root);
  const second = await createMember(server.baseUrl, root);
  const uploaded = await first.session.send('PUT', '/api/account/avatar/image', FAKE_JPEG, 'image/jpeg');
  assert.equal(uploaded.status, 200);
  await second.session.send('PUT', '/api/account/avatar/image', FAKE_JPEG, 'image/jpeg');
  const file = avatarFileOf(uploaded.body.avatar.url);
  assert.ok(existsSync(file));

  await first.session.send('PUT', '/api/account/avatar/preset', { preset: 'piano' });
  assert.ok(existsSync(file), 'avatar removed while another account still shows it');
  await second.session.send('DELETE', '/api/account/avatar');
  assert.equal(existsSync(file), false, 'unused avatar left on disk');
});

test('an avatar that is not a JPEG is refused', async () => {
  const member = await createMember(server.baseUrl, root);
  const reply = await member.session.send('PUT', '/api/account/avatar/image', Buffer.from('GIF89a....'), 'image/jpeg');
  assert.equal(reply.status, 415);
  assert.deepEqual((await member.session.send('GET', '/api/auth/session')).body.avatar, { kind: 'letter' });
});

test('server stats count what is stored', async () => {
  const before = (await root.send('GET', '/api/library-stat')).body;
  const member = await createMember(server.baseUrl, root);
  await importScore(member.session);
  await importScore(member.session, { space: 'team' });
  const after = (await root.send('GET', '/api/library-stat')).body;
  assert.equal(after.user.member, before.user.member + 1);
  assert.equal(after.score.personal, before.score.personal + 1);
  assert.equal(after.score.team, before.score.team + 1);
  assert.equal(after.pdfFileCount, before.pdfFileCount + 2);
  assert.ok(after.pdfByteSize > before.pdfByteSize);
});
