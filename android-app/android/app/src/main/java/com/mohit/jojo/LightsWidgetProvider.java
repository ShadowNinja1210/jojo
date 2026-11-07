package com.mohit.jojo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;
import android.widget.Toast;

/** All on, all off and one switch per room. Taps call the hub directly, so the app does not need to be open. */
public class LightsWidgetProvider extends AppWidgetProvider {
    static final String ACTION = "com.mohit.jojo.LIGHTS";
    static final String EXTRA_CMD = "cmd";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) m.updateAppWidget(id, views(c));
    }

    private static RemoteViews views(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_lights);
        v.setOnClickPendingIntent(R.id.btnAllOn, cmd(c, "all_on"));
        v.setOnClickPendingIntent(R.id.btnAllOff, cmd(c, "all_off"));
        v.setOnClickPendingIntent(R.id.btnRoom0, cmd(c, "room:bedroom"));
        v.setOnClickPendingIntent(R.id.btnRoom1, cmd(c, "room:living"));
        Intent open = new Intent(c, MainActivity.class);
        v.setOnClickPendingIntent(R.id.title, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        return v;
    }

    private static PendingIntent cmd(Context c, String cmd) {
        Intent i = new Intent(c, LightsWidgetProvider.class).setAction(ACTION).putExtra(EXTRA_CMD, cmd);
        i.setData(Uri.parse("jojo-widget://lights/" + cmd)); // unique data so each button keeps its own PendingIntent
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        super.onReceive(c, intent);
        if (!ACTION.equals(intent.getAction())) return;
        final String cmd = intent.getStringExtra(EXTRA_CMD);
        final PendingResult pending = goAsync();
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                HubClient hub = new HubClient(app);
                if (!hub.configured()) throw new java.io.IOException("Open Jojo and set the hub address first");
                if ("all_on".equals(cmd)) hub.setAllLights(true);
                else if ("all_off".equals(cmd)) hub.setAllLights(false);
                else if (cmd != null && cmd.startsWith("room:")) hub.toggleRoom(cmd.substring(5));
            } catch (Exception e) {
                toast(app, e.getMessage());
            } finally { pending.finish(); }
        }).start();
    }

    static void toast(Context c, String msg) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(c, msg == null ? "Hub not reachable" : msg, Toast.LENGTH_SHORT).show());
    }
}
