import { registerPlugin } from '@capacitor/core';

interface NativeSharedFile {
  name: string;
  mimeType: string;
  base64: string;
}

// Implemented by SharedFileInboxPlugin.java in the Android app.
interface SharedFileInboxPlugin {
  take(): Promise<{ files: NativeSharedFile[] }>;
  addListener(eventName: 'filesShared', listener: () => void): Promise<{ remove: () => Promise<void> }>;
}

const SharedFileInbox = registerPlugin<SharedFileInboxPlugin>('SharedFileInbox');

async function toFile({ name, mimeType, base64 }: NativeSharedFile) {
  const blob = await (await fetch(`data:${mimeType};base64,${base64}`)).blob();
  return new File([blob], name, { type: mimeType });
}

async function takeNativeSharedFiles() {
  const { files } = await SharedFileInbox.take();
  return Promise.all(files.map(toFile));
}

/**
 * Delivers files shared to the Android app: those that launched it, then each later share while it runs.
 * @returns Stops watching.
 */
export function watchNativeSharedFiles(onFiles: (files: File[]) => void, onError: (error: unknown) => void) {
  const deliver = () => takeNativeSharedFiles().then(onFiles, onError);
  deliver();
  const listener = SharedFileInbox.addListener('filesShared', deliver);
  return () => {
    void listener.then(handle => handle.remove());
  };
}
