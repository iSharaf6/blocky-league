package com.calynx.blockyleague;

import android.content.BroadcastReceiver;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.os.Build;
import android.os.PowerManager;
import android.util.AtomicFile;
import android.webkit.JavascriptInterface;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Battery saver, heat and memory for src/platform/device.ts, the same calls as the iPhone's (GameCenterPlugin.swift
 * DeviceStatePlugin): get() and the 'power' event answer { lowPower, thermal: 0 nominal ... 3 critical }, 'memory' is
 * the system asking for some back. kick() has nothing to do here: Android's web view keeps the screen's own pace.
 */
@CapacitorPlugin(name = "DeviceState")
public class DeviceStatePlugin extends Plugin {

    private BroadcastReceiver saver;
    /** (A PowerManager.OnThermalStatusChangedListener: Android 10 and up, so its class is never named on older ones.) */
    private Object heat;

    private final ComponentCallbacks2 memory = new ComponentCallbacks2() {
        @Override
        public void onTrimMemory(int level) {
            // (Hidden is every trip home: only a real shortage counts.)
            if (level != ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) notifyListeners("memory", new JSObject());
        }

        @Override
        public void onConfigurationChanged(Configuration config) {}

        @Override
        public void onLowMemory() {
            notifyListeners("memory", new JSObject());
        }
    };

    /**
     * window.BlockyDisk for src/platform/disk.ts: one text file of the app's own, whole or not at all (AtomicFile), and
     * on the disk before write() answers. The web view's localStorage can be a minute behind when Android takes the app.
     */
    private static final class Disk {

        private final AtomicFile file;

        Disk(Context context) {
            file = new AtomicFile(new File(context.getFilesDir(), "save.json"));
        }

        @JavascriptInterface
        public synchronized String read() {
            try {
                return new String(file.readFully(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                return "";
            }
        }

        @JavascriptInterface
        public synchronized boolean write(String text) {
            if (text == null || text.isEmpty()) return false;
            FileOutputStream out = null;
            try {
                out = file.startWrite();
                out.write(text.getBytes(StandardCharsets.UTF_8));
                file.finishWrite(out);
                return true;
            } catch (IOException e) {
                if (out != null) file.failWrite(out);
                return false;
            }
        }
    }

    private PowerManager power() {
        return (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
    }

    @Override
    public void load() {
        // (Plugins load before the page does, so the game finds its file as it starts.)
        getBridge().getWebView().addJavascriptInterface(new Disk(getContext()), "BlockyDisk");
        saver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                notifyListeners("power", state());
            }
        };
        ContextCompat.registerReceiver(
            getContext(),
            saver,
            new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED
        );
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            PowerManager.OnThermalStatusChangedListener listener = (status) -> notifyListeners("power", state());
            heat = listener;
            power().addThermalStatusListener(listener);
        }
        getContext().registerComponentCallbacks(memory);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        notifyListeners("power", state());
    }

    @Override
    protected void handleOnDestroy() {
        if (saver != null) getContext().unregisterReceiver(saver);
        saver = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && heat != null) {
            power().removeThermalStatusListener((PowerManager.OnThermalStatusChangedListener) heat);
        }
        heat = null;
        getContext().unregisterComponentCallbacks(memory);
        super.handleOnDestroy();
    }

    private JSObject state() {
        PowerManager pm = power();
        int level = 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int status = pm.getCurrentThermalStatus();
            if (status >= PowerManager.THERMAL_STATUS_CRITICAL) level = 3;
            else if (status >= PowerManager.THERMAL_STATUS_SEVERE) level = 2;
            else if (status >= PowerManager.THERMAL_STATUS_MODERATE) level = 1;
        }
        JSObject o = new JSObject();
        o.put("lowPower", pm.isPowerSaveMode());
        o.put("thermal", level);
        return o;
    }

    @PluginMethod
    public void get(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void kick(PluginCall call) {
        call.resolve();
    }
}
