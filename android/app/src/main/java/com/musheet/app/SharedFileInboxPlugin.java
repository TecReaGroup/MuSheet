package com.musheet.app;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Holds files other apps share to MuSheet until the page takes them.
 * The page may not be loaded yet when a share launches the app, so files wait here instead of being pushed.
 */
@CapacitorPlugin(name = "SharedFileInbox")
public class SharedFileInboxPlugin extends Plugin {

    private static final String FILES_SHARED_EVENT = "filesShared";
    private static final String FALLBACK_MIME_TYPE = "application/octet-stream";

    private final List<Uri> pendingUris = new ArrayList<>();

    @Override
    public void load() {
        collectSharedUris(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (collectSharedUris(intent)) notifyListeners(FILES_SHARED_EVENT, new JSObject());
    }

    /** Returns every waiting file as base64 and empties the inbox, so each share is imported once. */
    @PluginMethod
    public void take(PluginCall call) {
        List<Uri> uris;
        synchronized (pendingUris) {
            uris = new ArrayList<>(pendingUris);
            pendingUris.clear();
        }
        JSArray files = new JSArray();
        try {
            for (Uri uri : uris) files.put(readSharedFile(uri));
        } catch (IOException error) {
            call.reject("Cannot read shared file", error);
            return;
        }
        JSObject response = new JSObject();
        response.put("files", files);
        call.resolve(response);
    }

    private boolean collectSharedUris(Intent intent) {
        if (intent == null) return false;
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (uri != null) uris.add(uri);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> streams = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (streams != null) uris.addAll(streams);
        }
        if (uris.isEmpty()) return false;
        synchronized (pendingUris) {
            pendingUris.addAll(uris);
        }
        return true;
    }

    private JSObject readSharedFile(Uri uri) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        String mimeType = resolver.getType(uri);
        JSObject file = new JSObject();
        file.put("name", readDisplayName(resolver, uri));
        file.put("mimeType", mimeType == null ? FALLBACK_MIME_TYPE : mimeType);
        file.put("base64", Base64.encodeToString(readBytes(resolver, uri), Base64.NO_WRAP));
        return file;
    }

    private static String readDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
        }
        return uri.getLastPathSegment();
    }

    private static byte[] readBytes(ContentResolver resolver, Uri uri) throws IOException {
        try (InputStream input = resolver.openInputStream(uri); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("No stream for " + uri);
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toByteArray();
        }
    }
}
