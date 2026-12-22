package br.com.evora.mannyobras;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashSet;

public final class MainActivity extends Activity {
    private static final int PICK = 201;
    private static final int LOCATION = 203;
    private static final int CAMERA = 204;
    private static final int CAMERA_GRANT =
        Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION;
    private final ArrayList<Uri> photos = new ArrayList<>();
    private WebView web;
    private DeviceActions actions;
    private Uri camera;
    private ValueCallback<Uri[]> chooser;
    private volatile boolean visible;
    private int requesting;
    private boolean pendingPhoto;
    private PermissionRequest videoPrompt;
    private VisionSensors vision;
    private String locationOrigin;
    private GeolocationPermissions.Callback locationPrompt;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        clearAbandonedFiles();
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.navy));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                // Keep a stable viewport when the tablet's status or task bar
                // slides over the camera, including on resume and rotation.
                Insets bars = insets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout());
                Insets safe = Insets.max(bars, insets.getInsets(WindowInsets.Type.ime()));
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebView.setWebContentsDebuggingEnabled(false);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.requestApplyInsets();
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new BundledApp(this));
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (!trusted(request.getOrigin().toString()) || videoPrompt != null || chooser != null
                        || resources.length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])) {
                    request.deny();
                    return;
                }
                videoPrompt = request;
                dispatchPermission();
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (request == videoPrompt) videoPrompt = null;
            }

            @Override public void onGeolocationPermissionsShowPrompt(String origin,
                    GeolocationPermissions.Callback callback) {
                requestLocation(origin, callback);
            }

            @Override public void onGeolocationPermissionsHidePrompt() {
                // WebView cancelled the request. A later Android result must not revive it.
                locationPrompt = null;
                locationOrigin = null;
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                openPicker(callback, params);
                return true;
            }
        });
        vision = new VisionSensors(this, web);
        actions = new DeviceActions(this, web, vision);
        web.addJavascriptInterface(actions, "MannyAndroid");
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        web.loadUrl(BundledApp.START);
    }

    private boolean trusted(String origin) {
        return visible && !isFinishing() && !isDestroyed()
            && BundledApp.trustedRequest(origin, web.getUrl());
    }

    boolean cameraAvailable() {
        return visible && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    // Permission precision and the accuracy of a particular GPS fix are
    // independent. Reading the setting never starts a location request.
    String locationPrecision() {
        if (!visible) return "";
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED)
            return "precise";
        if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED)
            return "approximate";
        return "";
    }

    private boolean hasLocation() {
        return !locationPrecision().isEmpty();
    }

    private void requestLocation(String origin, GeolocationPermissions.Callback callback) {
        if (!trusted(origin) || locationPrompt != null) {
            callback.invoke(origin, false, false);
            return;
        }
        locationPrompt = callback;
        locationOrigin = origin;
        dispatchPermission();
    }

    // Android handles a single runtime prompt at a time. A request for
    // location can arrive as the viewfinder opens, or vice versa.
    private void dispatchPermission() {
        if (!visible || requesting != 0) return;
        try {
            if (videoPrompt != null || pendingPhoto) {
                if (!cameraAvailable()) {
                    requesting = CAMERA;
                    requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA);
                    return;
                }
                finishCamera(true);
            }
            if (locationPrompt != null) {
                if (hasLocation()) finishLocation(true);
                else {
                    requesting = LOCATION;
                    requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION }, LOCATION);
                }
            }
        } catch (RuntimeException e) {
            requesting = 0;
            finishCamera(false);
            finishLocation(false);
        }
    }

    private void finishCamera(boolean granted) {
        PermissionRequest request = videoPrompt;
        videoPrompt = null;
        boolean allowed = granted && cameraAvailable() && !isFinishing() && !isDestroyed();
        if (request != null) {
            if (allowed && trusted(request.getOrigin().toString())) {
                request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            } else request.deny();
        }
        if (pendingPhoto) {
            pendingPhoto = false;
            if (allowed && BundledApp.bundledDocument(web.getUrl())) launchPicker(null);
            else {
                finishPicker(false, null);
                if (visible) toast("Autorize a câmera para tirar uma foto ou escolha uma imagem da galeria.");
            }
        }
    }

    private void finishLocation(boolean granted) {
        GeolocationPermissions.Callback callback = locationPrompt;
        String origin = locationOrigin;
        locationPrompt = null;
        locationOrigin = null;
        if (callback != null) callback.invoke(origin, granted && trusted(origin) && hasLocation(), false);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != requesting) return;
        requesting = 0;
        if (code == LOCATION) finishLocation(results.length > 0);
        if (code == CAMERA) {
            finishCamera(results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED);
        }
        dispatchPermission();
    }

    @Override protected void onStart() {
        super.onStart();
        visible = true;
        web.getSettings().setGeolocationEnabled(true);
        web.onResume();
        // Android can resume an existing WebView without changing document.hidden.
        // Let the active Vision screen decide whether it needs a fresh position.
        // The app shell itself never asks to start the GPS or the camera.
        if (!isFinishing() && BundledApp.bundledDocument(web.getUrl())) {
            web.evaluateJavascript("window.dispatchEvent(new Event('manny-foreground'))", null);
        }
    }

    @Override protected void onStop() {
        visible = false;
        vision.stop();
        finishCamera(false);
        finishLocation(false);
        web.evaluateJavascript("window.dispatchEvent(new Event('manny-background'));"
            + "document.querySelectorAll('video').forEach(v=>v.srcObject?.getTracks().forEach(t=>t.stop()))", null);
        web.getSettings().setGeolocationEnabled(false);
        web.onPause();
        super.onStop();
    }

    private void clearAbandonedFiles() {
        File[] files = getCacheDir().listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - 86400000L;
        for (File file : files) {
            if (file.isFile() && file.lastModified() < cutoff
                    && file.getName().matches("foto-[a-f0-9-]{36}\\.jpg|manny-export-.*\\.tmp")) file.delete();
        }
    }

    private void openPicker(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (chooser != null || videoPrompt != null || !visible || !BundledApp.bundledDocument(web.getUrl())) {
            callback.onReceiveValue(null);
            return;
        }
        chooser = callback;
        // ACTION_IMAGE_CAPTURE also requires CAMERA once it is declared
        // by the host. Permission is never needed to open the gallery.
        if (params.isCaptureEnabled()) {
            pendingPhoto = true;
            dispatchPermission();
        } else launchPicker(params);
    }

    private void launchPicker(WebChromeClient.FileChooserParams params) {
        try {
            Intent intent;
            if (params == null) {
                camera = PhotoProvider.create(this);
                intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, camera).addFlags(CAMERA_GRANT);
                intent.setClipData(ClipData.newRawUri("Foto da obra", camera));
            } else {
                String[] accepts = params.getAcceptTypes();
                boolean multiple = params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
                // PDF-only sheets use the document provider. Keep the broad
                // picker for mixed attachments and CAD files lacking a MIME type.
                boolean onlyImages = accepts.length > 0;
                boolean onlyPdf = accepts.length > 0;
                for (String group : accepts) {
                    if (group == null) { onlyImages = onlyPdf = false; break; }
                    for (String type : group.split(",", -1)) {
                        type = type.trim();
                        if (!type.startsWith("image/")) onlyImages = false;
                        if (!"application/pdf".equalsIgnoreCase(type) && !".pdf".equalsIgnoreCase(type)) onlyPdf = false;
                    }
                }
                intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(onlyPdf ? "application/pdf" : onlyImages ? "image/*" : "*/*")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
            }
            startActivityForResult(intent, PICK);
        } catch (IOException | RuntimeException ex) {
            finishPicker(false, null);
            toast("Não foi possível abrir a câmera ou o seletor de arquivos.");
        }
    }

    static boolean isExternalDocument(Uri uri) {
        return uri != null && "content".equals(uri.getScheme()) && uri.getAuthority() != null
            && !PhotoProvider.AUTHORITY.equals(uri.getAuthority()) && uri.getUserInfo() == null;
    }

    private void finishPicker(boolean success, Intent intent) {
        LinkedHashSet<Uri> result = new LinkedHashSet<>();
        if (camera != null) {
            revokeUriPermission(camera, CAMERA_GRANT);
            if (success) {
                try {
                    long bytes = PhotoProvider.file(this, camera).length();
                    if (bytes > 0 && bytes <= 10 * 1024 * 1024) {
                        photos.add(camera);
                        result.add(camera);
                    } else {
                        toast("Use uma foto com conteúdo e até 10 MB.");
                    }
                } catch (IOException e) {
                    toast("Não foi possível ler a foto. Tente novamente.");
                }
            }
            if (result.isEmpty()) PhotoProvider.remove(this, camera);
            camera = null;
        } else if (success && intent != null) {
            ClipData selection = intent.getClipData();
            if (selection != null) {
                for (int i = 0; i < selection.getItemCount(); i++) {
                    Uri uri = selection.getItemAt(i).getUri();
                    if (isExternalDocument(uri)) result.add(uri);
                }
            }
            if (isExternalDocument(intent.getData())) result.add(intent.getData());
            if (result.isEmpty()) toast("Escolha um documento disponível no tablet.");
        }
        ValueCallback<Uri[]> callback = chooser;
        chooser = null;
        if (callback != null) callback.onReceiveValue(result.isEmpty() ? null : result.toArray(new Uri[0]));
    }

    @Override protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent);
        if (code == PICK) finishPicker(result == RESULT_OK, intent);
        if (code == DeviceActions.EXPORT) {
            if (result == RESULT_OK && intent != null) actions.writeTo(intent.getData());
            else actions.cancel();
        }
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    @Override public void onBackPressed() { handleBack(); }

    private void handleBack() {
        web.evaluateJavascript("document.querySelector('dialog[open]') ? 3 : document.querySelector('[role=dialog]') ? 1 : "
            + "document.querySelector('.sidebar.open,[data-vision]') ? 2 : 0", value -> {
            if (isDestroyed() || isFinishing()) return;
            if ("3".equals(value)) {
                web.evaluateJavascript("document.querySelector('dialog[open]')?.dispatchEvent(new Event('cancel'))", null);
            } else if ("1".equals(value)) {
                new AlertDialog.Builder(this).setTitle("Fechar janela?")
                    .setMessage("Os dados ainda não salvos podem ser perdidos.")
                    .setNegativeButton("Continuar", null)
                    .setPositiveButton("Fechar", (dialog, which) -> escape()).show();
            } else if ("2".equals(value)) escape();
            else if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    private void escape() {
        web.evaluateJavascript("document.dispatchEvent(new KeyboardEvent('keydown',"
            + "{key:'Escape',bubbles:true}))", null);
    }

    @Override protected void onDestroy() {
        visible = false;
        vision.stop();
        finishCamera(false);
        finishLocation(false);
        if (chooser != null) finishPicker(false, null);
        actions.cancel();
        web.removeJavascriptInterface("MannyAndroid");
        ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        for (Uri photo : photos) PhotoProvider.remove(this, photo);
        super.onDestroy();
    }
}
