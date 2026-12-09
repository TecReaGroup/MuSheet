import { startTestServer, TEST_ROOT, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { appConfig } from '../../backend/src/config/app-config';
import { issueSessionToken } from '../../backend/src/module/auth/session-token';
import { ApiSession, createMember, importScore, login, loginRoot, MEMBER_PASSWORD } from '../support/api-session';

let server: TestServer;
before(async () => { server = await startTestServer(); });
after(() => server.stop());

describe('session guard', () => {
  test('API calls without a session are rejected', async () => {
    const anonymous = new ApiSession(server.baseUrl);
    assert.equal((await anonymous.send('GET', '/api/score')).status, 401);
    assert.equal((await anonymous.send('GET', '/api/auth/session')).status, 401);
    assert.equal((await anonymous.send('GET', '/api/health')).status, 200);
  });

  test('a wrong password is rejected with the generic code', async () => {
    const anonymous = new ApiSession(server.baseUrl);
    const reply = await anonymous.send('POST', '/api/auth/login', { account: TEST_ROOT.account, password: 'nope' });
    assert.equal(reply.status, 401);
    assert.equal(reply.body.error, 'invalid_credentials');
    assert.equal(anonymous.cookie, null);
  });

  test('root logs in and reads its session', async () => {
    const root = await loginRoot(server.baseUrl);
    const reply = await root.send('GET', '/api/auth/session');
    assert.equal(reply.status, 200);
    assert.equal(reply.body.isRoot, true);
  });

  test('a tampered token is rejected', async () => {
    const root = await loginRoot(server.baseUrl);
    const [userId, epoch, expiresAt, signature] = decodeURIComponent(root.cookie!).split('.');
    const forged = new ApiSession(server.baseUrl, encodeURIComponent(`${userId}.${epoch}.${Number(expiresAt) + 1}.${signature}`));
    assert.equal((await forged.send('GET', '/api/auth/session')).status, 401);
  });

  test('a malformed cookie is a 401, not a server error', async () => {
    const broken = new ApiSession(server.baseUrl, '%E0%A4%A');
    assert.equal((await broken.send('GET', '/api/score')).status, 401);
  });

  // The guard matches the raw URL, while the router decodes it before matching routes.
  test('a percent-encoded API path does not slip past the guard', async () => {
    const anonymous = new ApiSession(server.baseUrl);
    for (const url of ['/%61pi/score', '/ap%69/score', '/api%2Fscore', '/%2Fapi/score']) {
      const reply = await anonymous.send('GET', url);
      assert.notEqual(reply.status, 200, `${url} answered 200 without a session`);
    }
  });

  test('stored files are not served without a session, however the path is spelled', async () => {
    const root = await loginRoot(server.baseUrl);
    const { pdf } = await importScore(root);
    assert.equal((await root.send('GET', `/file/pdf/${pdf.sha256}.pdf`)).status, 200);
    const anonymous = new ApiSession(server.baseUrl);
    for (const url of [`/file/pdf/${pdf.sha256}.pdf`, `/fil%65/pdf/${pdf.sha256}.pdf`, `/%66ile/pdf/${pdf.sha256}.pdf`]) {
      assert.notEqual((await anonymous.send('GET', url)).status, 200, `${url} served the PDF without a session`);
    }
  });

  test('logout clears the cookie', async () => {
    const root = await loginRoot(server.baseUrl);
    await root.send('POST', '/api/auth/logout');
    assert.equal(root.cookie, null);
    assert.equal((await root.send('GET', '/api/auth/session')).status, 401);
  });
});

describe('accounts', () => {
  test('changing a password signs out other devices but keeps this one', async () => {
    const root = await loginRoot(server.baseUrl);
    const { account, session: phone } = await createMember(server.baseUrl, root);
    const tablet = await login(server.baseUrl, account, MEMBER_PASSWORD);

    const change = await phone.send('PUT', '/api/account/password', { currentPassword: MEMBER_PASSWORD, newPassword: 'another-password' });
    assert.equal(change.status, 204);
    assert.equal((await phone.send('GET', '/api/auth/session')).status, 200);
    assert.equal((await tablet.send('GET', '/api/auth/session')).status, 401);
    await login(server.baseUrl, account, 'another-password');
  });

  test('a wrong current password does not change anything', async () => {
    const root = await loginRoot(server.baseUrl);
    const { account, session } = await createMember(server.baseUrl, root);
    const reply = await session.send('PUT', '/api/account/password', { currentPassword: 'wrong-one', newPassword: 'another-password' });
    assert.equal(reply.status, 400);
    assert.equal(reply.body.error, 'wrong_password');
    await login(server.baseUrl, account, MEMBER_PASSWORD);
  });

  test('root cannot rename itself or change its password here', async () => {
    const root = await loginRoot(server.baseUrl);
    assert.equal((await root.send('PUT', '/api/account/name', { account: 'someone' })).status, 403);
    assert.equal((await root.send('PUT', '/api/account/password', { currentPassword: TEST_ROOT.password, newPassword: 'whatever-123' })).status, 403);
  });

  test('members cannot manage accounts or read server stats', async () => {
    const root = await loginRoot(server.baseUrl);
    const { session } = await createMember(server.baseUrl, root);
    assert.equal((await session.send('GET', '/api/user')).status, 403);
    assert.equal((await session.send('POST', '/api/user', { account: 'intruder', password: 'password-1' })).status, 403);
    assert.equal((await session.send('GET', '/api/library-stat')).status, 403);
  });

  test('account names cannot collide, ignoring case, with each other or with root', async () => {
    const root = await loginRoot(server.baseUrl);
    await createMember(server.baseUrl, root, 'Alice');
    assert.equal((await root.send('POST', '/api/user', { account: 'alice', password: 'password-1' })).status, 409);
    assert.equal((await root.send('POST', '/api/user', { account: TEST_ROOT.account.toUpperCase(), password: 'password-1' })).status, 409);
    const { session } = await createMember(server.baseUrl, root);
    assert.equal((await session.send('PUT', '/api/account/name', { account: 'ALICE' })).status, 409);
    assert.equal((await session.send('PUT', '/api/account/name', { account: TEST_ROOT.account })).status, 409);
  });

  test('a deleted member is signed out at once', async () => {
    const root = await loginRoot(server.baseUrl);
    const { id, session } = await createMember(server.baseUrl, root);
    assert.equal((await root.send('DELETE', `/api/user/${id}`)).status, 204);
    assert.equal((await session.send('GET', '/api/auth/session')).status, 401);
  });

  test('a password reset by root signs the member out', async () => {
    const root = await loginRoot(server.baseUrl);
    const { id, account, session } = await createMember(server.baseUrl, root);
    assert.equal((await root.send('PUT', `/api/user/${id}/password`, { password: 'reset-password' })).status, 204);
    assert.equal((await session.send('GET', '/api/auth/session')).status, 401);
    await login(server.baseUrl, account, 'reset-password');
  });
});

describe('session lifetime', () => {
  /** A root session whose token was issued `ageMs` ago, as if the device had kept it that long. */
  async function rootSessionIssuedAgo(ageMs: number) {
    const root = await loginRoot(server.baseUrl);
    const [userId, epoch] = decodeURIComponent(root.cookie!).split('.');
    const token = issueSessionToken({ userId: userId!, epoch: Number(epoch) }, Date.now() - ageMs);
    return new ApiSession(server.baseUrl, encodeURIComponent(token));
  }

  function expiresAtOf(session: ApiSession) {
    return Number(decodeURIComponent(session.cookie!).split('.')[2]);
  }

  test('an expired session is rejected', async () => {
    const stale = await rootSessionIssuedAgo(appConfig.sessionTtlMs + 1000);
    assert.equal((await stale.send('GET', '/api/auth/session')).status, 401);
  });

  test('a session past half its lifetime is renewed on use', async () => {
    const aging = await rootSessionIssuedAgo(appConfig.sessionTtlMs * 0.6);
    const expiresBefore = expiresAtOf(aging);
    const reply = await aging.send('GET', '/api/auth/session');
    assert.equal(reply.status, 200);
    assert.ok(expiresAtOf(aging) > expiresBefore + appConfig.sessionTtlMs / 2, 'the renewed cookie should run a full lifetime from now');
  });

  test('a fresh session is not reissued on every request', async () => {
    const fresh = await rootSessionIssuedAgo(appConfig.sessionTtlMs * 0.1);
    const reply = await fresh.send('GET', '/api/auth/session');
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.headers.getSetCookie(), []);
  });
});
