import { readFileSync } from 'node:fs';
import { parse } from 'smol-toml';
import { z } from 'zod';
import { projectPath } from '../backend/src/config/project-path';

// Android application id: dot-separated segments that each start with a letter.
const PACKAGE_ID_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i;

const androidConfigSchema = z.object({
  android: z.object({ package_id: z.string().regex(PACKAGE_ID_PATTERN) }),
});

export function readAndroidPackageId() {
  return androidConfigSchema.parse(parse(readFileSync(projectPath.configFile, 'utf8'))).android.package_id;
}
