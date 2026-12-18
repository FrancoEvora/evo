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
    private final float[] gravity = new float[3], magnetic = new float[3];
    private Sensor active;
    private Sensor compass;
    private long gravityTime, magneticTime;
    private int magneticAccuracy;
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
        // GPS needs a north reference. A game vector is relative even if the
        // system also exposes an independent geomagnetic rotation sensor.
        active = listen(Sensor.TYPE_ROTATION_VECTOR);
        if (active == null) active = listen(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
        if (active != null) return;
        // Some devices expose the magnetic field and gravity separately.
        compass = listen(Sensor.TYPE_MAGNETIC_FIELD);
        if (compass != null) {
            active = listen(Sensor.TYPE_GRAVITY);
            if (active == null) active = listen(Sensor.TYPE_ACCELEROMETER);
            if (active != null) return;
            sensors.unregisterListener(this, compass);
            compass = null;
        }
        // A relative pose still supports rotation after control-point alignment.
        active = listen(Sensor.TYPE_GAME_ROTATION_VECTOR);
    }

    private Sensor listen(int type) {
        try {
            Sensor sensor = sensors.getDefaultSensor(type);
            if (sensor != null && sensors.registerListener(this, sensor, SensorManager.SENSOR_DELAY_GAME)) return sensor;
        } catch (RuntimeException ignored) {
            // Continue to the next source when this device cannot register it.
        }
        return null;
    }

    void stop() {
        if (active != null) sensors.unregisterListener(this);
        active = null;
        compass = null;
        gravityTime = magneticTime = 0;
        magneticAccuracy = 0;
        session++;
        lastSent = 0;
        sending = false;
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    private static final long MAX_AGE = 500_000_000L;

    // Low-pass the raw pair to smooth out small hand movements. Never combine
    // readings across sessions, or reuse a stale compass while tilting.
    private static void smooth(float[] result, SensorEvent event, long previous) {
        long gap = event.timestamp - previous;
        float alpha = previous == 0 || gap <= 0 || gap > MAX_AGE
                ? 1f : gap / (45_000_000f + gap);
        for (int i = 0; i < 3; i++) result[i] += alpha * (event.values[i] - result[i]);
    }

    @Override public void onSensorChanged(SensorEvent event) {
        // At most one in-flight sample. Do not queue stale poses on slower tablets.
        long now = SystemClock.elapsedRealtimeNanos();
        if (active == null || (event.sensor != active && event.sensor != compass)
                || now - event.timestamp > MAX_AGE || event.values.length < 3) return;
        if (compass != null) {
            for (int i = 0; i < 3; i++) if (!Float.isFinite(event.values[i])) return;
            if (event.sensor == compass) {
                smooth(magnetic, event, magneticTime);
                magneticTime = event.timestamp;
                magneticAccuracy = event.accuracy;
            } else {
                smooth(gravity, event, gravityTime);
                gravityTime = event.timestamp;
            }
            if (gravityTime == 0 || magneticTime == 0 || now - Math.min(gravityTime, magneticTime) > MAX_AGE) return;
        }
        if (sending || now - lastSent < 33_333_333L) return;
        if (compass != null) {
            if (!SensorManager.getRotationMatrix(device, null, gravity, magnetic)) return;
        } else {
            SensorManager.getRotationMatrixFromVector(device, event.values);
        }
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
        int accuracy = compass == null ? event.accuracy : magneticAccuracy;
        float error = compass == null && event.values.length > 4 ? event.values[4] : -1;
        String heading = absolute && Float.isFinite(error) && error >= 0
            ? Double.toString(Math.toDegrees(error)) : "null";
        // The columns of the remapped matrix are the right, up and outward
        // screen axes in ENU. The rear lens looks along negative screen Z.
        String detail = "{right:" + column(0, 1) + ",up:" + column(1, 1)
            + ",forward:" + column(2, -1) + ",accuracy:" + Math.max(0, Math.min(3, accuracy))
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
