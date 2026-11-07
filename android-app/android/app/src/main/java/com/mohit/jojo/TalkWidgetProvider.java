package com.mohit.jojo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

/** Opens Jojo ready to listen. A widget cannot record audio itself, so this launches the app with jojo://talk. */
public class TalkWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("jojo://talk")).setPackage(c.getPackageName());
        PendingIntent p = PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_talk);
            v.setOnClickPendingIntent(R.id.root, p);
            m.updateAppWidget(id, v);
        }
    }
}
