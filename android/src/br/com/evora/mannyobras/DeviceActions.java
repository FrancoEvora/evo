package br.com.evora.mannyobras;

import android.content.Intent;
import android.net.Uri;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** No arbitrary file/path access. Every export requires the Android destination picker. */
public final class DeviceActions {
    static final int EXPORT = 202;
    private final MainActivity activity;
    private final WebView web;
    private final VisionSensors vision;
    private File pending;

    DeviceActions(MainActivity activity, WebView web, VisionSensors vision) {
        this.activity = activity;
        this.web = web;
        this.vision = vision;
    }

    @JavascriptInterface public String visionLocationPrecision() {
        return activity.locationPrecision();
    }

    @JavascriptInterface public void visionSensors(boolean enable) {
        activity.runOnUiThread(() -> {
            if (enable) vision.start();
            else vision.stop();
        });
    }

    @JavascriptInterface public double visionFov(int width, int height) {
        return vision.horizontalFov(width, height);
    }

    @JavascriptInterface public String visionDeclination(double latitude, double longitude) {
        return VisionSensors.declination(latitude, longitude);
    }

    private void message(String text) {
        activity.runOnUiThread(() -> {
            if (!activity.isDestroyed()) Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
        });
    }

    @JavascriptInterface public void saveFile(String name, String mime, String data) {
        // Android executes the bridge on a background thread. Decode in small
        // independent groups of 4 characters and keep the result in private cache.
        if (data == null || data.length() > 75 * 1024 * 1024) {
            message("Use a versão web para baixar este arquivo grande.");
            return;
        }
        File target = null;
        try {
            target = File.createTempFile("manny-export-", ".tmp", activity.getCacheDir());
            try (OutputStream out = new FileOutputStream(target)) {
                final int chunk = 64 * 1024;
                for (int i = 0; i < data.length(); i += chunk) {
                    out.write(Base64.decode(data.substring(i, Math.min(data.length(), i+chunk)), Base64.NO_WRAP));
                }
            }
            File ready = target;
            activity.runOnUiThread(() -> chooseDestination(ready, name, mime));
        } catch (IOException | IllegalArgumentException e) {
            if (target != null) target.delete();
            message("Não foi possível preparar o arquivo para salvar.");
        }
    }

    private void chooseDestination(File file, String name, String mime) {
        if (activity.isDestroyed() || activity.isFinishing() || pending != null) {
            file.delete();
            if (pending != null) message("Termine de salvar o arquivo anterior.");
            return;
        }
        pending = file;
        if (mime == null || !mime.matches("[A-Za-z0-9.-]+/[A-Za-z0-9.+_-]+")) mime = "application/octet-stream";
        String title = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cc}\\p{Cf}]", "_").trim();
        if (title.isEmpty() || title.startsWith(".")) title = "Manny-" + title;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, title);
        try {
            activity.startActivityForResult(create, EXPORT);
        } catch (RuntimeException e) {
            cancel();
            message("Nenhum gerenciador de arquivos disponível.");
        }
    }

    void cancel() {
        if (pending != null) pending.delete();
        pending = null;
    }

    void writeTo(Uri destination) {
        if (pending == null) return;
        File file = pending;
        pending = null;
        if (!MainActivity.isExternalDocument(destination)) {
            file.delete();
            message("Destino de arquivo inválido.");
            return;
        }
        new Thread(() -> {
            try (FileInputStream input = new FileInputStream(file);
                    OutputStream output = activity.getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException();
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) >= 0) output.write(buffer, 0, count);
            } catch (IOException | RuntimeException ex) {
                message("Falha ao salvar o arquivo. Escolha outra pasta e tente novamente.");
                return;
            } finally {
                file.delete();
            }
            message("Arquivo salvo.");
        }, "manny-export").start();
    }

    @JavascriptInterface public void printDocument() {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            try {
                PrintManager printer = activity.getSystemService(PrintManager.class);
                String title = "Manny Obras";
                printer.print(title, web.createPrintDocumentAdapter(title), null);
            } catch (RuntimeException ex) {
                message("Impressão indisponível neste dispositivo.");
            }
        });
    }
}
