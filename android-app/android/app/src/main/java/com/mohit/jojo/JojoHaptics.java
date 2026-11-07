package com.mohit.jojo;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Small haptic taps for the web UI: tap, step (faint detent), heavy (hold), confirm (double). */
@CapacitorPlugin(name = "JojoHaptics")
public class JojoHaptics extends Plugin {

    private Vibrator vib() {
        Context c = getContext();
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager m = (VibratorManager) c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return m == null ? null : m.getDefaultVibrator();
        }
        return (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
    }

    @PluginMethod
    public void tick(PluginCall call) {
        String type = call.getString("type", "tap");
        try {
            Vibrator v = vib();
            if (v != null && v.hasVibrator()) {
                VibrationEffect e;
                switch (type) {
                    case "confirm":
                        e = VibrationEffect.createWaveform(new long[]{0, 14, 70, 14}, new int[]{0, 200, 0, 255}, -1);
                        break;
                    case "heavy":
                        e = Build.VERSION.SDK_INT >= 29 ? VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
                                : VibrationEffect.createOneShot(26, 255);
                        break;
                    case "step":
                        e = Build.VERSION.SDK_INT >= 29 ? VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                                : VibrationEffect.createOneShot(8, 90);
                        break;
                    default:
                        e = Build.VERSION.SDK_INT >= 29 ? VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                                : VibrationEffect.createOneShot(14, 160);
                }
                v.vibrate(e);
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }
}
