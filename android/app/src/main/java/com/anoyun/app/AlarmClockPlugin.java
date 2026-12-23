package com.anoyun.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Moves a reminder that the Local Notifications plugin has already scheduled onto Android's alarm clock timer.
 *
 * Some phones hold back ordinary exact alarms of closed apps by a few minutes to save battery. Alarm clock alarms are the
 * kind wake-up alarms use, so phones leave them alone. Android shows an alarm icon while one is waiting.
 *
 * It is the plugin's own alarm (the same PendingIntent), so setting it again replaces the ordinary one, and cancelling it
 * through the plugin still works. The plugin sets ordinary alarms again after a restart of the phone.
 */
@CapacitorPlugin(name = "AlarmClock")
public class AlarmClockPlugin extends Plugin {

    /** The plugin's receiver that shows the notification. By name: it belongs to another module. */
    private static final String RECEIVER = "com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher";

    @PluginMethod
    public void use(PluginCall call) {
        Integer id = call.getInt("id");
        Long at = call.getLong("at");
        if (id == null || at == null) {
            call.reject("id and at are needed");
            return;
        }
        Context context = getContext();
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        // Not allowed to be on time, already due, or not scheduled: leave the ordinary alarm as it is
        boolean allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
        PendingIntent show = allowed && at > System.currentTimeMillis() ? scheduled(context, id) : null;
        if (show != null) {
            alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(at, openApp(context)), show);
        }
        call.resolve(new JSObject().put("used", show != null));
    }

    /** The alarm the plugin made for this reminder, or null. The flags must be the same as the plugin's to find it. */
    private static PendingIntent scheduled(Context context, int id) {
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        return PendingIntent.getBroadcast(context, id, new Intent().setClassName(context, RECEIVER), flags);
    }

    /** What the phone opens when you tap its "next alarm" */
    private static PendingIntent openApp(Context context) {
        return PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }
}
