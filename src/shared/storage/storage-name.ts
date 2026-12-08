// Every name the app persists under on this device. Keeping them in one place stops collisions
// and makes clearing or migrating storage a matter of reading this file. The `musheet` prefix
// keeps them apart from anything else served on the same origin.

/** Small per-device preferences; kept across logins. */
export const LOCAL_STORAGE_KEY = {
  preference: 'musheet.preference',
  locale: 'musheet.locale',
  annotationTool: 'musheet.annotation-tool',
  librarySort: 'musheet.library-sort',
  libraryLastCollection: 'musheet.library-last-collection',
  /** Per device by design: two musicians on two tablets keep independent bookmarks. */
  readingPosition: 'musheet.reading-position',
  lastPartName: 'musheet.last-part-name',
  /** Per device, like reading positions: each musician reopens a score on their own part. */
  lastPart: 'musheet.last-part',
  /** The song each setlist was left on, so tapping it in a list resumes there. */
  setlistPosition: 'musheet.setlist-position',
} as const;

/** One IndexedDB database per store, so each schema evolves on its own. */
export const INDEXED_DB_NAME = {
  /** Account data: emptied at logout by `queryClient.clear()`. */
  queryCache: 'musheet-query-cache',
  /** Unsynced annotation edits, tagged per user so they survive logout and go out at that user's next login. */
  annotationOutbox: 'musheet-annotation-outbox',
  /** Content-addressed, so safely shared by every account on the device. */
  pdfBlob: 'musheet-pdf-blob',
  pdfMeta: 'musheet-pdf-meta',
} as const;

/** Service worker Cache Storage names; vite.config.ts injects them into sw.js at build time. */
export const SERVICE_WORKER_CACHE = {
  /** App shell of one release, suffixed with the build's cache version. */
  shellPrefix: 'musheet-shell-',
  /** pdf.js data and icons of one release, suffixed with the build's cache version. */
  staticPrefix: 'musheet-static-',
  /** Hashed bundle files and content-addressed server files; kept across releases. */
  immutable: 'musheet-immutable',
  /** Files another app shared in, held only until the app opens the import dialog with them. */
  sharedFile: 'musheet-shared-file',
} as const;

export type LocalStorageKey = (typeof LOCAL_STORAGE_KEY)[keyof typeof LOCAL_STORAGE_KEY];
export type IndexedDbName = (typeof INDEXED_DB_NAME)[keyof typeof INDEXED_DB_NAME];
