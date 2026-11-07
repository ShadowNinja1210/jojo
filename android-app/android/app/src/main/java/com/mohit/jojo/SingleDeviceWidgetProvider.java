package com.mohit.jojo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/** One-tap switch for the device chosen when the widget was added. */
public class SingleDeviceWidgetProvider extends AppWidgetProvider {
    static final String ACTION = "com.mohit.jojo.SINGLE";
    static final String PREFS = "jojo_widgets";

    static String deviceFor(Context c, int widgetId) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("dev_" + widgetId, ""); }

    static void update(Context c, AppWidgetManager m, int widgetId) {
        String dev = deviceFor(c, widgetId);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_single);
        String name = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("name_" + widgetId, Devices.name(dev));
        v.setTextViewText(R.id.name, dev.isEmpty() ? c.getString(R.string.choose_device) : name);
        Intent i = new Intent(c, SingleDeviceWidgetProvider.class).setAction(ACTION).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.setData(Uri.parse("jojo-widget://single/" + widgetId));
        v.setOnClickPendingIntent(R.id.root, PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        m.updateAppWidget(widgetId, v);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) update(c, m, id); }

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
        if (dev.isEmpty()) return;
        final PendingResult pending = goAsync();
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                HubClient hub = new HubClient(app);
                if (!hub.configured()) throw new java.io.IOException("Open Jojo and set the hub address first");
                hub.toggleDevice(dev);
            } catch (Exception e) {
                LightsWidgetProvider.toast(app, e.getMessage());
            } finally { pending.finish(); }
        }).start();
    }
}
