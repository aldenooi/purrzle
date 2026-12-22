package com.alden.purrzle;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OtherAudioPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onResume() {
        super.onResume();
        // Coming back to the game: check for the player's own music now, while the game's sound is still paused
        // (it pauses in the background), so the game's own music doesn't count. While other music plays, the
        // game keeps its music off and plays only its sound effects.
        boolean other = OtherAudioPlugin.isOtherAudioPlaying(this);
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView != null) {
            webView.evaluateJavascript("window.purrzleOtherAudio=" + other
                + ";window.dispatchEvent(new Event('purrzleotheraudio'));", null);
        }
    }
}
