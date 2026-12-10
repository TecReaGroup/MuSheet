import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { DigitalAssetLinks } from '@bubblewrap/core';
import { projectPath } from '../backend/src/config/project-path';
import { log } from '../backend/src/infrastructure/logger';

const LOG_MODULE = 'Signing';

// Back this directory up: Android refuses updates signed with any other key.
const SIGNING_DIR = join(projectPath.root, 'android', 'signing');
export const KEYSTORE_FILE = join(SIGNING_DIR, 'release.keystore');
export const SIGNING_KEY_ALIAS = 'musheet';
// The keystore is guarded by where it is kept (GitHub secret, private backup), so its own password adds nothing and stays fixed.
export const KEYSTORE_PASSWORD = 'musheet';
const CERTIFICATE_SUBJECT = '/CN=MuSheet';
const CERTIFICATE_VALIDITY_DAYS = 10_000;
const ASSET_LINKS_FILE = join(projectPath.root, 'public', '.well-known', 'assetlinks.json');

const runCommand = promisify(execFile);

/** Creates the release keystore with OpenSSL unless it exists; an existing key is never replaced. */
export async function ensureSigningKey() {
  if (existsSync(KEYSTORE_FILE)) return;
  const keyFile = join(projectPath.temp, 'signing-key.pem');
  const certificateFile = join(projectPath.temp, 'signing-certificate.pem');
  await mkdir(SIGNING_DIR, { recursive: true });
  await mkdir(projectPath.temp, { recursive: true });
  try {
    await runCommand('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-days', String(CERTIFICATE_VALIDITY_DAYS),
      '-subj', CERTIFICATE_SUBJECT,
      '-keyout', keyFile,
      '-out', certificateFile,
    ]);
    await runCommand('openssl', [
      'pkcs12', '-export',
      '-inkey', keyFile,
      '-in', certificateFile,
      '-name', SIGNING_KEY_ALIAS,
      '-passout', `pass:${KEYSTORE_PASSWORD}`,
      '-out', KEYSTORE_FILE,
    ]);
  } finally {
    await rm(keyFile, { force: true });
    await rm(certificateFile, { force: true });
  }
  log('warn', LOG_MODULE, 'Created a new signing key, back up this directory', { dir: SIGNING_DIR });
}

async function readCertificateFingerprint() {
  const { stdout } = await runCommand('openssl', [
    'pkcs12', '-in', KEYSTORE_FILE, '-nokeys', '-clcerts', '-passin', `pass:${KEYSTORE_PASSWORD}`,
  ]);
  return new X509Certificate(stdout).fingerprint256;
}

/** Publishes the key fingerprint so Android opens the site full-screen instead of as a browser tab. */
export async function writeAssetLinks(packageId: string) {
  const assetLinks = DigitalAssetLinks.generateAssetLinks(packageId, await readCertificateFingerprint());
  const previous = existsSync(ASSET_LINKS_FILE) ? await readFile(ASSET_LINKS_FILE, 'utf8') : undefined;
  if (previous === assetLinks) return;
  await mkdir(dirname(ASSET_LINKS_FILE), { recursive: true });
  await writeFile(ASSET_LINKS_FILE, assetLinks);
  log('warn', LOG_MODULE, 'assetlinks.json changed, commit it and redeploy the server', { file: ASSET_LINKS_FILE });
}
