package com.anoyun.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.UserManager;
import com.capacitorjs.plugins.localnotifications.LocalNotificationRestoreReceiver;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Android forgets every alarm when the phone restarts. The Local Notifications plugin sets its reminders again, but it
 * leaves out the ones that came due while the phone was off, and puts the rest on the ordinary timer, which can be late.
 *
 * So this takes the place of the plugin's own receiver (removed in AndroidManifest.xml) and does three steps, in order:
 * give missed reminders a new time a moment from now, let the plugin set everything, move the exact ones to the alarm clock timer.
 */
public class RemindersAfterRestart extends BroadcastReceiver {

    /** Where the plugin keeps its reminders: one JSON text per id. One you have tapped or swiped away is no longer there. */
    private static final String STORE = "NOTIFICATION_STORE";
    private static final long DAY = 24 * 60 * 60 * 1000L;
    private static final long SOON = 15 * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        // Before the first unlock the reminders can't be read. Android calls again after it.
        UserManager user = context.getSystemService(UserManager.class);
        if (user == null || !user.isUserUnlocked()) return;

        SharedPreferences store = context.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        SharedPreferences.Editor changed = store.edit();
        for (Map.Entry<String, ?> entry : store.getAll().entrySet()) {
            JSONObject reminder = read(entry.getValue());
            long at = timeOf(reminder);
            // Of the last day only, and only those not seen yet
            if (at == 0 || at > now || at < now - DAY || reminder.optBoolean("cancelled")) continue;
            try {
                reminder.getJSONObject("schedule").put("at", text(now + SOON));
                changed.putString(entry.getKey(), reminder.toString());
            } catch (JSONException e) {
                // Leave this one as it is
            }
        }
        changed.commit();

        new LocalNotificationRestoreReceiver().onReceive(context, intent);

        for (Map.Entry<String, ?> entry : store.getAll().entrySet()) {
            JSONObject reminder = read(entry.getValue());
            if (reminder == null || !reminder.optBoolean("isExactNotification", true)) continue;
            JSONObject extra = reminder.optJSONObject("extra");
            if (extra == null || !extra.optBoolean("exact")) continue;
            try {
                AlarmClock.use(context, Integer.parseInt(entry.getKey()), timeOf(reminder));
            } catch (NumberFormatException e) {
                // Not one of ours
            }
        }
    }

    private static JSONObject read(Object saved) {
        try {
            return saved instanceof String ? new JSONObject((String) saved) : null;
        } catch (JSONException e) {
            return null;
        }
    }

    /** The time the app gave it (src/lib/reminders.ts), or 0 for a notification that isn't a reminder */
    private static long timeOf(JSONObject reminder) {
        JSONObject extra = reminder == null ? null : reminder.optJSONObject("extra");
        return extra == null ? 0 : extra.optLong("at");
    }

    /** How the plugin writes a time */
    private static String text(long at) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date(at));
    }
}
