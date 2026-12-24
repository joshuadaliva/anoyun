package com.anoyun.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import java.io.File;
import java.io.IOException;

/**
 * Records a voice note for the home screen widget, without opening the app. Android needs a notification for as long as the
 * microphone is on. The finished recording is left as a file in the app's private "widget" folder, named after when it
 * started and how long it is. The app turns it into a note the next time it opens (src/lib/widgetNotes.ts).
 */
public class VoiceService extends Service {

    private static final String TAG = "VoiceService";
    private static final String CHANNEL = "voice";
    /** Reminders use 1000 and up (src/lib/reminderPlan.ts) */
    private static final int NOTIFICATION = 2;
    private static final int LONGEST = 60 * 60 * 1000;
    /** The same as on the app's own Voice screen */
    private static final int SHORTEST = 800;
    private static final int MESSAGE = 3500;

    /** The one that is recording now. Everything here runs on the main thread. */
    private static VoiceService now;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable done = () -> {
        VoiceWidget.showButtons(this);
        stopSelf();
    };
    private final Runnable listenCheck = this::checkSound;
    private MediaRecorder recorder;
    private long startedAt;
    private long since;

    /** When the recording began, on the clock that counts from the phone's start, or 0 when nothing is recording */
    static long recordingSince() {
        return now == null ? 0 : now.since;
    }

    /** False when nothing is recording */
    static boolean finish(boolean save) {
        if (now == null) return false;
        now.end(save);
        return true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Android closes the app if this isn't called each time the service is started, so it comes first
        boolean allowed = foreground();
        if (recorder != null) return START_NOT_STICKY;
        main.removeCallbacks(done);
        if (allowed && begin()) {
            VoiceWidget.showRecording(this, since);
            main.postDelayed(listenCheck, 1000);
        } else {
            blocked();
        }
        return START_NOT_STICKY;
    }

    private boolean foreground() {
        Notification notification = notification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            } else {
                startForeground(NOTIFICATION, notification);
            }
            return true;
        } catch (RuntimeException e) {
            Log.w(TAG, "The phone did not allow recording from the widget", e);
            // Still has to be a foreground service for a moment. This kind needs no permission.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                try {
                    startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
                } catch (RuntimeException again) {
                    Log.w(TAG, "Nor a short service", again);
                }
            }
            return false;
        }
    }

    @SuppressWarnings("deprecation") // the constructor for Android 11 and older
    private boolean begin() {
        File file = unfinished();
        File folder = file.getParentFile();
        if (folder == null || (!folder.isDirectory() && !folder.mkdirs())) return false;
        recorder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? new MediaRecorder(this) : new MediaRecorder();
        try {
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioChannels(1);
            recorder.setAudioSamplingRate(44100);
            recorder.setAudioEncodingBitRate(64000);
            recorder.setMaxDuration(LONGEST);
            recorder.setOutputFile(file.getPath());
            // Forgotten for an hour, or something went wrong (the phone is full): keep what there is
            recorder.setOnInfoListener((r, what, extra) -> { if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) end(true); });
            recorder.setOnErrorListener((r, what, extra) -> end(true));
            recorder.prepare();
            recorder.start();
        } catch (IOException | RuntimeException e) {
            Log.w(TAG, "Could not start recording", e);
            release();
            return false;
        }
        startedAt = System.currentTimeMillis();
        since = SystemClock.elapsedRealtime();
        now = this;
        return true;
    }

    /** Some phones let it "record" but give only silence. Better to say so at once than to save an empty note. */
    private void checkSound() {
        if (recorder == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        AudioRecordingConfiguration mic = recorder.getActiveRecordingConfiguration();
        if (mic == null || !mic.isClientSilenced()) return;
        Log.w(TAG, "The phone gives the widget only silence");
        release();
        blocked();
    }

    private void end(boolean save) {
        if (recorder == null) return;
        long length = SystemClock.elapsedRealtime() - since;
        boolean whole = true;
        try {
            recorder.stop();
        } catch (RuntimeException e) {
            whole = false; // stopped before there was any sound
        }
        release();
        File file = unfinished();
        if (!save) {
            remove(file);
            stopForeground(STOP_FOREGROUND_REMOVE);
            done.run();
            return;
        }
        if (!whole || length < SHORTEST) {
            remove(file);
            VoiceWidget.showMessage(this, R.string.widget_short, R.string.widget_short_text);
        } else if (file.renameTo(new File(file.getParentFile(), startedAt + "-" + length + ".m4a"))) {
            VoiceWidget.showMessage(this, R.string.widget_saved, R.string.widget_saved_text);
        } else {
            VoiceWidget.showMessage(this, R.string.widget_lost, R.string.widget_lost_text);
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        main.postDelayed(done, MESSAGE);
    }

    /** The message stays until it is tapped, which opens the app and records there */
    private void blocked() {
        remove(unfinished());
        VoiceWidget.showBlocked(this);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private void release() {
        main.removeCallbacks(listenCheck);
        now = null;
        if (recorder == null) return;
        recorder.release();
        recorder = null;
    }

    /** Android is closing it: keep what was said so far */
    @Override
    public void onDestroy() {
        end(true);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private File unfinished() {
        return new File(new File(getFilesDir(), "widget"), "recording.part");
    }

    private static void remove(File file) {
        if (file.exists() && !file.delete()) Log.w(TAG, "Could not remove " + file.getName());
    }

    private Notification notification() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        // Low: no sound, which would end up in the recording
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.widget_channel), NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = VoiceWidget.open(this, null);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_anoyun)
            .setContentTitle(getString(R.string.widget_notification))
            .setContentIntent(open)
            .setOngoing(true)
            .setUsesChronometer(true)
            .setWhen(now == null ? System.currentTimeMillis() : now.startedAt)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, getString(R.string.widget_discard), VoiceWidget.button(this, VoiceWidget.DISCARD))
            .addAction(0, getString(R.string.widget_stop), VoiceWidget.button(this, VoiceWidget.STOP))
            .build();
    }
}
