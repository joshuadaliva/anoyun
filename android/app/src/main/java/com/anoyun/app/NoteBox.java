package com.anoyun.app;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Log;
import android.view.View;
import android.widget.EditText;
import android.widget.Toast;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * The small box over the home screen for the widget's Type button. It doesn't open the app: the note is left as a file in the
 * private "widget" folder, and the app adds it the next time it opens (src/lib/widgetNotes.ts).
 * Closing it any other way than Save or Discard keeps the words for the next time.
 */
public class NoteBox extends Activity {

    private static final String TAG = "NoteBox";
    private static final String STORE = "widget";
    private static final String DRAFT = "draft";

    private EditText words;
    private View save;
    /** Saved or thrown away: there is no draft to keep */
    private boolean over;

    @Override
    protected void onCreate(Bundle before) {
        super.onCreate(before);
        seeThrough();
        setContentView(R.layout.note_box);
        words = findViewById(R.id.note_words);
        save = findViewById(R.id.note_save);
        View page = findViewById(R.id.note_page);

        // Stay above the keyboard, and above the phone's own buttons
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        bars().setAppearanceLightNavigationBars(!night);
        ViewCompat.setOnApplyWindowInsetsListener(page, (view, insets) -> {
            Insets room = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(room.left, room.top, room.right, 0);
            View box = findViewById(R.id.note_box);
            int edge = getResources().getDimensionPixelSize(R.dimen.note_edge);
            box.setPadding(edge, edge, edge, edge + room.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        if (before == null) {
            words.setText(store().getString(DRAFT, ""));
            words.setSelection(words.length());
        }
        words.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence text, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence text, int start, int count, int after) {}

            @Override
            public void afterTextChanged(Editable text) {
                showSave();
            }
        });
        page.setOnClickListener((view) -> finish());
        save.setOnClickListener((view) -> save());
        findViewById(R.id.note_discard).setOnClickListener((view) -> {
            over = true;
            store().edit().remove(DRAFT).apply();
            finish();
        });
        words.requestFocus();
    }

    @Override
    protected void onPostCreate(Bundle before) {
        super.onPostCreate(before);
        showSave();
    }

    @Override
    protected void onResume() {
        super.onResume();
        seeThrough();
    }

    /** The theme already asks for this, but some phones (OPPO, Android 16) ignore it and show black instead of the home screen */
    private void seeThrough() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) setTranslucent(true);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) bars().show(WindowInsetsCompat.Type.ime());
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (!over) store().edit().putString(DRAFT, words.getText().toString()).apply();
    }

    private void showSave() {
        boolean any = !text().isEmpty();
        save.setEnabled(any);
        save.setAlpha(any ? 1f : 0.45f);
    }

    private void save() {
        String text = text();
        if (over || text.isEmpty()) return;
        try {
            write(text);
        } catch (IOException e) {
            Log.w(TAG, "Could not save the note", e);
            Toast.makeText(this, R.string.note_failed, Toast.LENGTH_LONG).show();
            return; // the words are still in the box
        }
        over = true;
        store().edit().remove(DRAFT).apply();
        Toast.makeText(this, R.string.note_saved, Toast.LENGTH_SHORT).show();
        finish();
    }

    /** Gets its real name only when all of it is written, so the app never finds half a note */
    private void write(String text) throws IOException {
        File folder = new File(getFilesDir(), "widget");
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No folder");
        File part = new File(folder, "note.part");
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        if (!part.renameTo(new File(folder, System.currentTimeMillis() + ".txt"))) throw new IOException("Could not rename");
    }

    private String text() {
        return words.getText().toString().trim();
    }

    private SharedPreferences store() {
        return getSharedPreferences(STORE, MODE_PRIVATE);
    }

    private WindowInsetsControllerCompat bars() {
        return WindowCompat.getInsetsController(getWindow(), words);
    }
}
