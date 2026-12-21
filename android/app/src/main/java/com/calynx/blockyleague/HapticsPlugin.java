package com.calynx.blockyleague;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Haptics for src/platform/haptics.ts, the same calls as the iPhone's (GameCenterPlugin.swift HapticsPlugin), which
 * picks them, throttles them and honours Settings, VIBRATION. Each is one waveform: lengths (ms) and strengths (0 to
 * 255) in turn. A phone whose motor has one strength only plays the same rhythm at that.
 */
@CapacitorPlugin(name = "Haptics")
public class HapticsPlugin extends Plugin {

    private Vibrator motor() {
        return (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
    }

    private void play(long[] ms, int[] level) {
        Vibrator v = motor();
        if (v == null || !v.hasVibrator()) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes game = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build();
                v.vibrate(VibrationEffect.createWaveform(ms, level, -1), game);
                return;
            }
            // (Before Android 8 a pattern is off, on, off, on: gaps are the entries with no strength.)
            long[] pattern = new long[ms.length + 1];
            int n = 0;
            long gap = 0;
            boolean on = false;
            for (int i = 0; i < ms.length; i++) {
                boolean buzz = level[i] > 0;
                if (buzz) {
                    if (!on) {
                        pattern[n++] = gap;
                        pattern[n++] = 0;
                    }
                    pattern[n - 1] += ms[i];
                    gap = 0;
                } else gap += ms[i];
                on = buzz;
            }
            long[] out = new long[n];
            System.arraycopy(pattern, 0, out, 0, n);
            if (n > 0) v.vibrate(out, -1);
        } catch (RuntimeException e) {
            // (A phone maker's own motor service refusing a pattern is never worth a crash.)
        }
    }

    @PluginMethod
    public void impact(PluginCall call) {
        String style = call.getString("style", "light");
        double strength = Math.max(0, Math.min(1, call.getDouble("intensity", 1.0)));
        int count = Math.max(1, Math.min(3, call.getInt("count", 1)));
        long apart = Math.round(Math.max(50, Math.min(400, call.getDouble("apart", 110.0))));
        long buzz = Math.round(Math.max(0, Math.min(200, call.getDouble("duration", 0.0))));
        long tap;
        int level;
        switch (style == null ? "light" : style) {
            case "heavy":
                tap = 34;
                level = 255;
                break;
            case "medium":
                tap = 22;
                level = 190;
                break;
            case "rigid":
                tap = 12;
                level = 255;
                break;
            case "soft":
                tap = 26;
                level = 100;
                break;
            default:
                tap = 16;
                level = 130;
        }
        int hit = (int) Math.max(1, Math.round(level * (0.55 + 0.45 * strength)));
        call.resolve();
        if (buzz > 0) {
            play(new long[] { tap, Math.max(1, buzz - tap) }, new int[] { hit, Math.max(1, (int) (hit * 0.7)) });
            return;
        }
        long[] ms = new long[count * 2 - 1];
        int[] on = new int[count * 2 - 1];
        for (int i = 0; i < ms.length; i++) {
            ms[i] = i % 2 == 0 ? tap : Math.max(10, apart - tap);
            on[i] = i % 2 == 0 ? hit : 0;
        }
        play(ms, on);
    }

    @PluginMethod
    public void pattern(PluginCall call) {
        String name = call.getString("name", "");
        call.resolve();
        switch (name == null ? "" : name) {
            case "goal":
                // A rumble rising through four thumps into a heavy double.
                play(
                    new long[] { 30, 130, 30, 130, 30, 110, 30, 130, 45, 85, 130 },
                    new int[] { 150, 60, 180, 85, 210, 115, 255, 150, 255, 0, 255 }
                );
                break;
            case "win":
                play(new long[] { 26, 114, 26, 114, 30, 170, 170, 150 }, new int[] { 180, 0, 215, 0, 255, 200, 130, 60 });
                break;
            case "super":
                play(new long[] { 80, 80, 45, 95, 60, 30 }, new int[] { 70, 170, 255, 120, 0, 220 });
                break;
            case "post":
                play(new long[] { 14, 76, 12, 130 }, new int[] { 255, 150, 200, 60 });
                break;
            case "whistle":
                play(new long[] { 90, 60, 90, 80, 340 }, new int[] { 170, 0, 170, 0, 210 });
                break;
            case "sub":
                play(new long[] { 16, 94, 24, 50 }, new int[] { 170, 0, 230, 110 });
                break;
            default:
                // (Conceded: low, and sinking away.)
                play(new long[] { 90, 100, 110 }, new int[] { 170, 100, 45 });
        }
    }

    @PluginMethod
    public void selection(PluginCall call) {
        call.resolve();
        play(new long[] { 12 }, new int[] { 110 });
    }

    @PluginMethod
    public void notify(PluginCall call) {
        String type = call.getString("type", "success");
        call.resolve();
        if ("error".equals(type)) play(new long[] { 30, 70, 30, 70, 30 }, new int[] { 230, 0, 230, 0, 230 });
        else if ("warning".equals(type)) play(new long[] { 30, 130, 24 }, new int[] { 220, 0, 160 });
        else play(new long[] { 20, 100, 28, 70 }, new int[] { 180, 0, 255, 130 });
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        call.resolve();
    }
}
