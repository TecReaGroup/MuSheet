import { startTestServer, TEST_DATA_DIR, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { importScore, loginRoot, samplePdf, uploadPdf, type ApiSession } from '../support/api-session';

const PARALLEL_WRITERS = 20;
const LIBRARY_SIZE = 150;
const LIST_REQUESTS = 400;
const LIST_CONCURRENCY = 40;
// Generous for a LAN server listing a whole library; the point is catching pathological slowdowns.
const LIST_P95_BUDGET_MS = 1000;

let server: TestServer;
let root: ApiSession;

before(async () => {
  server = await startTestServer();
  root = await loginRoot(server.baseUrl);
});
after(() => server.stop());

async function inBatches<T>(count: number, batchSize: number, run: (index: number) => Promise<T>) {
  const results: T[] = [];
  for (let start = 0; start < count; start += batchSize) {
    results.push(...await Promise.all(Array.from({ length: Math.min(batchSize, count - start) }, (_, offset) => run(start + offset))));
  }
  return results;
}

// Title plus composer identifies a score in its space (score-repository); a burst of imports must not break that.
test('simultaneous imports of the same piece end up as one score', async () => {
  const pdfs = Array.from({ length: PARALLEL_WRITERS }, () => samplePdf());
  await Promise.all(pdfs.map(pdf => uploadPdf(root, pdf)));
  const replies = await Promise.all(pdfs.map(pdf => root.send('POST', '/api/score/import', {
    space: 'personal', title: 'Burst Import', composer: 'Same', pdfSha256: pdf.sha256, partName: 'Keyboard',
  })));
  assert.ok(replies.every(reply => reply.status === 201), `statuses ${replies.map(reply => reply.status)}`);
  const scores = (await root.send('GET', `/api/score?query=${encodeURIComponent('Burst Import')}`)).body;
  assert.equal(scores.length, 1, `${scores.length} scores with the same title and composer`);
});

test('simultaneous saves of one page keep the newest edit', async () => {
  const { partId } = await importScore(root);
  const base = Date.now() - 60_000;
  const edits = Array.from({ length: PARALLEL_WRITERS * 2 }, (_, index) => ({
    strokes: Array.from({ length: index + 1 }, () => ({ tool: 'pen', color: '#000000', width: 0.003, points: [[0.5, 0.5, 0.5]] })),
    editedAt: new Date(base + index * 100).toISOString(),
  })).sort(() => Math.random() - 0.5);
  const replies = await Promise.all(edits.map(edit => root.send('PUT', `/api/part/${partId}/annotation/1`, edit)));
  assert.ok(replies.every(reply => reply.status === 204));
  const page = (await root.send('GET', `/api/part/${partId}/annotation`)).body.pages['1'];
  assert.equal(page.strokes.length, PARALLEL_WRITERS * 2);
});

test('simultaneous uploads of the same new PDF store one intact file', async () => {
  const pdf = samplePdf(5);
  const replies = await Promise.all(Array.from({ length: 10 }, () =>
    root.send('PUT', `/api/pdf/${pdf.sha256}?pageCount=5`, pdf.bytes, 'application/pdf')));
  assert.ok(replies.every(reply => reply.status === 201), `statuses ${replies.map(reply => reply.status)}`);
  const stored = await readFile(join(TEST_DATA_DIR, 'pdf', `${pdf.sha256}.pdf`));
  assert.equal(createHash('sha256').update(stored).digest('hex'), pdf.sha256);
  const [{ count }] = await server.sqlClient`select count(*)::int as count from pdf_file where sha256 = ${pdf.sha256}`;
  assert.equal(count, 1);
});

test('appending many scores to a setlist at once gives each its own position', async () => {
  const setlist = (await root.send('POST', '/api/setlist', { space: 'personal', name: 'Burst' })).body;
  const scores = await Promise.all(Array.from({ length: PARALLEL_WRITERS }, () => importScore(root)));
  const replies = await Promise.all(scores.map(({ score }) => root.send('POST', `/api/setlist/${setlist.id}/item`, { scoreId: score.id })));
  assert.ok(replies.every(reply => reply.status === 204));
  const positions = await server.sqlClient<{ position: number }[]>`select position from setlist_item where setlist_id = ${setlist.id}`;
  assert.equal(positions.length, PARALLEL_WRITERS);
  // Equal positions have no defined order: the setlist could play in a different order on every load.
  assert.equal(new Set(positions.map(row => row.position)).size, PARALLEL_WRITERS, 'duplicate setlist positions');
});

test('racing a delete against edits of the same score never errors on the server', async () => {
  for (let round = 0; round < 5; round += 1) {
    const { score, partId } = await importScore(root, { title: `Race ${randomUUID()}` });
    const pdf = samplePdf();
    await uploadPdf(root, pdf);
    const replies = await Promise.all([
      root.send('DELETE', `/api/score/${score.id}`),
      root.send('POST', `/api/score/${score.id}/part`, { pdfSha256: pdf.sha256, partName: 'Bass' }),
      root.send('PATCH', `/api/score/${score.id}`, { bpm: 100 }),
      root.send('PUT', `/api/part/${partId}/annotation/1`, { strokes: [], editedAt: new Date().toISOString() }),
      root.send('POST', '/api/score/import', { space: 'personal', title: score.title, pdfSha256: pdf.sha256, partName: 'Drums' }),
    ]);
    for (const reply of replies) assert.ok(reply.status < 500, `round ${round}: ${reply.status} ${JSON.stringify(reply.body)}`);
  }
});

test(`listing a ${LIBRARY_SIZE}-score library under load stays fast and error-free`, async () => {
  await inBatches(LIBRARY_SIZE, 15, () => importScore(root));
  const durations = await inBatches(LIST_REQUESTS, LIST_CONCURRENCY, async () => {
    const started = performance.now();
    const reply = await root.send('GET', '/api/score?sort=title&order=asc');
    assert.equal(reply.status, 200);
    return performance.now() - started;
  });
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.floor(durations.length * 0.95)]!;
  assert.ok(p95 < LIST_P95_BUDGET_MS, `p95 ${Math.round(p95)}ms`);
});
