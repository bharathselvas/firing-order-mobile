package io.github.bharathselvas.firingorder;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.hardware.input.InputManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.view.DisplayCutout;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Shows the screens (the same pages as the website) and lets them drive the native engine. */
public class MainActivity extends Activity implements InputManager.InputDeviceListener {
    static { System.loadLibrary("firingorder"); }

    private static native boolean nativeStart(int engine);
    private static native void nativeLoad(int engine);
    private static native void nativePlay(boolean on);
    private static native void nativePedals(double gas, double brake, double clutch);
    private static native void nativeCommand(int id, double value);
    private static native String nativeRead();
    private static native boolean nativeRecord(String path);      // null stops

    private final ExecutorService builder = Executors.newSingleThreadExecutor();   // building an engine takes a moment
    private WebView web;
    private AudioFocusRequest focus;
    private File take;
    private float cutoutLeft, cutoutRight;

    /* controller state, in the browser's standard layout */
    private volatile String padName;
    private int padId = -1, padButtons, padHat, padTapped;
    private float padGas, padBrake, padX, padY;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);                                     // the layout sizes itself to the screen
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public void onPageFinished(WebView v, String url) { sendCutout(); }
        });
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            DisplayCutout c = insets.getDisplayCutout();
            float density = getResources().getDisplayMetrics().density;
            cutoutLeft = c == null ? 0 : c.getSafeInsetLeft() / density;
            cutoutRight = c == null ? 0 : c.getSafeInsetRight() / density;
            sendCutout();
            return insets;
        });
        setContentView(web);
        // Android 16 no longer calls onBackPressed(); it asks here instead.
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        web.loadUrl("file:///android_asset/www/index.html");

        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build())
                .setOnAudioFocusChangeListener(change -> nativePlay(change == AudioManager.AUDIOFOCUS_GAIN))
                .build();
        ((InputManager) getSystemService(Context.INPUT_SERVICE)).registerInputDeviceListener(this, null);
    }

    private void sendCutout() {
        web.evaluateJavascript(String.format(Locale.ROOT,
                "var r=document.documentElement;if(r){r.style.setProperty('--sl','%.0fpx');r.style.setProperty('--sr','%.0fpx')}",
                cutoutLeft, cutoutRight), null);
    }

    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.hide(WindowInsets.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) hideBars(); }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        ((AudioManager) getSystemService(Context.AUDIO_SERVICE)).requestAudioFocus(focus);
        nativePlay(true);
    }

    @Override
    protected void onPause() {
        nativePlay(false);                                       // no engine noise from a pocket
        ((AudioManager) getSystemService(Context.AUDIO_SERVICE)).abandonAudioFocusRequest(focus);
        web.onPause();
        super.onPause();
    }

    /** Leaves a menu, then the drive screen; on the start screen it closes the app. */
    private void goBack() {
        web.evaluateJavascript("window.appBack ? appBack() : false", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { goBack(); }                      // Android 12 and older

    /* ---- game controllers ---- */
    private static boolean fromPad(int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private static int padIndex(int key) {
        switch (key) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0;
            case KeyEvent.KEYCODE_BUTTON_B: return 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 2;
            case KeyEvent.KEYCODE_BUTTON_Y: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 6;
            case KeyEvent.KEYCODE_BUTTON_R2: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 8;
            case KeyEvent.KEYCODE_BUTTON_START: return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16;
            default: return -1;
        }
    }

    private void seen(InputDevice device) {
        if (device != null) { padId = device.getId(); padName = device.getName(); }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int i = padIndex(e.getKeyCode());
        if (i < 0 || !fromPad(e.getSource())) return super.dispatchKeyEvent(e);
        seen(e.getDevice());
        synchronized (this) {
            if (e.getAction() == KeyEvent.ACTION_DOWN) { padButtons |= 1 << i; padTapped |= 1 << i; }   // kept until read
            else padButtons &= ~(1 << i);
        }
        return true;                                             // or Android turns B into "back"
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (!fromPad(e.getSource()) || e.getActionMasked() != MotionEvent.ACTION_MOVE) return super.dispatchGenericMotionEvent(e);
        seen(e.getDevice());
        synchronized (this) {
            padGas = Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS));
            padBrake = Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE));
            padX = e.getAxisValue(MotionEvent.AXIS_X);
            padY = e.getAxisValue(MotionEvent.AXIS_Y);
            float hx = e.getAxisValue(MotionEvent.AXIS_HAT_X), hy = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
            padHat = (hy < -.5f ? 1 << 12 : 0) | (hy > .5f ? 1 << 13 : 0) | (hx < -.5f ? 1 << 14 : 0) | (hx > .5f ? 1 << 15 : 0);
        }
        return true;
    }

    @Override public void onInputDeviceAdded(int id) { }
    @Override public void onInputDeviceChanged(int id) { }
    @Override public void onInputDeviceRemoved(int id) {
        if (id != padId) return;
        synchronized (this) { padName = null; padButtons = padHat = 0; padGas = padBrake = padX = padY = 0; }
    }

    /* ---- what the pages can call, as window.Native ---- */
    private class Bridge {
        @JavascriptInterface public boolean start(int engine) { return nativeStart(engine); }
        @JavascriptInterface public void load(int engine) { builder.execute(() -> nativeLoad(engine)); }
        @JavascriptInterface public void pedals(double gas, double brake, double clutch) { nativePedals(gas, brake, clutch); }
        @JavascriptInterface public void command(int id, double value) { nativeCommand(id, value); }
        @JavascriptInterface public String read() { return nativeRead(); }

        @JavascriptInterface public String pad() {
            synchronized (MainActivity.this) {
                if (padName == null) return null;
                String s = (padButtons | padHat | padTapped) + "," + padGas + "," + padBrake + "," + padX + "," + padY + "," + padName;
                padTapped = 0;
                return s;
            }
        }

        @JavascriptInterface public String record(boolean on) {
            if (on) {
                take = new File(getCacheDir(), "take.wav");
                return nativeRecord(take.getPath()) ? "Recording" : "Could not start recording";
            }
            nativeRecord(null);
            return saveTake();
        }

        @JavascriptInterface @SuppressWarnings("deprecation") public void vibrate(int ms) {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createOneShot(Math.max(1, Math.min(ms, 500)), VibrationEffect.DEFAULT_AMPLITUDE));
        }

        @JavascriptInterface @SuppressWarnings("deprecation") public void rumble(double strength, int ms) {
            InputDevice d = InputDevice.getDevice(padId);
            if (d == null || !d.getVibrator().hasVibrator()) return;
            int level = (int) Math.max(1, Math.min(255, strength * 255));
            d.getVibrator().vibrate(VibrationEffect.createOneShot(Math.max(1, Math.min(ms, 500)), level));
        }

        @JavascriptInterface public void awake(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    /** Copies the recording where the user can find it. */
    private String saveTake() {
        if (take == null || !take.exists()) return "Nothing was recorded";
        String name = "firing-order-" + System.currentTimeMillis() + ".wav";
        try (InputStream in = new FileInputStream(take)) {
            OutputStream out;
            String where;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "audio/wav");
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                out = getContentResolver().openOutputStream(uri);
                where = "Downloads";
            } else {
                out = new java.io.FileOutputStream(new File(getExternalFilesDir(null), name));
                where = "the app's folder";
            }
            try (OutputStream o = out) {
                byte[] buffer = new byte[65536];
                for (int n; (n = in.read(buffer)) > 0;) o.write(buffer, 0, n);
            }
            return "Saved to " + where + ": " + name;
        } catch (Exception e) {
            return "Could not save the recording";
        }
    }
}
