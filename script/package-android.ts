import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import { z } from 'zod';
import { projectPath } from '../backend/src/config/project-path';
import { log, serializeError } from '../backend/src/infrastructure/logger';
import { readAndroidPackageId } from './android-config';
import { ensureSigningKey, KEYSTORE_FILE, KEYSTORE_PASSWORD, SIGNING_KEY_ALIAS } from './android-signing';

const LOG_MODULE = 'Package';

const ANDROID_DIR = join(projectPath.root, 'android');
// Through sh elsewhere: a checkout made on Windows does not mark gradlew executable.
const [GRADLE_COMMAND, ...GRADLE_PREFIX_ARGS] = process.platform === 'win32'
  ? [join(ANDROID_DIR, 'gradlew.bat')]
  : ['sh', join(ANDROID_DIR, 'gradlew')];
const CAPACITOR_CLI = join(projectPath.root, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
const SIGNED_APK = join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const RELEASE_DIR = join(projectPath.root, 'release');

// Bare domain: no scheme, port or path, e.g. musheet.example.com.
const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

const environmentSchema = z.object({
  APP_HOST: z.string('Set APP_HOST in .env').regex(HOST_PATTERN, 'APP_HOST must be a bare domain such as musheet.example.com'),
  JAVA_HOME: z.string('Set JAVA_HOME to a JDK 21 install'),
  ANDROID_HOME: z.string('Set ANDROID_HOME to an Android SDK install'),
});

function readAppVersion() {
  const packageJson = JSON.parse(readFileSync(join(projectPath.root, 'package.json'), 'utf8')) as { version: string };
  return packageJson.version;
}

/** 1.2.3 → 10203. Android only requires it to grow with every release, so minor and patch must stay below 100. */
function toVersionCode(version: string) {
  const [major = 0, minor = 0, patch = 0] = version.split('-')[0]!.split('.').map(Number);
  return major * 10_000 + minor * 100 + patch;
}

/** Runs a build tool with its output on this terminal, rejecting on a non-zero exit. */
function runTool(command: string, args: string[], cwd: string) {
  return new Promise<void>((resolve, reject) => {
    // Windows can only start gradlew.bat through a shell.
    const child = spawn(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    child.on('error', reject);
    child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`))));
  });
}

async function packageAndroid() {
  loadEnvFile(projectPath.envFile);
  const environment = environmentSchema.parse(process.env);
  const packageId = readAndroidPackageId();
  const version = readAppVersion();
  const versionCode = toVersionCode(version);
  log('info', LOG_MODULE, 'Packaging Android app', { host: environment.APP_HOST, packageId, version, versionCode });

  await ensureSigningKey();
  // The APK carries this build of the web app; the server is only reached at runtime.
  await runTool('npm', ['run', 'build'], projectPath.root);
  await runTool(process.execPath, [CAPACITOR_CLI, 'sync', 'android'], projectPath.root);
  log('info', LOG_MODULE, 'Running Gradle, the first build downloads Gradle and its dependencies');
  await runTool(GRADLE_COMMAND!, [
    ...GRADLE_PREFIX_ARGS,
    'assembleRelease',
    `-Pmusheet.applicationId=${packageId}`,
    `-Pmusheet.versionCode=${versionCode}`,
    `-Pmusheet.versionName=${version}`,
    `-Pmusheet.keystoreFile=${KEYSTORE_FILE}`,
    `-Pmusheet.keystorePassword=${KEYSTORE_PASSWORD}`,
    `-Pmusheet.keyAlias=${SIGNING_KEY_ALIAS}`,
  ], ANDROID_DIR);

  await mkdir(RELEASE_DIR, { recursive: true });
  const apkFile = join(RELEASE_DIR, `musheet-${version}.apk`);
  await copyFile(SIGNED_APK, apkFile);
  log('info', LOG_MODULE, 'Android app packaged', { apk: apkFile });
}

packageAndroid().catch(error => {
  log('error', LOG_MODULE, 'Android packaging failed', { error: serializeError(error) });
  process.exitCode = 1;
});
