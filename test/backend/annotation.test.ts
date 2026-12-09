import { startTestServer, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MAX_POINTS_PER_PAGE, MAX_STROKES_PER_PAGE } from '../../contract/api';
import { importScore, loginRoot, samplePdf, type ApiSession } from '../support/api-session';
import { RawConnection } from '../support/raw-connection';

const MINUTE_MS = 60_000;
const PAGE_COUNT = 6;

let server: TestServer;
let root: ApiSession;
let partId: string;

before(async () => {
  server = await startTestServer();
  root = await loginRoot(server.baseUrl);
  ({ partId } = await importScore(root, { pdf: samplePdf(PAGE_COUNT) }));
});
after(() => server.stop());

function stroke(points: number[][] = [[0.1, 0.1, 0.5], [0.2, 0.3, 0.5]], color = '#111111') {
  return { tool: 'pen', color, width: 0.003, points };
}

function isoAgo(ms: number) {
  return new Date(Date.now() - ms).toISOString();
}

function savePage(page: number, strokes: unknown[], editedAt: string) {
  return root.send('PUT', `/api/part/${partId}/annotation/${page}`, { strokes, editedAt });
}

async function readPage(page: number) {
  return (await root.send('GET', `/api/part/${partId}/annotation`)).body.pages[String(page)];
}

test('a saved page reads back exactly', async () => {
  const strokes = [stroke(), stroke([[0.5, 0.5, 1]], '#dc2626')];
  assert.equal((await savePage(1, strokes, isoAgo(MINUTE_MS))).status, 204);
  assert.deepEqual((await readPage(1)).strokes, strokes);
});

test('an older offline edit arriving late does not overwrite a newer one', async () => {
  await savePage(2, [stroke(), stroke()], isoAgo(MINUTE_MS));
  await savePage(2, [stroke()], isoAgo(10 * MINUTE_MS));
  assert.equal((await readPage(2)).strokes.length, 2);
});

test('a cleared page stays cleared when a stale edit arrives', async () => {
  await savePage(3, [stroke()], isoAgo(5 * MINUTE_MS));
  await savePage(3, [], isoAgo(MINUTE_MS));
  await savePage(3, [stroke(), stroke(), stroke()], isoAgo(3 * MINUTE_MS));
  assert.deepEqual((await readPage(3)).strokes, []);
});

test('a client clock running ahead cannot make its edit unbeatable', async () => {
  const farFuture = new Date(Date.now() + 365 * 24 * 60 * MINUTE_MS).toISOString();
  await savePage(4, [stroke()], farFuture);
  await new Promise(resolve => setTimeout(resolve, 20));
  await savePage(4, [stroke(), stroke()], new Date().toISOString());
  assert.equal((await readPage(4)).strokes.length, 2);
});

test('pages outside the PDF and malformed strokes are rejected', async () => {
  assert.equal((await savePage(PAGE_COUNT + 1, [stroke()], isoAgo(0))).status, 400);
  assert.equal((await savePage(0, [stroke()], isoAgo(0))).status, 400);
  for (const bad of [
    { ...stroke(), color: 'red' },
    { ...stroke(), width: 0 },
    { ...stroke(), tool: 'eraser' },
    { ...stroke(), points: [] },
    { ...stroke(), points: [[0.1, 0.1]] },
  ]) {
    assert.equal((await savePage(1, [bad], isoAgo(0))).status, 400, JSON.stringify(bad));
  }
  assert.equal((await savePage(1, [stroke()], 'yesterday')).status, 400);
  assert.equal((await savePage(1, Array.from({ length: MAX_STROKES_PER_PAGE + 1 }, () => stroke()), isoAgo(0))).status, 400);
});

// Every reader repaints a stored stroke, and curve flattening scales with the distance between its points.
test('far-off coordinates and out-of-range pressure are clamped on save', async () => {
  const reply = await savePage(5, [stroke([[0, 0, 0.5], [1e12, -1e12, 50], [0.5, 0.5, -3]])], isoAgo(0));
  assert.equal(reply.status, 204);
  assert.deepEqual((await readPage(5)).strokes[0].points, [[0, 0, 0.5], [2, -1, 1], [0.5, 0.5, 0]]);
});

// The client refuses strokes past these limits, so any page within them must also fit the request body limit,
// or the outbox would retry a page the server can never take.
test('a page at the point limit, at full precision, is accepted', async () => {
  const pointsPerStroke = MAX_POINTS_PER_PAGE / MAX_STROKES_PER_PAGE;
  const strokes = Array.from({ length: MAX_STROKES_PER_PAGE }, () => stroke(
    Array.from({ length: pointsPerStroke }, () => [Math.random(), Math.random(), Math.random()]),
  ));
  const body = Buffer.from(JSON.stringify({ strokes, editedAt: isoAgo(0) }));
  const connection = new RawConnection(server.baseUrl, root.cookie!);
  try {
    const reply = await connection.send('PUT', `/api/part/${partId}/annotation/1`, 10_000, body, 'application/json');
    assert.equal(reply.status, 204, `${Math.round(body.length / 1024 / 1024)}MB page: ${reply.failure ?? `status ${reply.status}`}`);
  } finally {
    connection.close();
  }
});

test('a page past the point limit is refused', async () => {
  const tooDense = stroke(Array.from({ length: 5000 }, () => [0.5, 0.5, 0.5]));
  const strokes = Array.from({ length: MAX_POINTS_PER_PAGE / 5000 + 1 }, () => tooDense);
  assert.equal((await savePage(6, strokes, isoAgo(0))).status, 400);
});
