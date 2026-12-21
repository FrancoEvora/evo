package br.com.evora.mannyobras;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Only the packaged HTML can own the WebView and its Android bridge. */
final class BundledApp extends WebViewClient {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    static final String START = ORIGIN + "/index.html";
    private static final String POLICY = "default-src 'none'; base-uri 'none'; object-src 'none'; "
        + "frame-src 'none'; frame-ancestors 'none'; form-action 'none'; "
        + "script-src 'self'; worker-src 'self'; font-src 'self'; manifest-src 'self'; media-src 'self' blob:; "
        + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://" + CloudHost.HOST + "; "
        + "connect-src 'self' blob: https://" + CloudHost.HOST + " wss://" + CloudHost.HOST;
    private final Activity activity;

    BundledApp(Activity activity) {
        this.activity = activity;
    }

    private static boolean isDocument(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority())
            && ("/index.html".equals(uri.getEncodedPath()) || "/".equals(uri.getEncodedPath()))
            && uri.getEncodedQuery() == null;
    }

    static boolean bundledDocument(String document) {
        return document != null && isDocument(Uri.parse(document));
    }

    static boolean trustedRequest(String origin, String document) {
        return (ORIGIN.equals(origin) || (ORIGIN + "/").equals(origin)) && bundledDocument(document);
    }

    // Only the numeric coordinate link generated on the point card may
    // leave the app. Keep the external document outside the WebView bridge.
    private static boolean mapPoint(Uri uri) {
        return uri.toString().matches("https://www\\.google\\.com/maps/search/\\?api=1&query=-?[0-9]{1,2}\\.[0-9]{7}%2C-?[0-9]{1,3}\\.[0-9]{7}");
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!request.isForMainFrame()) return true;
        if (isDocument(uri)) return false;
        if (request.hasGesture() && bundledDocument(view.getUrl())
                && ("https://aps.autodesk.com/myapps/".equals(uri.toString()) || mapPoint(uri))) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ex) {
                Toast.makeText(activity, "Navegador indisponível.", Toast.LENGTH_SHORT).show();
            }
        }
        return true;
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
        Uri uri = req.getUrl();
        if (!"https".equals(uri.getScheme())) return blocked();
        if (req.isForMainFrame() && !isDocument(uri)) return blocked();
        if (CloudHost.HOST.equals(uri.getEncodedAuthority())) return null;
        if (!HOST.equals(uri.getEncodedAuthority())) return blocked();
        String path = uri.getEncodedPath();
        if ("/api/aps".equals(path)) {
            String disabled = "{\"status\":\"disabled\",\"message\":"
                + "\"O processamento pela Autodesk está desativado nesta versão para tablet.\"}";
            return response("application/json", 200, stream(disabled));
        }
        if (!"GET".equals(req.getMethod()) || path == null || !path.matches("/[a-zA-Z0-9._/-]*")
                || path.contains("..") || path.contains("//")) return blocked();
        String name = "/".equals(path) ? "index.html" : path.substring(1);
        try {
            return response(mime(name), 200, activity.getAssets().open(name));
        } catch (IOException e) {
            return blocked();
        }
    }

    private static String mime(String file) {
        if (file.endsWith(".html")) return "text/html";
        if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript";
        if (file.endsWith(".wasm")) return "application/wasm";
        if (file.endsWith(".ttf")) return "font/ttf";
        if (file.endsWith(".bcmap") || file.endsWith(".pfb")) return "application/octet-stream";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".png")) return "image/png";
        if (file.endsWith(".woff2")) return "font/woff2";
        if (file.endsWith(".webmanifest")) return "application/manifest+json";
        if (file.endsWith(".xml")) return "application/xml";
        if (file.endsWith(".dxf")) return "image/vnd.dxf";
        return "text/plain";
    }

    private static InputStream stream(String value) {
        return new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8));
    }

    private static WebResourceResponse blocked() {
        return response("text/plain", 403, stream("Acesso indisponível."));
    }

    private static WebResourceResponse response(String mime, int code, InputStream body) {
        Map<String,String> headers = new HashMap<>();
        headers.put("Content-Security-Policy", POLICY);
        headers.put("Permissions-Policy", "geolocation=(self), camera=(self), microphone=(), "
            + "accelerometer=(self), gyroscope=(self), magnetometer=(self)");
        headers.put("Content-Type", mime);
        headers.put("Cache-Control", "no-store");
        headers.put("Referrer-Policy", "no-referrer");
        headers.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
            code, code == 200 ? "OK" : "Forbidden", headers, body);
    }
}
