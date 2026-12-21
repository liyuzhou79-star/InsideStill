package com.tuxun.laowu;
import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
public class MainActivity extends Activity {
    private WebView web;
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        // v0.8 fix: GLTFLoader fetches ./assets/models/*.glb via fetch();
        // from a file:// page that is CORS-blocked unless file-URL access
        // is allowed - every non-procedural enemy model silently failed.
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.setWebViewClient(new WebViewClient());
        // v0.61 model fix: file:// fetch() is blocked on some WebViews even
        // with allowFileAccessFromFileURLs/universal access (device-proven
        // 2026-12-21: preview empty). Native bridge hands GLB bytes to JS
        // directly; page origin stays file:// so localStorage is preserved.
        web.addJavascriptInterface(new AssetBridge(), "LaowuAssets");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }
    public class AssetBridge {
        // v0.63 QUIT button: window.close() does nothing in WebView
        @JavascriptInterface public void quitApp() {
            runOnUiThread(() -> { finishAndRemoveTask(); });
        }
        @JavascriptInterface public String readBase64(String path) {
            try {
                if (path == null || !path.startsWith("assets/") || path.contains("..")) return "";
                InputStream in = getAssets().open(path);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[65536]; int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                in.close();
                return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            } catch (Exception e) { return ""; }
        }
    }
    @Override public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override protected void onPause() { super.onPause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
