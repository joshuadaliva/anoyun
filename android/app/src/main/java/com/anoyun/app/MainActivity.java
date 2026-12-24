package com.anoyun.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Android closed the app and now brings it back: a shortcut tapped earlier was already opened then
        if (savedInstanceState != null) getIntent().removeExtra(ShortcutsPlugin.EXTRA);
        // Before super: that is where the plugins are loaded
        registerPlugin(AlarmClockPlugin.class);
        registerPlugin(DictationPlugin.class);
        registerPlugin(ShortcutsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** The microphone may have been allowed just now, which changes what the widget's Voice button does */
    @Override
    public void onStop() {
        super.onStop();
        VoiceWidget.refresh(this);
    }
}
