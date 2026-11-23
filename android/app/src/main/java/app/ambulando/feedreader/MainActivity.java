package app.ambulando.feedreader;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.Window;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // The night mode the WebView last took its colour scheme from.
    private boolean webViewNight;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DynamicColorPlugin.class);
        super.onCreate(savedInstanceState);
        webViewNight = isNight();
        // Android 15+ enforces edge-to-edge. This turns it on for API 26-34 too, so the WebView
        // draws behind transparent system bars and SystemBars hands the insets to CSS.
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        followNightMode();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        followNightMode();
    }

    private boolean isNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void followNightMode() {
        boolean night = isNight();
        // SystemBars resolves style DEFAULT once and re-applies that resolved style on configuration
        // changes, which leaves dark icons on a dark bar after a dark-mode switch. Re-resolve it.
        Window window = getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!night);
        controller.setAppearanceLightNavigationBars(!night);
        if (night == webViewNight || bridge == null) {
            return;
        }
        // The WebView takes prefers-color-scheme from this activity's theme. After a dark-mode switch
        // while the app was in the background for a while, Android can resume it with the new
        // resources but the old theme and without calling onConfigurationChanged, which leaves the
        // page in the old scheme. Bring the theme up to date and hand the change to the WebView.
        getTheme().applyStyle(R.style.AppTheme_NoActionBar, true);
        bridge.getWebView().dispatchConfigurationChanged(getResources().getConfiguration());
        webViewNight = night;
    }
}
