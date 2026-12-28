package org.souspli.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(IdentityStorePlugin.class);
        registerPlugin(DevicePlugin.class);
        registerPlugin(LetterViewPlugin.class);
        registerPlugin(IncomingPlugin.class);
        registerPlugin(PassportPlugin.class);
        super.onCreate(savedInstanceState);
        link(getIntent());
        EdgeToEdge.enable(this);
        // The page knows where Back goes (src/ui/trail.ts). When it has nowhere,
        // or is not there to answer, Back leaves the app without closing it.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView view = getBridge().getWebView();
                view.evaluateJavascript("window.souspliBack ? window.souspliBack() : false", (went) -> {
                    if (!"true".equals(went)) moveTaskToBack(true);
                });
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        link(intent);
    }

    /** A link this app was opened with: kept for the page (IncomingPlugin). */
    private void link(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) return;
        Incoming.INSTANCE.offerLink(intent.getData().toString());
        // Not again when the activity is made anew, as on a rotation.
        intent.setData(null);
    }
}
