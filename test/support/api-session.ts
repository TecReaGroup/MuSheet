import { createHash, randomUUID } from 'node:crypto';
import type { ScoreImportResponse, Space } from '../../contract/api';
import { buildSamplePdf } from '../../script/sample-pdf';
import { TEST_ROOT } from './test-server';

const SESSION_COOKIE = 'musheet_session';

export interface ApiReply<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** One client of the test server; keeps its session cookie up to date like a browser. */
export class ApiSession {
  constructor(private readonly baseUrl: string, public cookie: string | null = null) {}

  /** Objects go out as JSON; Buffers go out raw with `contentType`. */
  async send<T = any>(method: string, path: string, payload?: unknown, contentType?: string): Promise<ApiReply<T>> {
    const headers: Record<string, string> = {};
    if (this.cookie) headers.cookie = `${SESSION_COOKIE}=${this.cookie}`;
    const isRaw = Buffer.isBuffer(payload);
    if (payload !== undefined) headers['content-type'] = contentType ?? 'application/json';
    const response = await fetch(this.baseUrl + path, {
      method,
      headers,
      body: payload === undefined ? undefined : isRaw ? new Uint8Array(payload as Buffer) : JSON.stringify(payload),
    });
    this.absorbCookie(response.headers.getSetCookie());
    const text = await response.text();
    const isJson = (response.headers.get('content-type') ?? '').includes('json');
    return { status: response.status, body: (text && isJson ? JSON.parse(text) : text) as T, headers: response.headers };
  }

  private absorbCookie(lines: string[]) {
    for (const line of lines) {
      const [pair] = line.split(';');
      const [name, ...value] = pair!.split('=');
      if (name === SESSION_COOKIE) this.cookie = value.join('=') || null;
    }
  }
}

export async function login(baseUrl: string, account: string, password: string) {
  const session = new ApiSession(baseUrl);
  const reply = await session.send('POST', '/api/auth/login', { account, password });
  if (reply.status !== 200) throw new Error(`Login of ${account} failed: ${reply.status} ${JSON.stringify(reply.body)}`);
  return session;
}

export function loginRoot(baseUrl: string) {
  return login(baseUrl, TEST_ROOT.account, TEST_ROOT.password);
}

export const MEMBER_PASSWORD = 'member-password';

/** Creates a member through root and returns the member's own signed-in session. */
export async function createMember(baseUrl: string, root: ApiSession, account = `m${randomUUID().slice(0, 8)}`) {
  const reply = await root.send('POST', '/api/user', { account, password: MEMBER_PASSWORD });
  if (reply.status !== 201) throw new Error(`Creating ${account} failed: ${reply.status} ${JSON.stringify(reply.body)}`);
  return { id: reply.body.id as string, account, session: await login(baseUrl, account, MEMBER_PASSWORD) };
}

export interface SamplePdf {
  bytes: Buffer;
  sha256: string;
  pageCount: number;
}

/** A valid, unique PDF: the random subtitle makes every call hash differently. */
export function samplePdf(pageCount = 2): SamplePdf {
  const bytes = buildSamplePdf({ title: 'Test score', subtitle: randomUUID(), pageCount });
  return { bytes, sha256: createHash('sha256').update(bytes).digest('hex'), pageCount };
}

export async function uploadPdf(session: ApiSession, pdf: SamplePdf) {
  const reply = await session.send('PUT', `/api/pdf/${pdf.sha256}?pageCount=${pdf.pageCount}`, pdf.bytes, 'application/pdf');
  if (reply.status !== 201) throw new Error(`Upload failed: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body;
}

interface ImportOptions {
  space?: Space;
  title?: string;
  composer?: string;
  partName?: string;
  pdf?: SamplePdf;
}

/** Uploads a PDF (a new one unless given) and imports it as a score part. */
export async function importScore(session: ApiSession, options: ImportOptions = {}): Promise<ScoreImportResponse & { pdf: SamplePdf }> {
  const pdf = options.pdf ?? samplePdf();
  await uploadPdf(session, pdf);
  const reply = await session.send<ScoreImportResponse>('POST', '/api/score/import', {
    space: options.space ?? 'personal',
    title: options.title ?? `Score ${randomUUID().slice(0, 8)}`,
    composer: options.composer ?? '',
    pdfSha256: pdf.sha256,
    partName: options.partName ?? 'Keyboard',
  });
  if (reply.status !== 201) throw new Error(`Import failed: ${reply.status} ${JSON.stringify(reply.body)}`);
  return { ...reply.body, pdf };
}
