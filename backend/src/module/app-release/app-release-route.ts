import { createReadStream } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { AndroidReleaseView } from '../../../../contract/api';
import { HttpError } from '../../http/http-error';
import { androidReleaseFilePath, syncAndroidRelease } from './android-release';

const ANDROID_RELEASE_FILE_URL = '/api/app-release/android/file';
const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';

async function requireAndroidRelease() {
  const release = await syncAndroidRelease();
  if (!release) throw new HttpError(404, 'release_unavailable', 'No Android release is available');
  return release;
}

/** Public: both routes check GitHub for a newer stable release first, so every download is the latest build. */
export async function registerAppReleaseRoutes(app: FastifyInstance) {
  app.get('/api/app-release/android', async (): Promise<AndroidReleaseView> => {
    const release = await requireAndroidRelease();
    return { version: release.version, byteSize: release.byteSize, publishedAt: release.publishedAt, downloadUrl: ANDROID_RELEASE_FILE_URL };
  });

  app.get(ANDROID_RELEASE_FILE_URL, async (_request, reply) => {
    const release = await requireAndroidRelease();
    return reply
      .header('Content-Type', APK_CONTENT_TYPE)
      .header('Content-Length', release.byteSize)
      .header('Content-Disposition', `attachment; filename="${release.fileName}"`)
      .header('Cache-Control', 'no-store')
      .send(createReadStream(androidReleaseFilePath(release)));
  });
}
