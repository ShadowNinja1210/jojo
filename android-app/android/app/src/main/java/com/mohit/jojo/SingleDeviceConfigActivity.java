package com.mohit.jojo;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;

import java.util.LinkedHashMap;
import java.util.Map;

/** Shown when the single-device widget is added: pick which device it switches. Lists the hub's devices, or a built-in list if the hub is unreachable. */
public class SingleDeviceConfigActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setResult(RESULT_CANCELED);
        final int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }
        new Thread(() -> {
            Map<String, String> devices = new LinkedHashMap<>();
            try { devices.putAll(new HubClient(getApplicationContext()).deviceNames()); } catch (Exception ignored) { /* use the fallback */ }
            if (devices.isEmpty()) for (int i = 0; i < Devices.IDS.length; i++) devices.put(Devices.IDS[i], Devices.NAMES[i]);
            runOnUiThread(() -> show(id, devices));
        }).start();
    }

    private void show(final int widgetId, Map<String, String> devices) {
        if (isFinishing()) return;
        final String[] ids = devices.keySet().toArray(new String[0]);
        final String[] names = devices.values().toArray(new String[0]);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.choose_device)
            .setItems(names, (d, which) -> {
                getSharedPreferences(SingleDeviceWidgetProvider.PREFS, MODE_PRIVATE).edit()
                    .putString("dev_" + widgetId, ids[which]).putString("name_" + widgetId, names[which]).apply();
                SingleDeviceWidgetProvider.update(this, AppWidgetManager.getInstance(this), widgetId);
                setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
                finish();
            })
            .setOnCancelListener(d -> finish())
            .show();
    }
}
