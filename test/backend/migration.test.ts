import { startTestServer, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { importScore, loginRoot, samplePdf } from '../support/api-session';

// The test server migrates an empty database, so a data migration never meets a row there; this file replays it on seeded rows.
const CLAMP_STROKE_POINT_SQL = fileURLToPath(new URL('../../backend/src/db/migration/0008_clamp_stroke_point.sql', import.meta.url));

let server: TestServer;
let partId: string;

before(async () => {
  server = await startTestServer();
  const root = await loginRoot(server.baseUrl);
  ({ partId } = await importScore(root, { pdf: samplePdf(4) }));
});
after(() => server.stop());

function stroke(points: number[][], color = '#111111') {
  return { tool: 'pen', color, width: 0.003, points };
}

async function seedPage(pageNumber: number, strokes: unknown[]) {
  await server.sqlClient`
    insert into annotation_page (part_id, page_number, strokes, updated_at)
    values (${partId}, ${pageNumber}, ${JSON.stringify(strokes)}::jsonb, '2020-01-01T00:00:00Z')`;
}

async function readStoredPage(pageNumber: number) {
  const [row] = await server.sqlClient<{ strokes: unknown; updated_at: Date }[]>`
    select strokes, updated_at from annotation_page where part_id = ${partId} and page_number = ${pageNumber}`;
  return row!;
}

async function replayClampMigration() {
  await server.sqlClient.unsafe(await readFile(CLAMP_STROKE_POINT_SQL, 'utf8')).simple();
}

test('far-off points saved before clamping are pulled into range, keeping stroke and point order', async () => {
  await seedPage(1, [
    stroke([[0.1, 0.2, 0.5], [1e12, -1e12, 50], [0.3, 0.4, -3]], '#dc2626'),
    stroke([[0.5, 0.5, 0.5]], '#2563eb'),
    stroke([[-7, 9, 2]], '#059669'),
  ]);
  const inRange = [stroke([[-1, 2, 0], [2, -1, 1]])];
  await seedPage(2, inRange);
  const untouchedAt = (await readStoredPage(2)).updated_at;

  await replayClampMigration();

  assert.deepEqual((await readStoredPage(1)).strokes, [
    stroke([[0.1, 0.2, 0.5], [2, -1, 1], [0.3, 0.4, 0]], '#dc2626'),
    stroke([[0.5, 0.5, 0.5]], '#2563eb'),
    stroke([[-1, 2, 1]], '#059669'),
  ]);
  const page2 = await readStoredPage(2);
  assert.deepEqual(page2.strokes, inRange);
  assert.deepEqual(page2.updated_at, untouchedAt);
});

test('running the clamp again changes nothing', async () => {
  await seedPage(3, [stroke([[3, 3, 3]])]);
  await replayClampMigration();
  const once = await readStoredPage(3);
  await replayClampMigration();
  assert.deepEqual(await readStoredPage(3), once);
});
