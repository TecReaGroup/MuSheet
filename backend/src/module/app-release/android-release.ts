import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { z } from 'zod';
import { appConfig } from '../../config/app-config';
import { moveIntoStorage, tempFilePath } from '../../infrastructure/file-storage';
import { log, serializeError } from '../../infrastructure/logger';

const LOG_MODULE = 'AppRelease';
const RELEASE_DIR = join(appConfig.dataDir, 'release');
const MANIFEST_FILE = join(RELEASE_DIR, 'android.json');
const GITHUB_API_ORIGIN = 'https://api.github.com';
const GITHUB_USER_AGENT = 'MuSheet-server';
// Short: a page view waits on this check, and an unreachable GitHub must fall back to the stored build quickly.
const CHECK_TIMEOUT_MS = 5_000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

const githubReleaseSchema = z.object({
  // Also names the stored file, so only plain version characters are accepted.
  tag_name: z.string().regex(/^v?[\w.+-]+$/u),
  published_at: z.string(),
  assets: z.array(z.object({ name: z.string(), size: z.number().int().positive(), browser_download_url: z.url() })),
});

const storedReleaseSchema = z.object({
  version: z.string(),
  fileName: z.string(),
  byteSize: z.number().int().positive(),
  publishedAt: z.string(),
});

export type StoredAndroidRelease = z.infer<typeof storedReleaseSchema>;

interface LatestGithubRelease {
  version: string;
  publishedAt: string;
  apk: { size: number; url: string };
  etag: string | undefined;
}

// undefined until the manifest on disk has been read once.
let storedRelease: StoredAndroidRelease | null | undefined;
// A 304 to a conditional request does not count against GitHub's 60 requests/hour unauthenticated limit,
// which is what makes checking on every page view and every download affordable.
let latestReleaseEtag: string | undefined;
let pendingSync: Promise<StoredAndroidRelease | null> | null = null;

export function androidReleaseFilePath(release: StoredAndroidRelease) {
  return join(RELEASE_DIR, release.fileName);
}

/**
 * Brings the stored APK up to GitHub's latest stable release, then returns what is stored.
 * Concurrent callers share one check; when GitHub fails the previously stored build is returned.
 */
export function syncAndroidRelease() {
  pendingSync ??= syncFromGithub().finally(() => {
    pendingSync = null;
  });
  return pendingSync;
}

async function syncFromGithub() {
  const stored = await loadStoredRelease();
  const repo = appConfig.releaseRepo;
  if (!repo) return stored;
  try {
    const latest = await fetchLatestRelease(repo, stored ? latestReleaseEtag : undefined);
    if (!latest) return stored;
    if (latest.version !== stored?.version) await storeRelease(latest);
    latestReleaseEtag = latest.etag;
  } catch (error) {
    log('warn', LOG_MODULE, 'GitHub release check failed, serving the stored build', { repo, version: stored?.version, error: serializeError(error) });
  }
  return storedRelease ?? null;
}

async function loadStoredRelease() {
  if (storedRelease !== undefined) return storedRelease;
  try {
    const release = storedReleaseSchema.parse(JSON.parse(await readFile(MANIFEST_FILE, 'utf8')));
    await access(androidReleaseFilePath(release));
    storedRelease = release;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      log('warn', LOG_MODULE, 'Stored Android release unreadable, will download again', { error: serializeError(error) });
    }
    storedRelease = null;
  }
  return storedRelease;
}

/** Null when GitHub confirms nothing changed since `etag`. `/releases/latest` skips drafts and pre-releases (the beta builds). */
async function fetchLatestRelease(repo: string, etag: string | undefined): Promise<LatestGithubRelease | null> {
  const response = await fetch(`${GITHUB_API_ORIGIN}/repos/${repo}/releases/latest`, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': GITHUB_USER_AGENT,
      ...(etag && { 'If-None-Match': etag }),
    },
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error(`GitHub release lookup responded ${response.status}`);

  const release = githubReleaseSchema.parse(await response.json());
  const apk = release.assets.find(asset => asset.name.endsWith('.apk'));
  if (!apk) throw new Error(`Release ${release.tag_name} has no APK asset`);
  return {
    version: release.tag_name.replace(/^v/u, ''),
    publishedAt: release.published_at,
    apk: { size: apk.size, url: apk.browser_download_url },
    etag: response.headers.get('etag') ?? undefined,
  };
}

async function storeRelease(latest: LatestGithubRelease) {
  const fileName = `musheet-${latest.version}.apk`;
  const downloadPath = tempFilePath(`${randomUUID()}.apk`);
  log('info', LOG_MODULE, 'Downloading Android release', { version: latest.version, size: latest.apk.size });
  try {
    const response = await fetch(latest.apk.url, {
      headers: { 'User-Agent': GITHUB_USER_AGENT },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok || !response.body) throw new Error(`APK download responded ${response.status}`);
    // Same object at runtime; the cast only bridges the DOM typing that test/tsconfig.json mixes into backend files.
    await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), createWriteStream(downloadPath));
    const { size } = await stat(downloadPath);
    if (size !== latest.apk.size) throw new Error(`APK download incomplete: ${size} of ${latest.apk.size} bytes`);
    await mkdir(RELEASE_DIR, { recursive: true });
    await moveIntoStorage(downloadPath, join(RELEASE_DIR, fileName));
  } finally {
    await rm(downloadPath, { force: true });
  }

  const release: StoredAndroidRelease = { version: latest.version, fileName, byteSize: latest.apk.size, publishedAt: latest.publishedAt };
  await writeFile(MANIFEST_FILE, JSON.stringify(release), 'utf8');
  storedRelease = release;
  log('info', LOG_MODULE, 'Android release stored', { version: release.version, size: release.byteSize });
  await removeOlderApks(fileName);
}

async function removeOlderApks(currentFileName: string) {
  const olderApks = (await readdir(RELEASE_DIR)).filter(name => name.endsWith('.apk') && name !== currentFileName);
  for (const name of olderApks) {
    // Windows refuses to delete a file that is still being downloaded; the next update retries it.
    await rm(join(RELEASE_DIR, name), { force: true }).catch((error: unknown) => {
      log('warn', LOG_MODULE, 'Older APK not removed', { file: name, error: serializeError(error) });
    });
  }
}
