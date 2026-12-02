package com.mohit.jojo;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Shown when a device status widget is added: pick the device it reports on. Devices that are not lights (geyser, plugs) come first. */
public class StatusConfigActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setResult(RESULT_CANCELED);
        final int wid = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (wid == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }
        new Thread(() -> {
            Snap snap = new Snap();
            try { snap.devices = new HubClient(getApplicationContext()).devicesJson(); } catch (Exception ignored) { /* built-in list below */ }
            runOnUiThread(() -> show(wid, snap));
        }).start();
    }

    private void show(final int wid, Snap snap) {
        if (isFinishing()) return;
        final List<String> ids = new ArrayList<>(), names = new ArrayList<>();
        for (int pass = 0; pass < 2; pass++) {
            for (int i = 0; i < snap.devices.length(); i++) {
                JSONObject d = snap.devices.optJSONObject(i);
                if (d == null) continue;
                boolean tuya = "tuya".equals(d.optString("type"));
                if ((pass == 0) == tuya) { ids.add(d.optString("id")); names.add(d.optString("name")); }
            }
        }
        if (ids.isEmpty()) for (int i = 0; i < Devices.IDS.length; i++) { ids.add(Devices.IDS[i]); names.add(Devices.NAMES[i]); }
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.choose_device)
            .setItems(names.toArray(new String[0]), (d, which) -> {
                getSharedPreferences(StatusWidgetProvider.PREFS, MODE_PRIVATE).edit()
                    .putString("sdev_" + wid, ids.get(which)).putString("sname_" + wid, names.get(which)).apply();
                StatusWidgetProvider.render(this, AppWidgetManager.getInstance(this), wid, null);
                WidgetRefresher.async(this);
                setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wid));
                finish();
            })
            .setOnCancelListener(d -> finish())
            .show();
    }
}
