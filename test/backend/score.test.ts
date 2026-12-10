import { startTestServer, TEST_DATA_DIR, type TestServer } from '../support/test-server';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import { importScore, loginRoot, samplePdf, uploadPdf, type ApiSession } from '../support/api-session';
import { RawConnection } from '../support/raw-connection';

const PROJECT_TEMP_DIR = fileURLToPath(new URL('../../temp/', import.meta.url));

const FOLLOW_UP_TIMEOUT_MS = 2000;

let server: TestServer;
let root: ApiSession;
let uploadsBeforeRun: string[];

before(async () => {
  uploadsBeforeRun = await leftoverUploads();
  server = await startTestServer();
  root = await loginRoot(server.baseUrl);
});
after(() => server.stop());

function storedPdfPath(sha256: string) {
  return join(TEST_DATA_DIR, 'pdf', `${sha256}.pdf`);
}

function storedThumbnailPath(sha256: string) {
  return join(TEST_DATA_DIR, 'thumbnail', `${sha256}.jpg`);
}

/** Only the signature is checked server-side, so a JPEG header padded to `size` stands in for an image. */
function jpegBytes(size: number) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 4)]);
}

async function leftoverUploads() {
  return (await readdir(PROJECT_TEMP_DIR)).filter(name => name.startsWith('upload-'));
}

describe('PDF upload', () => {
  test('bytes that do not match the claimed hash are rejected', async () => {
    const pdf = samplePdf();
    const wrongHash = createHash('sha256').update('something else').digest('hex');
    const reply = await root.send('PUT', `/api/pdf/${wrongHash}?pageCount=2`, pdf.bytes, 'application/pdf');
    assert.equal(reply.status, 400);
    assert.equal(reply.body.error, 'hash_mismatch');
    assert.equal(existsSync(storedPdfPath(wrongHash)), false);
  });

  test('a file without a PDF header is rejected', async () => {
    const bytes = Buffer.from('just some text, not a pdf');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const reply = await root.send('PUT', `/api/pdf/${sha256}?pageCount=1`, bytes, 'application/pdf');
    assert.equal(reply.status, 415);
  });

  // Own connection: a stuck one would stall every later test that fetch happened to route onto it.
  test('an oversize upload is rejected and the connection keeps working', async () => {
    const bytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3 * 1024 * 1024, 32)]);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const connection = new RawConnection(server.baseUrl, root.cookie!);
    try {
      const rejected = await connection.send('PUT', `/api/pdf/${sha256}?pageCount=1`, FOLLOW_UP_TIMEOUT_MS, bytes, 'application/pdf');
      assert.equal(rejected.status, 413);
      const followUp = await connection.send('GET', '/api/score', FOLLOW_UP_TIMEOUT_MS);
      assert.equal(followUp.status, 200, `request after the 413 on the same connection: ${followUp.failure}`);
    } finally {
      connection.close();
    }
  });

  test('a JPEG thumbnail is stored and flagged on its PDF', async () => {
    const pdf = samplePdf();
    await uploadPdf(root, pdf);
    const reply = await root.send('PUT', `/api/pdf/${pdf.sha256}/thumbnail`, jpegBytes(1024), 'image/jpeg');
    assert.equal(reply.status, 204);
    assert.equal(existsSync(storedThumbnailPath(pdf.sha256)), true);
    assert.equal((await root.send('GET', `/api/pdf/${pdf.sha256}`)).body.hasThumbnail, true);
  });

  test('a thumbnail that is not a JPEG is refused', async () => {
    const pdf = samplePdf();
    await uploadPdf(root, pdf);
    const reply = await root.send('PUT', `/api/pdf/${pdf.sha256}/thumbnail`, Buffer.from('\x89PNG\r\n\x1a\n'), 'image/png');
    assert.equal(reply.status, 415);
    assert.equal(existsSync(storedThumbnailPath(pdf.sha256)), false);
    assert.equal((await root.send('GET', `/api/pdf/${pdf.sha256}`)).body.hasThumbnail, false);
  });

  test('a thumbnail for a PDF that was never uploaded is a 404', async () => {
    const sha256 = 'b'.repeat(64);
    const reply = await root.send('PUT', `/api/pdf/${sha256}/thumbnail`, jpegBytes(1024), 'image/jpeg');
    assert.equal(reply.status, 404);
    assert.equal(existsSync(storedThumbnailPath(sha256)), false);
  });

  test('an oversize thumbnail is rejected and the connection keeps working', async () => {
    const pdf = samplePdf();
    await uploadPdf(root, pdf);
    const connection = new RawConnection(server.baseUrl, root.cookie!);
    try {
      const rejected = await connection.send('PUT', `/api/pdf/${pdf.sha256}/thumbnail`, FOLLOW_UP_TIMEOUT_MS, jpegBytes(3 * 1024 * 1024), 'image/jpeg');
      assert.equal(rejected.status, 413);
      const followUp = await connection.send('GET', '/api/score', FOLLOW_UP_TIMEOUT_MS);
      assert.equal(followUp.status, 200, `request after the 413 on the same connection: ${followUp.failure}`);
    } finally {
      connection.close();
    }
    assert.equal(existsSync(storedThumbnailPath(pdf.sha256)), false);
  });

  test('rejected uploads leave no temp files behind', async () => {
    // Other test files upload into the same ./temp in parallel; theirs finish within milliseconds, a leak stays.
    const created = (await leftoverUploads()).filter(name => !uploadsBeforeRun.includes(name));
    await new Promise(resolve => setTimeout(resolve, 500));
    const stillThere = await leftoverUploads();
    assert.deepEqual(created.filter(name => stillThere.includes(name)), []);
  });

  test('uploading the same file twice stores it once', async () => {
    const pdf = samplePdf();
    await uploadPdf(root, pdf);
    const second = await root.send('PUT', `/api/pdf/${pdf.sha256}?pageCount=2`, pdf.bytes, 'application/pdf');
    assert.equal(second.status, 201);
    assert.equal((await root.send('GET', `/api/pdf/${pdf.sha256}`)).body.pageCount, 2);
  });

  test('importing a PDF that was never uploaded fails cleanly', async () => {
    const reply = await root.send('POST', '/api/score/import', { space: 'personal', title: 'Ghost', pdfSha256: 'a'.repeat(64), partName: 'Bass' });
    assert.equal(reply.status, 400);
    assert.equal(reply.body.error, 'pdf_missing');
  });
});

describe('score lifecycle', () => {
  test('a second PDF with the same title and composer, in any case, joins the score as a part', async () => {
    const first = await importScore(root, { title: 'Autumn Leaves', composer: 'Kosma' });
    const second = await importScore(root, { title: 'autumn leaves', composer: 'KOSMA', partName: 'Bass' });
    assert.equal(second.joinedExistingScore, true);
    assert.equal(second.score.id, first.score.id);
    assert.deepEqual(second.score.parts.map(part => part.name), ['Keyboard', 'Bass']);
  });

  test('renaming onto another score\'s identity merges into that score', async () => {
    const { score: twin } = await importScore(root, { title: 'Blue Bossa', composer: 'Dorham' });
    const { score } = await importScore(root, { title: 'Solar', composer: 'Davis', partName: 'Bass' });
    const reply = await root.send('PATCH', `/api/score/${score.id}`, { title: 'BLUE BOSSA', composer: 'dorham' });
    assert.equal(reply.status, 200);
    assert.equal(reply.body.id, twin.id);
    assert.deepEqual(reply.body.parts.map((part: { name: string }) => part.name), ['Keyboard', 'Bass']);
    assert.equal((await root.send('GET', `/api/score/${score.id}`)).status, 404);
  });

  test('a partial edit keeps the fields it does not mention', async () => {
    const { score } = await importScore(root, { title: 'Partial', composer: 'Someone' });
    await root.send('PATCH', `/api/score/${score.id}`, { bpm: 90 });
    const after = (await root.send('GET', `/api/score/${score.id}`)).body;
    assert.equal(after.title, 'Partial');
    assert.equal(after.composer, 'Someone');
    assert.equal(after.bpm, 90);
  });

  test('input outside the contract is rejected', async () => {
    const { score } = await importScore(root);
    for (const patch of [{ title: '   ' }, { title: 'x'.repeat(121) }, { bpm: 19 }, { bpm: 301 }, { bpm: 120.5 }]) {
      assert.equal((await root.send('PATCH', `/api/score/${score.id}`, patch)).status, 400, JSON.stringify(patch));
    }
    assert.equal((await root.send('GET', '/api/score/not-a-uuid')).status, 400);
  });

  test('parts are reordered only by a full permutation', async () => {
    const { score } = await importScore(root, { title: 'Reorder me' });
    const pdf = samplePdf();
    await uploadPdf(root, pdf);
    const added = await root.send('POST', `/api/score/${score.id}/part`, { pdfSha256: pdf.sha256, partName: 'Bass' });
    const [first, second] = added.body.score.parts.map((part: { id: string }) => part.id);

    assert.equal((await root.send('PUT', `/api/score/${score.id}/part-order`, { partIds: [first] })).status, 400);
    assert.equal((await root.send('PUT', `/api/score/${score.id}/part-order`, { partIds: [first, first] })).status, 400);
    assert.equal((await root.send('PUT', `/api/score/${score.id}/part-order`, { partIds: [second, first] })).status, 204);
    const order = (await root.send('GET', `/api/score/${score.id}`)).body.parts.map((part: { id: string }) => part.id);
    assert.deepEqual(order, [second, first]);
  });

  test('deleting the last part that uses a PDF removes the file; a PDF still in use stays', async () => {
    const shared = samplePdf();
    const a = await importScore(root, { title: 'Uses shared A', pdf: shared });
    const b = await importScore(root, { title: 'Uses shared B', pdf: shared });
    assert.ok(existsSync(storedPdfPath(shared.sha256)));

    assert.equal((await root.send('DELETE', `/api/score/${a.score.id}`)).status, 204);
    assert.ok(existsSync(storedPdfPath(shared.sha256)), 'PDF removed while another score still uses it');
    assert.equal((await root.send('GET', `/api/part/${b.partId}`)).status, 200);

    assert.equal((await root.send('DELETE', `/api/part/${b.partId}`)).status, 204);
    assert.equal(existsSync(storedPdfPath(shared.sha256)), false, 'unused PDF left on disk');
    assert.equal((await root.send('GET', `/api/pdf/${shared.sha256}`)).status, 404);
  });

  test('deleting a score also drops its annotations and setlist entries', async () => {
    const { score, partId } = await importScore(root, { title: 'Doomed' });
    await root.send('PUT', `/api/part/${partId}/annotation/1`, {
      strokes: [{ tool: 'pen', color: '#000000', width: 0.003, points: [[0.1, 0.1, 0.5]] }],
      editedAt: new Date().toISOString(),
    });
    const setlist = await root.send('POST', '/api/setlist', { space: 'personal', name: 'With doomed' });
    await root.send('PUT', `/api/setlist/${setlist.body.id}/item`, { scoreIds: [score.id] });

    await root.send('DELETE', `/api/score/${score.id}`);
    const detail = (await root.send('GET', `/api/setlist/${setlist.body.id}`)).body;
    assert.equal(detail.scoreCount, 0);
    assert.deepEqual(detail.scores, []);
    const [{ count }] = await server.sqlClient`select count(*)::int as count from annotation_page where part_id = ${partId}`;
    assert.equal(count, 0);
  });

  test('a second delete of the same score is a 404, not a server error', async () => {
    const { score } = await importScore(root);
    assert.equal((await root.send('DELETE', `/api/score/${score.id}`)).status, 204);
    assert.equal((await root.send('DELETE', `/api/score/${score.id}`)).status, 404);
  });
});

describe('library search and order', () => {
  test('search treats % and _ literally', async () => {
    await importScore(root, { title: '100% Swing' });
    await importScore(root, { title: '1000 Swing' });
    await importScore(root, { title: 'snake_case tune' });
    await importScore(root, { title: 'snakeXcase tune' });
    const percent = (await root.send('GET', `/api/score?query=${encodeURIComponent('100%')}`)).body.map((s: { title: string }) => s.title);
    assert.deepEqual(percent, ['100% Swing']);
    const underscore = (await root.send('GET', `/api/score?query=${encodeURIComponent('snake_')}`)).body.map((s: { title: string }) => s.title);
    assert.deepEqual(underscore, ['snake_case tune']);
  });

  test('opening a score moves it to the top of the recently opened list', async () => {
    const { score } = await importScore(root, { title: 'Old favourite' });
    await importScore(root, { title: 'Newer one' });
    await root.send('POST', `/api/score/${score.id}/open`);
    const [top] = (await root.send('GET', '/api/score?sort=opened&order=desc')).body;
    assert.equal(top.id, score.id);
  });

  test('the list honours its limit and rejects out-of-range ones', async () => {
    assert.equal((await root.send('GET', '/api/score?limit=2')).body.length, 2);
    assert.equal((await root.send('GET', '/api/score?limit=0')).status, 400);
    assert.equal((await root.send('GET', '/api/score?limit=501')).status, 400);
    assert.equal((await root.send('GET', '/api/score?sort=bogus')).status, 400);
  });
});

describe('part name list', () => {
  test('names must be unique ignoring case, and the list cannot be emptied', async () => {
    assert.equal((await root.send('PUT', '/api/part-name', { names: ['Bass', 'bass'] })).status, 400);
    assert.equal((await root.send('PUT', '/api/part-name', { names: [] })).status, 400);
    const saved = await root.send('PUT', '/api/part-name', { names: ['Lead', 'Rhythm'] });
    assert.equal(saved.status, 200);
    assert.deepEqual((await root.send('GET', '/api/part-name')).body, ['Lead', 'Rhythm']);
  });
});
