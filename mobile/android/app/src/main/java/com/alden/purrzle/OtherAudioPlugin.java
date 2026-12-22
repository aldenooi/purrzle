package com.alden.purrzle;

import android.content.Context;
import android.media.AudioManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Tells the game whether another app (Spotify, a podcast) is playing music, so the game can pause its own. */
@CapacitorPlugin(name = "OtherAudio")
public class OtherAudioPlugin extends Plugin {
    static boolean isOtherAudioPlaying(Context context) {
        AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        return am != null && am.isMusicActive();
    }

    @PluginMethod
    public void check(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("playing", isOtherAudioPlaying(getContext()));
        call.resolve(ret);
    }
}
