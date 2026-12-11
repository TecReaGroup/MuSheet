import { readFile } from 'node:fs/promises';
import { log, serializeError } from '../backend/src/infrastructure/logger';
import { ensureSigningKey, KEYSTORE_FILE } from './android-signing';

/** Prints the signing key as base64 for the ANDROID_KEYSTORE GitHub secret, creating the key on first run. */
async function printSigningSecret() {
  await ensureSigningKey();
  // stdout only: the key must never reach the log files.
  process.stdout.write(`${(await readFile(KEYSTORE_FILE)).toString('base64')}\n`);
}

printSigningSecret().catch(error => {
  log('error', 'Signing', 'Cannot prepare the signing secret', { error: serializeError(error) });
  process.exitCode = 1;
});
