package com.mohit.jojo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

/**
 * One-tap switch for the device chosen when the widget was added. Shows its live state, and a tall enough widget
 * also shows 25 / 50 / 100 % brightness buttons for lights.
 */
public class SingleDeviceWidgetProvider extends AppWidgetProvider {
    static final String ACTION = "com.mohit.jojo.SINGLE";
    static final String PREFS = "jojo_widgets";
    private static final int TALL_DP = 150; // from this height on, the brightness row fits

    static String deviceFor(Context c, int widgetId) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("dev_" + widgetId, ""); }

    static void render(Context c, AppWidgetManager m, int widgetId, Snap snap) {
        String dev = deviceFor(c, widgetId);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_single);
        String saved = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("name_" + widgetId, Devices.name(dev));
        boolean known = snap != null && snap.ok && !dev.isEmpty();
        boolean on = known && snap.on(dev);
        v.setTextViewText(R.id.name, dev.isEmpty() ? c.getString(R.string.choose_device) : (snap != null && snap.device(dev) != null ? snap.name(dev) : saved));
        String state = c.getString(R.string.tap_toggle);
        if (snap != null && snap.configured && !snap.ok) state = "Hub not reachable";
        else if (known) {
            if (!snap.reachable(dev)) state = "Offline";
            else if (!on) state = "Off";
            else {
                state = "On";
                int dim = snap.dimming(dev), left = snap.offIn(dev);
                if (dim >= 0 && snap.hasAction(dev, "brightness")) state += " · " + dim + "%";
                if (left > 0) state += " · off in " + Math.max(1, (left + 59) / 60) + " min";
            }
        }
        v.setTextViewText(R.id.state, state);
        v.setInt(R.id.root, "setBackgroundResource", on ? R.drawable.widget_bg_on : R.drawable.widget_bg);
        v.setTextColor(R.id.name, c.getColor(on ? R.color.widget_on_text : R.color.widget_text));
        v.setTextColor(R.id.state, c.getColor(on ? R.color.widget_on_text : R.color.widget_muted));
        v.setOnClickPendingIntent(R.id.root, cmd(c, widgetId, "toggle"));

        Bundle o = m.getAppWidgetOptions(widgetId);
        boolean tall = o != null && o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) >= TALL_DP;
        boolean dimmable = known && snap.hasAction(dev, "brightness");
        v.setViewVisibility(R.id.presets, tall && dimmable ? View.VISIBLE : View.GONE);
        if (tall && dimmable) {
            v.setOnClickPendingIntent(R.id.bri25, cmd(c, widgetId, "bri:25"));
            v.setOnClickPendingIntent(R.id.bri50, cmd(c, widgetId, "bri:50"));
            v.setOnClickPendingIntent(R.id.bri100, cmd(c, widgetId, "bri:100"));
        }
        m.updateAppWidget(widgetId, v);
    }

    static void update(Context c, AppWidgetManager m, int widgetId) { render(c, m, widgetId, null); WidgetRefresher.async(c); }

    private static PendingIntent cmd(Context c, int widgetId, String cmd) {
        Intent i = new Intent(c, SingleDeviceWidgetProvider.class).setAction(ACTION)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId).putExtra("cmd", cmd);
        i.setData(Uri.parse("jojo-widget://single/" + widgetId + "/" + cmd));
        return PendingIntent.getBroadcast(c, widgetId, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id, null);
        WidgetRefresher.schedule(c);
        WidgetRefresher.async(c);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle newOptions) { update(c, m, id); }

    @Override
    public void onEnabled(Context c) { WidgetRefresher.schedule(c); }

    @Override
    public void onDisabled(Context c) { if (WidgetRefresher.ids(c, LightsWidgetProvider.class).length + WidgetRefresher.ids(c, StatusWidgetProvider.class).length == 0) WidgetRefresher.cancel(c); }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        for (int id : ids) e.remove("dev_" + id).remove("name_" + id);
        e.apply();
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (!ACTION.equals(intent.getAction())) return;
        final String dev = deviceFor(c, intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1));
        final String cmd = intent.getStringExtra("cmd");
        if (dev.isEmpty()) return;
        final PendingResult pending = goAsync();
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                HubClient hub = new HubClient(app);
                if (!hub.configured()) throw new java.io.IOException("Open Jojo and set the hub address first");
                if (cmd != null && cmd.startsWith("bri:")) hub.setBrightness(dev, Integer.parseInt(cmd.substring(4)));
                else hub.toggleDevice(dev);
                WidgetRefresher.refreshAll(app);
            } catch (Exception e) {
                LightsWidgetProvider.toast(app, e.getMessage());
            } finally { pending.finish(); }
        }).start();
    }
}
