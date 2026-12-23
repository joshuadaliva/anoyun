package com.anoyun.app;

import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** What the screens can ask of our own Android code (src/lib/reminders.ts) */
@CapacitorPlugin(name = "AlarmClock")
public class AlarmClockPlugin extends Plugin {

    /** Move a scheduled reminder to the alarm clock timer */
    @PluginMethod
    public void use(PluginCall call) {
        Integer id = call.getInt("id");
        Long at = call.getLong("at");
        if (id == null || at == null) {
            call.reject("id and at are needed");
            return;
        }
        call.resolve(new JSObject().put("used", AlarmClock.use(getContext(), id, at)));
    }

    /** Open this app's notification settings */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Could not open the settings", e);
        }
    }
}
