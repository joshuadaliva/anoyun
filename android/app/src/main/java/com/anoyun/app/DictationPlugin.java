package com.anoyun.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * Dictate: words appear while you talk (src/lib/speech.ts). Android stops listening after every pause, so it starts again
 * until you stop it, or until nothing is said for a few seconds. It always ends with one "end" event.
 */
@CapacitorPlugin(name = "Dictation", permissions = { @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) })
public class DictationPlugin extends Plugin implements RecognitionListener {

    /** A short rest before listening again: some phones say "busy" without it */
    private static final long REST = 120;

    // All of these are used only on the main thread, as SpeechRecognizer needs
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer ear;
    private Intent question;
    private int session;
    private boolean stopping;
    private boolean resting;
    private final Runnable again = () -> {
        resting = false;
        if (ear != null) ear.startListening(question);
    };

    @PluginMethod
    public void start(PluginCall call) {
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            call.reject("No speech service", "MISSING");
        } else if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "asked");
        } else {
            listen(call);
        }
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) listen(call);
        else call.reject("Microphone not allowed", "DENIED");
    }

    private void listen(PluginCall call) {
        String lang = call.getString("lang", "fil-PH");
        int id = call.getInt("session", 0);
        main.post(() -> {
            try {
                close();
                session = id;
                stopping = false;
                question = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                    .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName())
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                ear = SpeechRecognizer.createSpeechRecognizer(getContext());
                ear.setRecognitionListener(this);
                ear.startListening(question);
                call.resolve();
            } catch (RuntimeException e) {
                close();
                call.reject("Could not start listening", e);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            if (ear != null) {
                stopping = true;
                // Resting between two sentences: there are no last words to wait for
                if (resting) end(null);
                else ear.stopListening();
            }
            call.resolve();
        });
    }

    /** Leaving the app: Android doesn't let it listen from the background */
    @Override
    protected void handleOnPause() {
        main.post(() -> { if (ear != null) end(null); });
    }

    @Override
    protected void handleOnDestroy() {
        main.post(this::close);
    }

    private void close() {
        main.removeCallbacks(again);
        resting = false;
        if (ear == null) return;
        ear.destroy();
        ear = null;
    }

    private void end(Integer error) {
        close();
        JSObject e = new JSObject().put("session", session);
        if (error != null) e.put("error", error.intValue());
        notifyListeners("end", e);
    }

    private void words(Bundle heard, boolean done) {
        ArrayList<String> list = heard == null ? null : heard.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String text = list == null || list.isEmpty() || list.get(0) == null ? "" : list.get(0);
        // An empty guess would wipe the words on screen
        if (!done && text.isEmpty()) return;
        notifyListeners("words", new JSObject().put("session", session).put("text", text).put("done", done));
    }

    @Override
    public void onPartialResults(Bundle heard) {
        if (ear != null) words(heard, false);
    }

    @Override
    public void onResults(Bundle heard) {
        if (ear == null) return;
        words(heard, true);
        if (stopping) {
            end(null);
        } else {
            resting = true;
            main.postDelayed(again, REST);
        }
    }

    @Override
    public void onError(int error) {
        if (ear == null) return;
        // Nothing was said, or you stopped it before saying anything: not a problem
        boolean quiet = stopping || error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
        end(quiet ? null : error);
    }

    @Override
    public void onReadyForSpeech(Bundle params) {}

    @Override
    public void onBeginningOfSpeech() {}

    @Override
    public void onRmsChanged(float loudness) {}

    @Override
    public void onBufferReceived(byte[] sound) {}

    @Override
    public void onEndOfSpeech() {}

    @Override
    public void onEvent(int type, Bundle params) {}
}
