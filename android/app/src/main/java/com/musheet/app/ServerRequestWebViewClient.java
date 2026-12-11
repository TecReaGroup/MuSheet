package com.musheet.app;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

/**
 * The page is served from the APK under the server's own hostname, so it shares an origin with the backend:
 * session cookies stay first-party and no CORS is needed. Only backend paths leave the device.
 */
public class ServerRequestWebViewClient extends BridgeWebViewClient {

    // Must match the backend's own routes (isApiOrFile in backend/src/app.ts).
    private static final String[] SERVER_PATH_PREFIXES = { "/api/", "/file/" };

    public ServerRequestWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        // Returning null lets the WebView fetch from the network instead of Capacitor's local asset server.
        if (isServerRequest(request)) return null;
        return super.shouldInterceptRequest(view, request);
    }

    private static boolean isServerRequest(WebResourceRequest request) {
        String path = request.getUrl().getPath();
        if (path == null) return false;
        for (String prefix : SERVER_PATH_PREFIXES) {
            if (path.startsWith(prefix)) return true;
        }
        return false;
    }
}
