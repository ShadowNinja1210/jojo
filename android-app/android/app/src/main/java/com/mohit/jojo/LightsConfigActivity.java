package com.mohit.jojo;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Shown when a Jojo lights widget is added (or reconfigured): choose the rooms and lights it switches. */
public class LightsConfigActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setResult(RESULT_CANCELED);
        final int wid = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (wid == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }
        new Thread(() -> {
            Snap snap = new Snap();
            try { snap.devices = new HubClient(getApplicationContext()).devicesJson(); } catch (Exception ignored) { /* use the built-in names */ }
            runOnUiThread(() -> show(wid, snap));
        }).start();
    }

    private void show(final int wid, Snap snap) {
        if (isFinishing()) return;
        // rooms first, then single lights (never the geyser)
        final Map<String, String> items = new LinkedHashMap<>();
        for (Devices.Room r : Devices.rooms(this)) items.put("room:" + r.id, r.name + " (room)");
        if (snap.devices.length() > 0) {
            for (int i = 0; i < snap.devices.length(); i++) {
                org.json.JSONObject d = snap.devices.optJSONObject(i);
                if (d != null && !"tuya".equals(d.optString("type"))) items.put("dev:" + d.optString("id"), d.optString("name"));
            }
        } else {
            for (int i = 0; i < Devices.IDS.length; i++) items.put("dev:" + Devices.IDS[i], Devices.NAMES[i]);
        }
        final String[] keys = items.keySet().toArray(new String[0]);
        final String[] names = items.values().toArray(new String[0]);
        final boolean[] checked = new boolean[keys.length];
        List<String> current = LightsWidgetProvider.selection(this, wid);
        for (int i = 0; i < keys.length; i++) checked[i] = current.contains(keys[i]);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.choose_lights)
            .setMultiChoiceItems(names, checked, (d, which, isChecked) -> checked[which] = isChecked)
            .setPositiveButton(R.string.done, (d, w) -> {
                List<String> picked = new ArrayList<>();
                for (int i = 0; i < keys.length && picked.size() < 4; i++) if (checked[i]) picked.add(keys[i]); // the widget has four switches
                getSharedPreferences(LightsWidgetProvider.PREFS, MODE_PRIVATE).edit().putString("sel_" + wid, android.text.TextUtils.join(",", picked)).apply();
                LightsWidgetProvider.render(this, AppWidgetManager.getInstance(this), wid, null);
                WidgetRefresher.async(this);
                setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wid));
                finish();
            })
            .setNegativeButton(android.R.string.cancel, (d, w) -> finish())
            .setOnCancelListener(d -> finish())
            .show();
    }
}
