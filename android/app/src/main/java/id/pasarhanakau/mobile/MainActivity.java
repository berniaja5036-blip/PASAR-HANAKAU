package id.pasarhanakau.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.DownloadListener;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONObject;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final String BUYER_HOME_URL =
        "https://berniaja5036-blip.github.io/PASAR-HANAKAU/buyer/?client=buyer";
    private static final String PARTNER_HOME_URL =
        "https://berniaja5036-blip.github.io/PASAR-HANAKAU/?client=" + BuildConfig.FLAVOR;
    private static final String APP_HOST = "berniaja5036-blip.github.io";
    public static final String EXTRA_NATIVE_CART = "id.pasarhanakau.mobile.EXTRA_NATIVE_CART";

    private WebView webView;
    private final ExecutorService notificationExecutor = Executors.newSingleThreadExecutor();

    private void handleNativeBridgeMessage(String rawMessage, Uri sourceOrigin, boolean isMainFrame) {
        if (!isMainFrame || sourceOrigin == null
                || !"https".equalsIgnoreCase(sourceOrigin.getScheme())
                || !APP_HOST.equalsIgnoreCase(sourceOrigin.getHost())
                || (sourceOrigin.getPort() != -1 && sourceOrigin.getPort() != 443)
                || rawMessage == null || rawMessage.length() > 12000) {
            return;
        }
        Uri currentPage = webView == null || webView.getUrl() == null
                ? null : Uri.parse(webView.getUrl());
        if (currentPage == null || !"https".equalsIgnoreCase(currentPage.getScheme())
                || !APP_HOST.equalsIgnoreCase(currentPage.getHost())) {
            return;
        }
        try {
            JSONObject message = new JSONObject(rawMessage);
            String action = message.optString("action", "");
            String accessToken = message.optString("accessToken", "");
            if (accessToken.isEmpty() || accessToken.length() > 8192) return;
            if ("registerFcmToken".equals(action)) {
                syncFcmToken(accessToken, false);
            } else if ("removeFcmToken".equals(action)) {
                syncFcmToken(accessToken, true);
            } else if ("enableNotifications".equals(action)) {
                enableNativeNotifications(accessToken);
            }
        } catch (Exception error) {
            android.util.Log.w("PasarHanakauBridge", "Invalid native bridge message", error);
        }
    }

    private String pendingNotificationAccessToken;

    private void enableNativeNotifications(String accessToken) {
        if (accessToken == null || accessToken.trim().isEmpty()) {
            notifyNotificationStatus("Sesi masuk tidak ditemukan. Silakan masuk kembali.", true);
            return;
        }
        runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                pendingNotificationAccessToken = accessToken;
                requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 4106);
            } else {
                syncFcmToken(accessToken, false, true);
            }
        });
    }

    private void notifyNotificationStatus(String text, boolean isError) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String script = "if(window.PasarHanakauNotify){window.PasarHanakauNotify("
                    + JSONObject.quote(text) + "," + (isError ? "true" : "false") + ");}";
            webView.evaluateJavascript(script, null);
        });
    }

    private void syncFcmToken(String accessToken, boolean remove) {
        syncFcmToken(accessToken, remove, false);
    }

    private void syncFcmToken(String accessToken, boolean remove, boolean notifyUser) {
        if (accessToken == null || accessToken.trim().isEmpty()) {
            if (notifyUser) notifyNotificationStatus("Sesi masuk tidak ditemukan. Silakan masuk kembali.", true);
            return;
        }
        if (FirebaseApp.getApps(this).isEmpty()) {
            if (notifyUser) notifyNotificationStatus(
                    "Konfigurasi Firebase untuk aplikasi " + BuildConfig.FLAVOR
                            + " belum tersedia. Notifikasi belum dapat diaktifkan. Setelah konfigurasi aplikasi ini ditambahkan, coba lagi.",
                    true);
            return;
        }
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token -> {
            notificationExecutor.execute(() -> {
                HttpURLConnection connection = null;
                try {
                    URL endpoint = new URL("https://wnnnhiocyyozlkfqupav.supabase.co/functions/v1/push-notifications");
                    connection = (HttpURLConnection) endpoint.openConnection();
                    connection.setRequestMethod("POST");
                    connection.setConnectTimeout(15000);
                    connection.setReadTimeout(15000);
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Authorization", "Bearer " + accessToken);
                    connection.setRequestProperty("apikey", "sb_publishable_zbG3DUtwN-jpvWATBhN77g_K6V_YbsI");
                    connection.setRequestProperty("Content-Type", "application/json");
                    JSONObject payload = new JSONObject();
                    payload.put("action", remove ? "remove_android_token" : "register_android_token");
                    payload.put("token", token);
                    byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
                    try (OutputStream output = connection.getOutputStream()) { output.write(body); }
                    int status = connection.getResponseCode();
                    if (status < 200 || status >= 300) {
                        throw new Exception("Server menolak pendaftaran perangkat (HTTP " + status + ").");
                    }
                    if (notifyUser && !remove) {
                        notifyNotificationStatus("Notifikasi Android berhasil diaktifkan pada perangkat ini.", false);
                    }
                } catch (Exception error) {
                    android.util.Log.w("PasarHanakauFCM", "Token sync failed", error);
                    if (notifyUser) notifyNotificationStatus(
                            "Pendaftaran notifikasi gagal: " + (error.getMessage() == null ? "Kesalahan jaringan." : error.getMessage()), true);
                } finally {
                    if (connection != null) connection.disconnect();
                }
            });
        }).addOnFailureListener(error -> {
            android.util.Log.w("PasarHanakauFCM", "FCM token unavailable", error);
            if (notifyUser) notifyNotificationStatus(
                    "Token Firebase tidak dapat diambil: " + (error.getMessage() == null ? "Kesalahan tidak diketahui." : error.getMessage()), true);
        });
    }
    private String pendingNativeCartJson;
    private ProgressBar progressBar;
    private android.webkit.ValueCallback<Uri[]> uploadCallback;
    private static final int FILE_CHOOSER_REQUEST = 4102;
    private static final int LOCATION_PERMISSION_REQUEST = 4103;
    private static final int CAMERA_PERMISSION_REQUEST = 4104;
    private static final int NOTIFICATION_PERMISSION_REQUEST = 4106;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private PermissionRequest pendingWebPermissionRequest;

    private void hideStatusBar() {
        if (isFinishing() || isDestroyed()) return;
        final android.view.Window window = getWindow();
        if (window == null) return;
        final View decorView = window.getDecorView();
        if (decorView == null || !decorView.isAttachedToWindow()) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(true);
            final android.view.WindowInsetsController controller =
                decorView.getWindowInsetsController();
            if (controller != null) {
                controller.hide(android.view.WindowInsets.Type.statusBars());
                controller.setSystemBarsBehavior(
                    android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideStatusBar();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        pendingNativeCartJson = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_NATIVE_CART);

        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.rgb(18, 63, 45));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(243, 247, 242));
        // Keep WebView content clear of Android system bars on Android 15+.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(
                insets.getSystemWindowInsetLeft(),
                insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),
                insets.getSystemWindowInsetBottom()
            );
            return insets;
        });

        webView = new WebView(this);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
                webView,
                "PasarHanakauNative",
                Collections.singleton("https://" + APP_HOST),
                (view, message, sourceOrigin, isMainFrame, replyProxy) ->
                    handleNativeBridgeMessage(message.getData(), sourceOrigin, isMainFrame)
            );
        }
        webView.setBackgroundColor(Color.rgb(243, 247, 242));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        // Keep JavaScript pop-ups disabled; the app uses in-page navigation.
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        // User-selected uploads use content:// URIs via the native file chooser.
        // The WebView itself does not need direct file:// access.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN) {
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
        }
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.rgb(246, 166, 35)));
        progressBar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.TRANSPARENT));

        FrameLayout.LayoutParams webParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        root.addView(webView, webParams);
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP);
        root.addView(progressBar, progressParams);
        setContentView(root);
        // Access WindowInsetsController only after the decor view is attached.
        getWindow().getDecorView().post(this::hideStatusBar);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (pendingNativeCartJson == null) return;
                Uri page = Uri.parse(url);
                if (!"https".equalsIgnoreCase(page.getScheme())
                        || !APP_HOST.equalsIgnoreCase(page.getHost())) return;
                String safeJson = org.json.JSONObject.quote(pendingNativeCartJson);
                String script = "(function(){try{localStorage.setItem('pasar-hanakau-native-cart-pending',"
                    + safeJson + ");window.dispatchEvent(new Event('pasarhanakau:native-cart-pending'));return true;}catch(e){return false;}})();";
                view.evaluateJavascript(script, result -> {
                    if ("true".equals(result)) {
                        getSharedPreferences("pasar_hanakau_cart", MODE_PRIVATE)
                            .edit().remove("items").apply();
                    }
                });
                pendingNativeCartJson = null;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int progress) {
                progressBar.setProgress(progress);
                progressBar.setVisibility(progress >= 100 ? View.GONE : View.VISIBLE);
            }

            @Override
            public boolean onShowFileChooser(WebView view,
                    android.webkit.ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (uploadCallback != null) uploadCallback.onReceiveValue(null);
                uploadCallback = callback;
                Intent intent;
                try {
                    intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (RuntimeException e) {
                    uploadCallback = null;
                    Toast.makeText(MainActivity.this,
                        "Tidak ada aplikasi untuk memilih berkas.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                    GeolocationPermissions.Callback callback) {
                Uri requestedOrigin = Uri.parse(origin);
                if (!"https".equalsIgnoreCase(requestedOrigin.getScheme())
                        || !APP_HOST.equalsIgnoreCase(requestedOrigin.getHost())) {
                    callback.invoke(origin, false, false);
                    return;
                }
                boolean fineGranted = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                    == PackageManager.PERMISSION_GRANTED;
                boolean coarseGranted = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                    == PackageManager.PERMISSION_GRANTED;
                if (fineGranted || coarseGranted) {
                    callback.invoke(origin, true, false);
                    return;
                }
                pendingGeoCallback = callback;
                pendingGeoOrigin = origin;
                requestPermissions(new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                }, LOCATION_PERMISSION_REQUEST);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                boolean asksForCamera = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                        asksForCamera = true;
                    }
                }
                Uri requestedOrigin = Uri.parse(request.getOrigin().toString());
                if (!asksForCamera || !"https".equalsIgnoreCase(requestedOrigin.getScheme())
                        || !APP_HOST.equalsIgnoreCase(requestedOrigin.getHost())) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(request.getResources());
                    return;
                }
                pendingWebPermissionRequest = request;
                requestPermissions(new String[] { Manifest.permission.CAMERA },
                    CAMERA_PERMISSION_REQUEST);
            }

            @Override
            public void onCloseWindow(WebView window) {
                window.destroy();
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                startActivity(intent);
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "Tidak ada aplikasi untuk membuka unduhan ini.",
                    Toast.LENGTH_SHORT).show();
            }
        });

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTIFICATION_PERMISSION_REQUEST);
        }

        if (savedInstanceState == null) {
            webView.loadUrl("buyer".equals(BuildConfig.FLAVOR) ? BUYER_HOME_URL : PARTNER_HOME_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    private boolean handleNavigation(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        String host = uri.getHost() == null ? "" : uri.getHost();

        if ("https".equalsIgnoreCase(scheme) && APP_HOST.equalsIgnoreCase(host)) {
            return false;
        }

        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)
                || "tel".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme)
                || "sms".equalsIgnoreCase(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "Tautan tidak dapat dibuka.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
        return true;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == NOTIFICATION_PERMISSION_REQUEST) {
            String accessToken = pendingNotificationAccessToken;
            pendingNotificationAccessToken = null;
            boolean granted = grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted && accessToken != null) {
                syncFcmToken(accessToken, false, true);
            } else {
                notifyNotificationStatus("Izin notifikasi belum diberikan. Aktifkan izin Pasar Hanakau pada Pengaturan HP > Aplikasi > Pasar Hanakau > Notifikasi.", true);
            }
        } else if (requestCode == LOCATION_PERMISSION_REQUEST && pendingGeoCallback != null) {
            boolean granted = false;
            for (int result : grantResults) {
                if (result == PackageManager.PERMISSION_GRANTED) granted = true;
            }
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        } else if (requestCode == CAMERA_PERMISSION_REQUEST && pendingWebPermissionRequest != null) {
            boolean granted = grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) pendingWebPermissionRequest.grant(pendingWebPermissionRequest.getResources());
            else pendingWebPermissionRequest.deny();
            pendingWebPermissionRequest = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && uploadCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            uploadCallback.onReceiveValue(results);
            uploadCallback = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (pendingGeoCallback != null) {
            pendingGeoCallback.invoke(pendingGeoOrigin, false, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
        if (pendingWebPermissionRequest != null) {
            pendingWebPermissionRequest.deny();
            pendingWebPermissionRequest = null;
        }
        if (uploadCallback != null) {
            uploadCallback.onReceiveValue(null);
            uploadCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
