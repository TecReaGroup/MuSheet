import '../support/browser-global';
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { Stroke } from '../../contract/api';
import { FakeIndexedDb } from '../support/fake-indexed-db';
import { seededRandom, testSeeds } from '../support/seeded-random';

const fakeIndexedDb = new FakeIndexedDb().install();
const { pendingPagesOf, recordPageEdit, syncAnnotations } = await import('../../src/feature/annotation/annotation-outbox');
const { queryClient, SESSION_QUERY_KEY } = await import('../../src/shared/api/query-client');
// After the imports (enabled earlier, module loading hangs). The outbox's sync and 30s retry timers stay frozen
// unless a test moves them, so nothing keeps the process alive; IndexedDB runs on setImmediate.
mock.timers.enable({ apis: ['setTimeout'] });

const PART_ID = '11111111-1111-4111-8111-111111111111';
const PAGE_PATH = /^\/api\/part\/([^/]+)\/annotation\/(\d+)$/;

type ServerMode = 'online' | 'offline' | 'error' | 'expired' | 'gone';

/** The annotation endpoint as the server implements it: per page, the newest edit wins. */
class FakeAnnotationServer {
  mode: ServerMode = 'online';
  readonly pages = new Map<string, { strokes: Stroke[]; editedAt: string }>();
  readonly requests: string[] = [];
  /** Pages whose upload always dies on the wire, as an oversize body does (connection reset). */
  readonly resettingPages = new Set<number>();
  private held: Array<() => void> | null = null;

  hold() { this.held = []; }

  release() {
    const held = this.held ?? [];
    this.held = null;
    for (const resume of held) resume();
  }

  readonly fetch = async (url: string, init: RequestInit = {}) => {
    if (url === '/api/client-log') return new Response(null, { status: 204 });
    const [, partId, page] = PAGE_PATH.exec(url) ?? [];
    assert.ok(partId && init.method === 'PUT', `unexpected request ${init.method} ${url}`);
    this.requests.push(`${partId}:${page}`);
    if (this.held) await new Promise<void>(resume => this.held!.push(resume));
    if (this.mode === 'offline' || this.resettingPages.has(Number(page))) throw new TypeError('Failed to fetch');
    const status = { online: 204, error: 500, expired: 401, gone: 404 }[this.mode];
    if (status !== 204) return Response.json({ error: 'failed', message: 'failed' }, { status });
    const edit = JSON.parse(String(init.body)) as { strokes: Stroke[]; editedAt: string };
    const key = `${partId}:${page}`;
    const stored = this.pages.get(key);
    if (!stored || Date.parse(stored.editedAt) < Date.parse(edit.editedAt)) this.pages.set(key, edit);
    return new Response(null, { status: 204 });
  };

  strokeCountOf(page: number, partId = PART_ID) {
    return this.pages.get(`${partId}:${page}`)?.strokes.length;
  }
}

let server: FakeAnnotationServer;
let clock = Date.parse('2026-01-01T00:00:00Z');

function signIn(userId: string) {
  queryClient.setQueryData(SESSION_QUERY_KEY, { id: userId, account: userId, isRoot: false, avatar: { kind: 'letter' } });
}

function strokes(count: number): Stroke[] {
  return Array.from({ length: count }, () => ({ tool: 'pen', color: '#000000', width: 0.003, points: [[0.1, 0.1, 0.5]] }));
}

function edit(page: number, strokeCount: number, partId = PART_ID) {
  clock += 1000;
  return recordPageEdit({ partId, page, strokes: strokes(strokeCount), editedAt: new Date(clock).toISOString() });
}

async function drainSync() {
  await syncAnnotations();
  // A sync that ran while another was queued triggers one follow-up run.
  await syncAnnotations();
}

const MAX_WAIT_TURNS = 5000;

async function untilRequested(count: number) {
  for (let turn = 0; server.requests.length < count; turn += 1) {
    assert.ok(turn < MAX_WAIT_TURNS, `expected ${count} request(s), saw ${server.requests.length}`);
    await new Promise(resolve => setImmediate(resolve));
  }
}

beforeEach(async () => {
  server = new FakeAnnotationServer();
  globalThis.fetch = server.fetch as typeof fetch;
  fakeIndexedDb.rejectsWrites = false;
  signIn('user-1');
  // Leaves no queue behind from the previous test.
  await drainSync();
  server.requests.length = 0;
  server.pages.clear();
});

test('when local storage refuses the write, the edit still goes straight to the server', async () => {
  fakeIndexedDb.rejectsWrites = true;
  await edit(1, 2);
  await untilRequested(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(server.strokeCountOf(1), 2);
});

test('edits made offline are kept and delivered once the server is reachable', async () => {
  server.mode = 'offline';
  await edit(1, 1);
  await edit(2, 3);
  await drainSync();
  assert.equal((await pendingPagesOf(PART_ID)).length, 2);

  server.mode = 'online';
  await drainSync();
  assert.equal(server.strokeCountOf(1), 1);
  assert.equal(server.strokeCountOf(2), 3);
  assert.deepEqual(await pendingPagesOf(PART_ID), []);
});

test('rapid edits of one page collapse into one request carrying the newest state', async () => {
  for (let count = 1; count <= 300; count += 1) await edit(3, count);
  await drainSync();
  assert.equal(server.requests.filter(request => request.endsWith(':3')).length, 1);
  assert.equal(server.strokeCountOf(3), 300);
});

test('an edit made while the previous one is in flight is not lost', async () => {
  await edit(4, 1);
  server.hold();
  const sync = syncAnnotations();
  await untilRequested(1);
  await edit(4, 2);
  server.release();
  await sync;
  assert.equal((await pendingPagesOf(PART_ID))[0]?.strokes.length, 2, 'the newer edit must stay queued');
  await drainSync();
  assert.equal(server.strokeCountOf(4), 2);
});

for (const mode of ['error', 'expired'] as const) {
  test(`${mode === 'error' ? 'a server error' : 'an expired session'} keeps the edit queued`, async () => {
    server.mode = mode;
    await edit(5, 1);
    await drainSync();
    assert.equal((await pendingPagesOf(PART_ID)).length, 1);
    server.mode = 'online';
    await drainSync();
    assert.equal(server.strokeCountOf(5), 1);
  });
}

test('an edit the server will never take (part deleted) leaves the queue', async () => {
  server.mode = 'gone';
  await edit(6, 1);
  await drainSync();
  assert.deepEqual(await pendingPagesOf(PART_ID), []);
});

test('edits stay with the account that made them', async () => {
  await edit(7, 1);
  signIn('user-2');
  await drainSync();
  assert.equal(server.requests.length, 0, 'another account sent user-1\'s edit');
  assert.deepEqual(await pendingPagesOf(PART_ID), []);
  signIn('user-1');
  await drainSync();
  assert.equal(server.strokeCountOf(7), 1);
});

// A page whose upload always fails on the wire (an oversize page is reset by the server) is retried forever.
test('one page that never uploads does not hold back the other pages', async () => {
  const otherPart = '22222222-2222-4222-8222-222222222222';
  server.resettingPages.add(8);
  await edit(8, 1);
  await edit(9, 1, otherPart);
  await drainSync();
  assert.equal(server.strokeCountOf(9, otherPart), 1, 'page of another part never reached the server');
});

test('under random outages every page ends with its newest edit once the network is back', async () => {
  for (const seed of testSeeds(20)) {
    const random = seededRandom(seed);
    server.pages.clear();
    const newest = new Map<number, number>();
    for (let step = 0; step < 80; step += 1) {
      server.mode = random.pick(['online', 'online', 'offline', 'error', 'expired'] as const);
      const page = random.integer(10, 15);
      const count = random.integer(0, 30);
      await edit(page, count);
      newest.set(page, count);
      if (random.next() < 0.3) await syncAnnotations();
    }
    server.mode = 'online';
    await drainSync();
    for (const [page, count] of newest) assert.equal(server.strokeCountOf(page), count, `seed ${seed}: page ${page}`);
    assert.deepEqual(await pendingPagesOf(PART_ID), [], `seed ${seed}: queue not drained`);
  }
});
