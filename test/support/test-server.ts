import { mkdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

// Must run before any backend module is imported: app-config reads these at import time.
// Each test file runs in its own process with its own database and data directory, so files run in parallel.
const SERVER_URL = process.env.TEST_POSTGRES_URL ?? 'postgres://musheet:musheet@localhost:5432';
const TEST_DATABASE_NAME = `musheet_test_${process.pid}`;
const RUN_DIR = fileURLToPath(new URL(`../../temp/test-run/${process.pid}/`, import.meta.url));
export const TEST_ROOT = { account: 'root-test', password: 'root-test-password' } as const;
export const TEST_DATA_DIR = join(RUN_DIR, 'data');

// A tiny upload limit keeps the oversize test fast; only errors are logged.
const TEST_CONFIG = `
[server]
port = 8788

[storage]
data_dir = ${JSON.stringify(TEST_DATA_DIR.replaceAll('\\', '/'))}
max_upload_mb = 2

[log]
level = "error"

[auth]
session_days = 30
`;

mkdirSync(RUN_DIR, { recursive: true });
writeFileSync(join(RUN_DIR, 'config.toml'), TEST_CONFIG);
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = `${SERVER_URL}/${TEST_DATABASE_NAME}`;
process.env.MUSHEET_CONFIG_FILE = join(RUN_DIR, 'config.toml');
process.env.ROOT_ACCOUNT = TEST_ROOT.account;
process.env.ROOT_PASSWORD = TEST_ROOT.password;

async function withAdminConnection(run: (admin: postgres.Sql) => Promise<unknown>) {
  const admin = postgres(`${SERVER_URL}/postgres`, { max: 1, onnotice: () => {} });
  try {
    await run(admin);
  } finally {
    await admin.end();
  }
}

/** A fresh database and data directory, migrated, with the real app listening on a random port. */
export async function startTestServer() {
  await withAdminConnection(async admin => {
    await admin.unsafe(`drop database if exists ${TEST_DATABASE_NAME} with (force)`);
    await admin.unsafe(`create database ${TEST_DATABASE_NAME}`);
  });

  const { ensureStorageDirs } = await import('../../backend/src/infrastructure/file-storage');
  const { applyMigrations } = await import('../../backend/src/db/migrate');
  const { buildApp } = await import('../../backend/src/app');
  const { sqlClient } = await import('../../backend/src/db/client');

  await ensureStorageDirs();
  await applyMigrations();
  const app = await buildApp();
  // Real HTTP rather than app.inject: inject never answers an upload the server aborts midway (413).
  const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });

  return {
    app,
    baseUrl,
    sqlClient,
    async stop() {
      // A connection left stuck by a test (see the oversize-upload test) would otherwise hold close() forever.
      app.server.closeAllConnections();
      await app.close();
      await sqlClient.end({ timeout: 5 });
      await withAdminConnection(admin => admin.unsafe(`drop database if exists ${TEST_DATABASE_NAME} with (force)`));
      await rm(RUN_DIR, { recursive: true, force: true });
    },
  };
}

export type TestServer = Awaited<ReturnType<typeof startTestServer>>;
