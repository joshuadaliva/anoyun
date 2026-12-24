package com.anoyun.app;

import android.Manifest;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.widget.RemoteViews;

/**
 * The home screen widget: Voice, Type and Ask. Voice records right there (VoiceService), Type opens a small box over
 * the home screen (NoteBox), and Ask opens the app on its page, the same way the icon's shortcuts do. Its layouts are res/layout/widget_*.xml, all the same size.
 */
public class VoiceWidget extends AppWidgetProvider {

    static final String STOP = "com.anoyun.app.widget.STOP";
    static final String DISCARD = "com.anoyun.app.widget.DISCARD";

    /** Just added, the phone restarted, or a new version was installed */
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (DISCARD.equals(action)) {
            if (!VoiceService.finish(false)) showButtons(context);
        } else if (STOP.equals(action) && !VoiceService.finish(true)) {
            // The widget still showed a recording that the phone had already ended
            showBlocked(context);
        }
    }

    /** Shows what is true now. Also after leaving the app: the microphone may just have been allowed there. */
    static void refresh(Context context) {
        long since = VoiceService.recordingSince();
        if (since == 0) showButtons(context);
        else showRecording(context, since);
    }

    static void showButtons(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_buttons);
        views.setOnClickPendingIntent(R.id.widget_open, open(context, null));
        views.setOnClickPendingIntent(R.id.widget_voice, voice(context));
        views.setOnClickPendingIntent(R.id.widget_type, write(context));
        views.setOnClickPendingIntent(R.id.widget_ask, open(context, "ask"));
        show(context, views);
    }

    static void showRecording(Context context, long since) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_recording);
        views.setChronometer(R.id.widget_time, since, null, true);
        views.setOnClickPendingIntent(R.id.widget_discard, button(context, DISCARD));
        views.setOnClickPendingIntent(R.id.widget_stop, button(context, STOP));
        show(context, views);
    }

    static void showMessage(Context context, int title, int text) {
        show(context, message(context, title, text, title == R.string.widget_saved ? R.drawable.widget_check : R.drawable.widget_mic, open(context, null)));
    }

    /** The phone doesn't let the widget use the microphone: a tap records in the app instead */
    static void showBlocked(Context context) {
        show(context, message(context, R.string.widget_blocked, R.string.widget_blocked_text, R.drawable.widget_mic, open(context, "voice")));
    }

    private static RemoteViews message(Context context, int title, int text, int icon, PendingIntent tap) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_message);
        views.setTextViewText(R.id.widget_title, context.getString(title));
        views.setTextViewText(R.id.widget_text, context.getString(text));
        views.setImageViewResource(R.id.widget_icon, icon);
        views.setOnClickPendingIntent(android.R.id.background, tap);
        return views;
    }

    private static void show(Context context, RemoteViews views) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        // Missing on phones without widgets
        if (manager != null) manager.updateAppWidget(new ComponentName(context, VoiceWidget.class), views);
    }

    /** Not allowed yet: only the app can ask for the microphone, so it opens there */
    private static PendingIntent voice(Context context) {
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return open(context, "voice");
        return PendingIntent.getForegroundService(context, 0, new Intent(context, VoiceService.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent write(Context context) {
        return PendingIntent.getActivity(context, 0, new Intent(context, NoteBox.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent button(Context context, String action) {
        return PendingIntent.getBroadcast(context, 0, new Intent(action, null, context, VoiceWidget.class), PendingIntent.FLAG_IMMUTABLE);
    }

    /** Opens the app, on a page that src/lib/shortcuts.ts knows, or where it was */
    static PendingIntent open(Context context, String page) {
        // The page is also in the action: Android takes two intents that differ only in their extras for the same one
        Intent intent = page == null
            ? new Intent(Intent.ACTION_MAIN, null, context, MainActivity.class).addCategory(Intent.CATEGORY_LAUNCHER)
            : new Intent("com.anoyun.app.widget.OPEN." + page, null, context, MainActivity.class).putExtra(ShortcutsPlugin.EXTRA, page);
        return PendingIntent.getActivity(context, 0, intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
    }
}
