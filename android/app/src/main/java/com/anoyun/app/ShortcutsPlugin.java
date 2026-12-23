package com.anoyun.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;

/**
 * The shortcuts when you long-press the app's icon (src/lib/shortcuts.ts knows which page each one opens).
 * Made here and not in an XML file: Android closes the whole app before opening an XML one, which would lose a note being written.
 */
@CapacitorPlugin(name = "Shortcuts")
public class ShortcutsPlugin extends Plugin {

    static final String EXTRA = "com.anoyun.app.SHORTCUT";

    @Override
    public void load() {
        Context context = getContext();
        new Thread(() -> show(context)).start();
        tell(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        tell(intent);
    }

    private void tell(Intent intent) {
        // Opened again from the recent apps list: Android repeats the old tap
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String id = intent.getStringExtra(EXTRA);
        // true = kept until the screens are ready to listen
        if (id != null) notifyListeners("open", new JSObject().put("id", id), true);
    }

    private static void show(Context context) {
        try {
            ShortcutManager manager = context.getSystemService(ShortcutManager.class);
            if (manager == null) return;
            List<ShortcutInfo> all = new ArrayList<>();
            all.add(one(context, all.size(), "voice", "Voice note", R.drawable.shortcut_voice));
            all.add(one(context, all.size(), "note", "Quick note", R.drawable.shortcut_note));
            all.add(one(context, all.size(), "where", "Where did I put it?", R.drawable.shortcut_where));
            all.add(one(context, all.size(), "ask", "Ask your memory", R.drawable.shortcut_ask));
            all.add(one(context, all.size(), "checks", "Did I already do it?", R.drawable.shortcut_checks));
            manager.setDynamicShortcuts(all.subList(0, Math.min(all.size(), manager.getMaxShortcutCountPerActivity())));
        } catch (RuntimeException e) {
            Logger.error("Could not make the shortcuts", e);
        }
    }

    private static ShortcutInfo one(Context context, int rank, String id, String label, int icon) {
        return new ShortcutInfo.Builder(context, id)
            .setShortLabel(label)
            .setIcon(Icon.createWithResource(context, icon))
            .setRank(rank)
            .setIntent(new Intent(Intent.ACTION_VIEW, null, context, MainActivity.class).putExtra(EXTRA, id))
            .build();
    }
}
