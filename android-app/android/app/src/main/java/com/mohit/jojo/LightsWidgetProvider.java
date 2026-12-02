package com.mohit.jojo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;
import android.widget.Toast;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * All on, all off and up to four switches, for the rooms and lights chosen when the widget was added
 * (or every room, if none were chosen). Buttons show the live state and taps call the hub directly.
 */
public class LightsWidgetProvider extends AppWidgetProvider {
    static final String ACTION = "com.mohit.jojo.LIGHTS";
    static final String EXTRA_CMD = "cmd";
    static final String PREFS = "jojo_widgets";
    private static final int[] SLOTS = { R.id.btnSel0, R.id.btnSel1, R.id.btnSel2, R.id.btnSel3 };

    /** What the widget controls: "room:<id>" and "dev:<id>" items, saved by LightsConfigActivity. */
    static List<String> selection(Context c, int widgetId) {
        String saved = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("sel_" + widgetId, "");
        List<String> out = new ArrayList<>();
        if (!saved.isEmpty()) { for (String s : saved.split(",")) if (!s.isEmpty()) out.add(s); }
        if (out.isEmpty()) for (Devices.Room r : Devices.rooms(c)) out.add("room:" + r.id);
        return out;
    }

    static boolean anyOn(Snap snap, List<String> ids) {
        for (String id : ids) if (snap.on(id)) return true;
        return false;
    }

    static void render(Context c, AppWidgetManager m, int id, Snap snap) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_lights);
        List<String> sel = selection(c, id);
        boolean known = snap != null && snap.ok;
        v.setTextViewText(R.id.title, snap != null && snap.configured && !snap.ok ? c.getString(R.string.widget_lights_title) + " · hub not reachable" : c.getString(R.string.widget_lights_title));
        v.setOnClickPendingIntent(R.id.btnAllOn, cmd(c, id, "all_on"));
        v.setOnClickPendingIntent(R.id.btnAllOff, cmd(c, id, "all_off"));
        for (int i = 0; i < SLOTS.length; i++) {
            if (i >= sel.size()) { v.setViewVisibility(SLOTS[i], android.view.View.GONE); continue; }
            String item = sel.get(i);
            boolean on = known && anyOn(snap, Devices.expand(c, item));
            String label = Devices.label(c, item, snap);
            v.setViewVisibility(SLOTS[i], android.view.View.VISIBLE);
            v.setTextViewText(SLOTS[i], known ? label + "\n" + (on ? "On" : "Off") : label);
            v.setInt(SLOTS[i], "setBackgroundResource", on ? R.drawable.widget_btn_on : R.drawable.widget_btn);
            v.setTextColor(SLOTS[i], c.getColor(on ? R.color.widget_on_text : R.color.widget_text));
            v.setOnClickPendingIntent(SLOTS[i], cmd(c, id, "toggle:" + item));
        }
        Intent open = new Intent(c, MainActivity.class);
        v.setOnClickPendingIntent(R.id.title, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        m.updateAppWidget(id, v);
    }

    private static PendingIntent cmd(Context c, int widgetId, String cmd) {
        Intent i = new Intent(c, LightsWidgetProvider.class).setAction(ACTION)
            .putExtra(EXTRA_CMD, cmd).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.setData(Uri.parse("jojo-widget://lights/" + widgetId + "/" + cmd)); // unique data so each button keeps its own PendingIntent
        return PendingIntent.getBroadcast(c, widgetId, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id, null); // show the buttons at once, then fill in the live state
        WidgetRefresher.schedule(c);
        WidgetRefresher.async(c);
    }

    @Override
    public void onEnabled(Context c) { WidgetRefresher.schedule(c); }

    @Override
    public void onDisabled(Context c) { if (WidgetRefresher.ids(c, SingleDeviceWidgetProvider.class).length + WidgetRefresher.ids(c, StatusWidgetProvider.class).length == 0) WidgetRefresher.cancel(c); }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        for (int id : ids) e.remove("sel_" + id);
        e.apply();
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (!ACTION.equals(intent.getAction())) return;
        final String cmd = intent.getStringExtra(EXTRA_CMD);
        final int wid = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        final PendingResult pending = goAsync();
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                HubClient hub = new HubClient(app);
                if (!hub.configured()) throw new java.io.IOException("Open Jojo and set the hub address first");
                if (cmd != null && cmd.startsWith("toggle:")) {
                    hub.toggleDevices(Devices.expand(app, cmd.substring(7)));
                } else if ("all_on".equals(cmd) || "all_off".equals(cmd)) {
                    hub.setDevices(lightsOf(app, hub, wid), "all_on".equals(cmd));
                }
                WidgetRefresher.refreshAll(app);
            } catch (Exception e) {
                toast(app, e.getMessage());
            } finally { pending.finish(); }
        }).start();
    }

    /** Every light in this widget's selection. Never includes the geyser (type "tuya"). */
    private static List<String> lightsOf(Context app, HubClient hub, int wid) throws java.io.IOException {
        Snap s = new Snap();
        s.devices = hub.devicesJson();
        Set<String> ids = new LinkedHashSet<>();
        for (String item : selection(app, wid)) ids.addAll(Devices.expand(app, item));
        List<String> out = new ArrayList<>();
        for (String id : ids) if (s.device(id) != null && !s.isTuya(id)) out.add(id);
        if (out.isEmpty()) throw new java.io.IOException("No lights selected");
        return out;
    }

    static void toast(Context c, String msg) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(c, msg == null ? "Hub not reachable" : msg, Toast.LENGTH_SHORT).show());
    }
}
