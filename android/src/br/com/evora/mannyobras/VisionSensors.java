package br.com.evora.mannyobras;

import android.graphics.Rect;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.os.SystemClock;
import android.util.Size;
import android.util.SizeF;
import android.view.Surface;
import android.webkit.WebView;

/** Foreground orientation of the rear camera, expressed in screen axes.
 * No photographs, locations or sensor readings are written by this bridge. */
final class VisionSensors implements SensorEventListener {
    private final MainActivity activity;
    private final WebView web;
    private final SensorManager sensors;
    private final float[] device = new float[9];
    private final float[] screen = new float[9];
    private Sensor active;
    private long lastSent;
    private boolean sending;
    private int session;

    VisionSensors(MainActivity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        sensors = activity.getSystemService(SensorManager.class);
    }

    void start() {
        if (active != null || sensors == null || !activity.cameraAvailable()
                || activity.isFinishing() || activity.isDestroyed()
                || !BundledApp.bundledDocument(web.getUrl())) return;
        // A game rotation vector stays useful after control-point calibration
        // but has no magnetic north. Never describe it as a compass.
        for (int type : new int[] {Sensor.TYPE_ROTATION_VECTOR, Sensor.TYPE_GAME_ROTATION_VECTOR,
                Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR}) {
            try {
                Sensor sensor = sensors.getDefaultSensor(type);
                if (sensor != null && sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)) {
                    active = sensor;
                    return;
                }
            } catch (RuntimeException ignored) {
                // Continue to the next available source on devices with limited sensors.
            }
        }
    }

    void stop() {
        if (active != null) sensors.unregisterListener(this);
        active = null;
        session++;
        lastSent = 0;
        sending = false;
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override public void onSensorChanged(SensorEvent event) {
        // At most one in-flight sample. Do not queue stale poses on slower tablets.
        long now = SystemClock.elapsedRealtimeNanos();
        if (event.sensor != active || sending || now - lastSent < 33_333_333L
                || now - event.timestamp > 500_000_000L || event.values.length < 3) return;
        SensorManager.getRotationMatrixFromVector(device, event.values);
        for (float value : device) if (!Float.isFinite(value)) return;
        int rotation = activity.getWindowManager().getDefaultDisplay().getRotation();
        int x = SensorManager.AXIS_X, y = SensorManager.AXIS_Y;
        switch (rotation) {
            case Surface.ROTATION_90:
                x = SensorManager.AXIS_Y;
                y = SensorManager.AXIS_MINUS_X;
                break;
            case Surface.ROTATION_180:
                x = SensorManager.AXIS_MINUS_X;
                y = SensorManager.AXIS_MINUS_Y;
                break;
            case Surface.ROTATION_270:
                x = SensorManager.AXIS_MINUS_Y;
                y = SensorManager.AXIS_X;
                break;
        }
        if (!SensorManager.remapCoordinateSystem(device, x, y, screen)) return;
        boolean absolute = active.getType() != Sensor.TYPE_GAME_ROTATION_VECTOR;
        float error = event.values.length > 4 ? event.values[4] : -1;
        String heading = absolute && Float.isFinite(error) && error >= 0
            ? Double.toString(Math.toDegrees(error)) : "null";
        // The columns of the remapped matrix are the right, up and outward
        // screen axes in ENU. The rear lens looks along negative screen Z.
        String detail = "{right:" + column(0, 1) + ",up:" + column(1, 1)
            + ",forward:" + column(2, -1) + ",accuracy:" + Math.max(0, Math.min(3, event.accuracy))
            + ",absolute:" + absolute + ",headingAccuracy:" + heading + "}";
        int current = session;
        lastSent = now;
        sending = true;
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('manny-orientation',{detail:"
            + detail + "}))", ignored -> { if (current == session) sending = false; });
    }

    private String column(int i, int sign) {
        return "[" + screen[i] * sign + "," + screen[i+3] * sign + "," + screen[i+6] * sign + "]";
    }

    // Calculated from a coordinate supplied by the page. No location lookup.
    static String declination(double latitude, double longitude) {
        if (!Double.isFinite(latitude) || !Double.isFinite(longitude)
                || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return "";
        try {
            GeomagneticField field = new GeomagneticField((float) latitude, (float) longitude,
                0, System.currentTimeMillis());
            float degrees = field.getDeclination();
            return Float.isFinite(degrees) ? Float.toString(degrees) : "";
        } catch (RuntimeException e) {
            return "";
        }
    }

    // Estimate from the default rear sensor. The browser can select another
    // lens or crop for stabilization. This value is not a camera calibration.
    double horizontalFov(int width, int height) {
        if (!activity.cameraAvailable() || width < 1 || height < 1) return 0;
        try {
            CameraManager manager = activity.getSystemService(CameraManager.class);
            if (manager == null) return 0;
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics c = manager.getCameraCharacteristics(id);
                if (!Integer.valueOf(CameraCharacteristics.LENS_FACING_BACK).equals(
                        c.get(CameraCharacteristics.LENS_FACING))) continue;
                SizeF sensor = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
                float[] focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
                if (sensor == null || focal == null || focal.length == 0 || focal[0] <= 0) return 0;
                double w = sensor.getWidth(), h = sensor.getHeight();
                Rect activeArea = c.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
                Size total = c.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE);
                if (activeArea != null && total != null && total.getWidth() > 0 && total.getHeight() > 0) {
                    w *= (double) activeArea.width() / total.getWidth();
                    h *= (double) activeArea.height() / total.getHeight();
                }
                // videoWidth/videoHeight express the actual frame before CSS fitting.
                double wide = Math.max(w, h), narrow = Math.min(w, h);
                double horizontal = width >= height ? wide : narrow;
                double vertical = width >= height ? narrow : wide;
                double used = Math.min(horizontal, vertical * width / height);
                double angle = Math.toDegrees(2 * Math.atan2(used * .5, focal[0]));
                return angle > 0 && angle < 180 ? angle : 0;
            }
        } catch (CameraAccessException | RuntimeException ignored) {
            // Manual field-of-view entry remains available without metadata.
        }
        return 0;
    }
}
