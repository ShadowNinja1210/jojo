package com.mohit.jojo;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;

import java.util.HashSet;
import java.util.Set;

/** Fetches the hub once and redraws every Jojo widget on the home screen. Call refreshAll off the main thread. */
final class WidgetRefresher {
    static final int JOB_ID = 4201;

    static int[] ids(Context c, Class<?> provider) {
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, provider));
    }

    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] lights = ids(c, LightsWidgetProvider.class), single = ids(c, SingleDeviceWidgetProvider.class), status = ids(c, StatusWidgetProvider.class);
        if (lights.length + single.length + status.length == 0) return;
        Set<String> hist = new HashSet<>();
        for (int id : status) { String d = StatusWidgetProvider.deviceFor(c, id); if (!d.isEmpty()) hist.add(d); }
        Snap snap = Snap.load(c, hist);
        for (int id : lights) LightsWidgetProvider.render(c, m, id, snap);
        for (int id : single) SingleDeviceWidgetProvider.render(c, m, id, snap);
        for (int id : status) StatusWidgetProvider.render(c, m, id, snap);
    }

    static void async(final Context c) {
        final Context app = c.getApplicationContext();
        new Thread(() -> refreshAll(app)).start();
    }

    /** Redraw every 15 minutes (the shortest period Android allows), so state and countdowns stay roughly right. */
    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null || js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, WidgetJobService.class))
            .setPeriodic(15 * 60 * 1000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    static void cancel(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) js.cancel(JOB_ID);
    }
}
