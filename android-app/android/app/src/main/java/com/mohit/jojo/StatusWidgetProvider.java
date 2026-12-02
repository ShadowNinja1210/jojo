package com.mohit.jojo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Status and history of one device (the geyser, a plug, any light): on or off now, since when, who switched it,
 * the hub's auto-off countdown, and the next time a schedule will switch it. One tap switches it.
 */
public class StatusWidgetProvider extends AppWidgetProvider {
    static final String ACTION = "com.mohit.jojo.STATUS";
    static final String PREFS = "jojo_widgets";

    static String deviceFor(Context c, int widgetId) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("sdev_" + widgetId, ""); }

    static void render(Context c, AppWidgetManager m, int widgetId, Snap snap) {
        String dev = deviceFor(c, widgetId);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_status);
        String saved = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("sname_" + widgetId, Devices.name(dev));
        if (dev.isEmpty()) {
            v.setTextViewText(R.id.name, c.getString(R.string.choose_device));
            hide(v, R.id.line2, R.id.line3, R.id.btnToggle);
            v.setTextViewText(R.id.line1, "Remove this widget and add it again to choose a device.");
            m.updateAppWidget(widgetId, v);
            return;
        }
        boolean known = snap != null && snap.ok;
        boolean on = known && snap.on(dev);
        v.setTextViewText(R.id.name, known && snap.device(dev) != null ? snap.name(dev) : saved);
        String l1 = "Checking…", l2 = null, l3 = null;
        if (snap != null && !snap.configured) l1 = "Open Jojo and set the hub address first";
        else if (snap != null && !snap.ok) l1 = "Hub not reachable";
        else if (known && !snap.reachable(dev)) l1 = "Device not responding";
        else if (known) {
            l1 = on ? "On" : "Off";
            JSONObject h = snap.history.get(dev);
            if (h != null) {
                Long t = lastChange(h, on);
                if (t != null) l1 += " since " + when(t * 1000L);
                String by = byText(h, on);
                if (by != null) l1 += " " + by;
                if (!on) { String ran = lastRan(h); if (ran != null) l1 += " · ran " + ran; }
            } else if (snap.isTuya(dev)) {
                l1 += " · no history yet";
            }
            int left = snap.offIn(dev);
            if (on && left > 0) l2 = "Auto-off in " + Math.max(1, (left + 59) / 60) + " min";
            l3 = nextRun(snap.schedules, dev);
        }
        v.setTextViewText(R.id.line1, l1);
        setLine(v, R.id.line2, l2);
        setLine(v, R.id.line3, l3);
        v.setViewVisibility(R.id.btnToggle, known && snap.reachable(dev) ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.btnToggle, on ? "Turn off" : "Turn on");
        v.setInt(R.id.btnToggle, "setBackgroundResource", on ? R.drawable.widget_btn : R.drawable.widget_btn_on);
        v.setTextColor(R.id.btnToggle, c.getColor(on ? R.color.widget_text : R.color.widget_on_text));
        v.setOnClickPendingIntent(R.id.btnToggle, cmd(c, widgetId));
        v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        m.updateAppWidget(widgetId, v);
    }

    private static void setLine(RemoteViews v, int id, String text) {
        v.setViewVisibility(id, text == null ? View.GONE : View.VISIBLE);
        if (text != null) v.setTextViewText(id, text);
    }

    private static void hide(RemoteViews v, int... ids) { for (int id : ids) v.setViewVisibility(id, View.GONE); }

    // ---- history ----

    /** When the device last switched to its current state (epoch seconds), from the hub's event list (newest first). */
    private static Long lastChange(JSONObject h, boolean on) {
        JSONArray ev = h.optJSONArray("events");
        for (int i = 0; ev != null && i < ev.length(); i++) {
            JSONObject e = ev.optJSONObject(i);
            if (e != null && (on ? "on" : "off").equals(e.optString("ev"))) return e.optLong("t");
        }
        return null;
    }

    private static String byText(JSONObject h, boolean on) {
        JSONArray ev = h.optJSONArray("events");
        for (int i = 0; ev != null && i < ev.length(); i++) {
            JSONObject e = ev.optJSONObject(i);
            if (e == null || !(on ? "on" : "off").equals(e.optString("ev"))) continue;
            switch (e.optString("by")) {
                case "app": return "(Jojo)";
                case "schedule": return "(schedule)";
                case "timer": return "(auto-off)";
                case "external": return "(device or Tuya app)";
                default: return null;
            }
        }
        return null;
    }

    /** How long the last finished session lasted, e.g. "40 min". */
    private static String lastRan(JSONObject h) {
        JSONArray s = h.optJSONArray("sessions");
        for (int i = 0; s != null && i < s.length(); i++) {
            JSONObject x = s.optJSONObject(i);
            if (x != null && !x.isNull("e")) return minutes((x.optLong("e") - x.optLong("s")) / 60);
        }
        return null;
    }

    static String minutes(long m) { return m >= 60 ? (m / 60) + " h" + (m % 60 != 0 ? " " + (m % 60) + " min" : "") : Math.max(1, m) + " min"; }

    static String when(long ms) {
        Calendar now = Calendar.getInstance(), t = Calendar.getInstance();
        t.setTimeInMillis(ms);
        String clock = new SimpleDateFormat("h:mm a", Locale.getDefault()).format(new Date(ms));
        int diff = dayDiff(now, t);
        if (diff == 0) return clock;
        if (diff == -1) return "yesterday " + clock;
        return new SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(new Date(ms)) + ", " + clock;
    }

    /** Whole calendar days from a to b. */
    private static int dayDiff(Calendar a, Calendar b) {
        Calendar x = (Calendar) a.clone(), y = (Calendar) b.clone();
        for (Calendar k : new Calendar[] { x, y }) { k.set(Calendar.HOUR_OF_DAY, 12); k.set(Calendar.MINUTE, 0); k.set(Calendar.SECOND, 0); k.set(Calendar.MILLISECOND, 0); }
        return (int) Math.round((y.getTimeInMillis() - x.getTimeInMillis()) / 86400000.0);
    }

    // ---- schedules ----

    /** "Next: on 6:00 AM tomorrow", from the earliest enabled schedule that touches this device. Null if there is none (or no schedule data). */
    static String nextRun(JSONArray schedules, String dev) {
        if (schedules == null) return null;
        long nowMs = System.currentTimeMillis(), best = Long.MAX_VALUE;
        boolean bestOn = false; int bestMin = 0;
        for (int i = 0; i < schedules.length(); i++) {
            JSONObject s = schedules.optJSONObject(i);
            if (s == null || !s.optBoolean("on")) continue;
            JSONArray days = s.optJSONArray("days"), acts = s.optJSONArray("acts");
            String time = s.optString("time", "");
            if (days == null || acts == null || time.length() != 5) continue;
            JSONObject act = null;
            for (int j = 0; j < acts.length(); j++) { JSONObject a = acts.optJSONObject(j); if (a != null && dev.equals(a.optString("dev"))) act = a; }
            if (act == null) continue;
            int hh, mm;
            try { hh = Integer.parseInt(time.substring(0, 2)); mm = Integer.parseInt(time.substring(3, 5)); } catch (NumberFormatException e) { continue; }
            for (int d = 0; d <= 7; d++) {
                Calendar c = Calendar.getInstance();
                c.add(Calendar.DAY_OF_MONTH, d);
                c.set(Calendar.HOUR_OF_DAY, hh); c.set(Calendar.MINUTE, mm); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
                if (days.optInt(c.get(Calendar.DAY_OF_WEEK) - 1) == 1 && c.getTimeInMillis() > nowMs) {
                    if (c.getTimeInMillis() < best) { best = c.getTimeInMillis(); bestOn = act.optBoolean("on"); bestMin = act.optInt("min", 0); }
                    break;
                }
            }
        }
        if (best == Long.MAX_VALUE) return null;
        Calendar now = Calendar.getInstance(), t = Calendar.getInstance();
        t.setTimeInMillis(best);
        int diff = dayDiff(now, t);
        String clock = new SimpleDateFormat("h:mm a", Locale.getDefault()).format(new Date(best));
        String day = diff == 0 ? "today" : diff == 1 ? "tomorrow" : new SimpleDateFormat("EEEE", Locale.getDefault()).format(new Date(best));
        return "Next: " + (bestOn ? "on" : "off") + " " + clock + " " + day + (bestOn && bestMin > 0 ? " for " + minutes(bestMin) : "");
    }

    // ---- plumbing ----

    private static PendingIntent cmd(Context c, int widgetId) {
        Intent i = new Intent(c, StatusWidgetProvider.class).setAction(ACTION).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.setData(Uri.parse("jojo-widget://status/" + widgetId));
        return PendingIntent.getBroadcast(c, widgetId, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void update(Context c, AppWidgetManager m, int widgetId) { render(c, m, widgetId, null); WidgetRefresher.async(c); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) render(c, m, id, null);
        WidgetRefresher.schedule(c);
        WidgetRefresher.async(c);
    }

    @Override
    public void onEnabled(Context c) { WidgetRefresher.schedule(c); }

    @Override
    public void onDisabled(Context c) { if (WidgetRefresher.ids(c, LightsWidgetProvider.class).length + WidgetRefresher.ids(c, SingleDeviceWidgetProvider.class).length == 0) WidgetRefresher.cancel(c); }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        for (int id : ids) e.remove("sdev_" + id).remove("sname_" + id);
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
                WidgetRefresher.refreshAll(app);
            } catch (Exception e) {
                LightsWidgetProvider.toast(app, e.getMessage());
            } finally { pending.finish(); }
        }).start();
    }
}
