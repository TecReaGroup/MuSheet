import { readFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import {
  AndroidSdkTools,
  Config,
  GradleWrapper,
  JdkHelper,
  TwaGenerator,
  TwaManifest,
  type Log,
} from '@bubblewrap/core';
import { BUILD_TOOLS_VERSION } from '@bubblewrap/core/dist/lib/androidSdk/AndroidSdkTools';
import type { WebManifestJson } from '@bubblewrap/core/dist/lib/types/WebManifest';
import { z } from 'zod';
import { projectPath } from '../backend/src/config/project-path';
import { log, serializeError } from '../backend/src/infrastructure/logger';
import { readAndroidPackageId } from './android-config';
import { ensureSigningKey, KEYSTORE_FILE, KEYSTORE_PASSWORD, SIGNING_KEY_ALIAS } from './android-signing';

const LOG_MODULE = 'Package';

const PROJECT_DIR = join(projectPath.temp, 'android');
const UNSIGNED_APK = join(PROJECT_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk');
const ALIGNED_APK = join(PROJECT_DIR, 'app-release-aligned.apk');
const RELEASE_DIR = join(projectPath.root, 'release');

// Bare domain: no scheme, port or path, e.g. musheet.example.com.
const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

const environmentSchema = z.object({
  APP_HOST: z.string('Set APP_HOST in .env').regex(HOST_PATTERN, 'APP_HOST must be a bare domain such as musheet.example.com'),
  JAVA_HOME: z.string('Set JAVA_HOME to a JDK 17 install'),
  ANDROID_HOME: z.string('Set ANDROID_HOME to an Android SDK install'),
});

/** Routes bubblewrap's progress into the project log. */
class BubblewrapLog implements Log {
  debug(message: string, ...args: string[]) {
    log('debug', LOG_MODULE, [message, ...args].join(' '));
  }
  info(message: string, ...args: string[]) {
    log('info', LOG_MODULE, [message, ...args].join(' '));
  }
  warn(message: string, ...args: string[]) {
    log('warn', LOG_MODULE, [message, ...args].join(' '));
  }
  error(message: string, ...args: string[]) {
    log('error', LOG_MODULE, [message, ...args].join(' '));
  }
  setVerbose() {}
}

function readAppVersion() {
  const packageJson = JSON.parse(readFileSync(join(projectPath.root, 'package.json'), 'utf8')) as { version: string };
  return packageJson.version;
}

/** 1.2.3 → 10203. Android only requires it to grow with every release, so minor and patch must stay below 100. */
function toVersionCode(version: string) {
  const [major = 0, minor = 0, patch = 0] = version.split('-')[0]!.split('.').map(Number);
  return major * 10_000 + minor * 100 + patch;
}

async function openToolchain(javaHome: string, androidHome: string, bubblewrapLog: Log) {
  (await JdkHelper.validatePath(javaHome)).unwrap();
  const config = new Config(javaHome, androidHome);
  const jdkHelper = new JdkHelper(process, config);
  const sdkTools = await AndroidSdkTools.create(process, config, jdkHelper, bubblewrapLog);
  if (!(await sdkTools.checkBuildTools())) {
    throw new Error(`Android build-tools ${BUILD_TOOLS_VERSION} missing: sdkmanager --install "build-tools;${BUILD_TOOLS_VERSION}"`);
  }
  return sdkTools;
}

async function fetchTwaManifest(host: string) {
  const webManifestUrl = `https://${host}/manifest.webmanifest`;
  const response = await fetch(webManifestUrl);
  if (!response.ok) throw new Error(`Cannot fetch ${webManifestUrl}: HTTP ${response.status}`);
  return TwaManifest.fromWebManifestJson(new URL(webManifestUrl), (await response.json()) as WebManifestJson);
}

async function packageAndroid() {
  loadEnvFile(projectPath.envFile);
  const environment = environmentSchema.parse(process.env);
  const packageId = readAndroidPackageId();
  const version = readAppVersion();
  const versionCode = toVersionCode(version);
  const bubblewrapLog = new BubblewrapLog();
  log('info', LOG_MODULE, 'Packaging Android app', { host: environment.APP_HOST, packageId, version, versionCode });

  const sdkTools = await openToolchain(environment.JAVA_HOME, environment.ANDROID_HOME, bubblewrapLog);
  await ensureSigningKey();

  const twaManifest = await fetchTwaManifest(environment.APP_HOST);
  twaManifest.packageId = packageId;
  twaManifest.signingKey = { path: KEYSTORE_FILE, alias: SIGNING_KEY_ALIAS };
  twaManifest.appVersionCode = versionCode;
  twaManifest.appVersionName = version;

  await rm(PROJECT_DIR, { recursive: true, force: true });
  await new TwaGenerator().createTwaProject(PROJECT_DIR, twaManifest, bubblewrapLog);
  log('info', LOG_MODULE, 'Running Gradle, the first build downloads Gradle and its dependencies');
  await new GradleWrapper(process, sdkTools, PROJECT_DIR).assembleRelease();

  await mkdir(RELEASE_DIR, { recursive: true });
  const apkFile = join(RELEASE_DIR, `musheet-${version}.apk`);
  await sdkTools.zipalign(`"${UNSIGNED_APK}"`, `"${ALIGNED_APK}"`);
  await sdkTools.apksigner(KEYSTORE_FILE, KEYSTORE_PASSWORD, SIGNING_KEY_ALIAS, KEYSTORE_PASSWORD, ALIGNED_APK, apkFile);

  log('info', LOG_MODULE, 'Android app packaged', { apk: apkFile });
}

packageAndroid().catch(error => {
  log('error', LOG_MODULE, 'Android packaging failed', { error: serializeError(error) });
  process.exitCode = 1;
});
