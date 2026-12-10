import { readFile } from 'node:fs/promises';
import { log, serializeError } from '../backend/src/infrastructure/logger';
import { readAndroidPackageId } from './android-config';
import { ensureSigningKey, KEYSTORE_FILE, writeAssetLinks } from './android-signing';

/** Writes assetlinks.json for the signing key and prints the key as base64 for the ANDROID_KEYSTORE GitHub secret. */
async function printSigningSecret() {
  await ensureSigningKey();
  await writeAssetLinks(readAndroidPackageId());
  // stdout only: the key must never reach the log files.
  process.stdout.write(`${(await readFile(KEYSTORE_FILE)).toString('base64')}\n`);
}

printSigningSecret().catch(error => {
  log('error', 'Signing', 'Cannot prepare the signing secret', { error: serializeError(error) });
  process.exitCode = 1;
});
