package com.mohit.jojo;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;

/** Periodic redraw of the home-screen widgets. */
public class WidgetJobService extends JobService {
    @Override
    public boolean onStartJob(final JobParameters p) {
        final Context app = getApplicationContext();
        new Thread(() -> {
            try { WidgetRefresher.refreshAll(app); } finally { jobFinished(p, false); }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) { return false; }
}
