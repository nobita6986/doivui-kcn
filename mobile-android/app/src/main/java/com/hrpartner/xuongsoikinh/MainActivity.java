package com.hrpartner.xuongsoikinh;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final String PREFS = "xsk_mobile_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String DEFAULT_SERVER_URL = "https://live.hrpartner.vn";
    private static final String SETUP_ASSET = "file:///android_asset/setup.html";
    private static final int REQ_CAMERA_PERMISSION = 1001;
    private static final long RETRY_DELAY_MS = 3000;

    private WebView webView;
    private SharedPreferences prefs;
    private PermissionRequest pendingWebPermissionRequest = null;
    private FrameLayout rootLayout;
    private LinearLayout offlineView;
    private TextView offlineTitle;
    private TextView offlineDetail;
    private Button offlineRetryBtn;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private final Handler retryHandler = new Handler(Looper.getMainLooper());
    private boolean mainFrameFailed = false;
    private String failedUrl = "";
    private String lastHttpUrl = "";

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }

        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0f172a"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> handleWebPermissionRequest(request));
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingWebPermissionRequest == request) {
                    pendingWebPermissionRequest = null;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (isHttpUrl(url)) {
                    lastHttpUrl = url;
                    mainFrameFailed = false;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                CookieManager.getInstance().flush();
                if (isHttpUrl(url) && !mainFrameFailed) {
                    hideOfflineView();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    handleMainFrameFailure(request.getUrl() != null ? request.getUrl().toString() : lastHttpUrl);
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request != null && request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 500) {
                    handleMainFrameFailure(request.getUrl() != null ? request.getUrl().toString() : lastHttpUrl);
                }
            }
        });

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#0f172a"));
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        buildOfflineView();
        rootLayout.addView(offlineView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(rootLayout);
        applyFullscreen();

        registerNetworkMonitor();
        webView.loadUrl(getBaseUrl() + "/mobile/");
    }

    private boolean isHttpUrl(String url) {
        return url != null && (url.startsWith("http://") || url.startsWith("https://"));
    }

    private String getBaseUrl() {
        String saved = prefs.getString(KEY_SERVER_URL, "").trim();
        return (saved.isEmpty() ? DEFAULT_SERVER_URL : saved).replaceAll("/+$", "");
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void buildOfflineView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setBackgroundColor(Color.parseColor("#0f172a"));
        box.setClickable(true);
        box.setFocusable(true);
        box.setVisibility(View.GONE);

        offlineTitle = new TextView(this);
        offlineTitle.setTextColor(Color.parseColor("#f8fafc"));
        offlineTitle.setTextSize(20);
        offlineTitle.setTypeface(Typeface.DEFAULT_BOLD);
        offlineTitle.setGravity(Gravity.CENTER);
        box.addView(offlineTitle, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        offlineDetail = new TextView(this);
        offlineDetail.setTextColor(Color.parseColor("#cbd5e1"));
        offlineDetail.setTextSize(14);
        offlineDetail.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams detailLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        detailLp.topMargin = dp(12);
        box.addView(offlineDetail, detailLp);

        offlineRetryBtn = new Button(this);
        offlineRetryBtn.setText("Thử lại");
        offlineRetryBtn.setAllCaps(false);
        offlineRetryBtn.setOnClickListener(v -> attemptRetry());
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        btnLp.topMargin = dp(20);
        box.addView(offlineRetryBtn, btnLp);

        offlineView = box;
    }

    private ConnectivityManager getConnectivityManager() {
        if (connectivityManager == null) {
            connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        }
        return connectivityManager;
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = getConnectivityManager();
        if (cm == null) return true;
        try {
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception ignored) {
            return true;
        }
    }

    private void registerNetworkMonitor() {
        ConnectivityManager cm = getConnectivityManager();
        if (cm == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                runOnUiThread(() -> {
                    if (!isFinishing() && offlineView != null && offlineView.getVisibility() == View.VISIBLE) {
                        scheduleRetry(400);
                    }
                });
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                if (caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                    runOnUiThread(() -> {
                        if (!isFinishing() && offlineView != null && offlineView.getVisibility() == View.VISIBLE) {
                            updateOfflineStatus("Đang thử kết nối lại...");
                        }
                    });
                }
            }
        };
        try {
            cm.registerDefaultNetworkCallback(networkCallback);
        } catch (Exception ignored) {
            networkCallback = null;
        }
    }

    private void handleMainFrameFailure(String targetUrl) {
        if (!isHttpUrl(targetUrl)) return;
        runOnUiThread(() -> {
            if (isFinishing()) return;
            mainFrameFailed = true;
            failedUrl = targetUrl;
            if (offlineView == null) return;
            boolean online = isNetworkAvailable();
            offlineTitle.setText(online ? "Mất kết nối máy chủ" : "Mất kết nối mạng");
            updateOfflineStatus(online ? "Máy chủ chưa phản hồi. Đang thử kết nối lại..." : "Đang thử kết nối lại...");
            offlineRetryBtn.setEnabled(online);
            offlineView.setVisibility(View.VISIBLE);
            offlineView.bringToFront();
            scheduleRetry(RETRY_DELAY_MS);
        });
    }

    private void updateOfflineStatus(String detail) {
        if (offlineDetail == null) return;
        boolean online = isNetworkAvailable();
        if (!online) {
            offlineDetail.setText("Kiểm tra Wi-Fi/4G rồi thử lại. Ứng dụng sẽ tự kết nối lại và giữ nguyên phiên đăng nhập.");
        } else {
            offlineDetail.setText((detail == null || detail.isEmpty() ? "Đang thử kết nối lại..." : detail)
                    + "\nỨng dụng sẽ tự kết nối lại và giữ nguyên phiên đăng nhập.");
        }
        if (offlineRetryBtn != null) offlineRetryBtn.setEnabled(online);
    }

    private void scheduleRetry(long delayMs) {
        retryHandler.removeCallbacks(retryRunnable);
        retryHandler.postDelayed(retryRunnable, delayMs);
    }

    private void attemptRetry() {
        if (offlineView == null || offlineView.getVisibility() != View.VISIBLE) return;
        retryHandler.removeCallbacks(retryRunnable);
        retryRunnable.run();
    }

    private final Runnable retryRunnable = new Runnable() {
        @Override
        public void run() {
            if (offlineView == null || offlineView.getVisibility() != View.VISIBLE || isFinishing()) return;
            if (!isNetworkAvailable()) {
                offlineTitle.setText("Mất kết nối mạng");
                updateOfflineStatus("");
                scheduleRetry(RETRY_DELAY_MS);
                return;
            }
            offlineTitle.setText("Đang kết nối lại");
            updateOfflineStatus("Đang tải lại trang...");
            String target = isHttpUrl(failedUrl) ? failedUrl : (isHttpUrl(lastHttpUrl) ? lastHttpUrl : getBaseUrl() + "/mobile/");
            mainFrameFailed = false;
            webView.loadUrl(target);
            scheduleRetry(RETRY_DELAY_MS);
        }
    };

    private void hideOfflineView() {
        retryHandler.removeCallbacks(retryRunnable);
        if (offlineView != null && offlineView.getVisibility() != View.GONE) {
            offlineView.setVisibility(View.GONE);
        }
    }

    private boolean isTrustedOrigin(Uri origin) {
        if (origin == null || origin.getHost() == null) return false;
        String host = origin.getHost().toLowerCase();
        if ("localhost".equals(host) || "127.0.0.1".equals(host) || "live.hrpartner.vn".equals(host)) {
            return true;
        }
        String defaultHost = Uri.parse(DEFAULT_SERVER_URL).getHost();
        if (defaultHost != null && defaultHost.equalsIgnoreCase(host)) return true;
        String saved = prefs.getString(KEY_SERVER_URL, "").trim();
        if (!saved.isEmpty()) {
            String savedHost = Uri.parse(saved).getHost();
            if (savedHost != null && savedHost.equalsIgnoreCase(host)) return true;
        }
        return false;
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        if (request == null) return;
        boolean wantsVideo = false;
        String[] resources = request.getResources();
        if (resources != null) {
            for (String res : resources) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                    wantsVideo = true;
                    break;
                }
            }
        }
        // Only grant video capture (never audio capture so TikTok LIVE keeps exclusive mic access)
        if (!wantsVideo || !isTrustedOrigin(request.getOrigin())) {
            request.deny();
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                || checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else {
            if (pendingWebPermissionRequest != null) {
                pendingWebPermissionRequest.deny();
            }
            pendingWebPermissionRequest = request;
            requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_CAMERA_PERMISSION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA_PERMISSION && pendingWebPermissionRequest != null) {
            PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;
            if (grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                req.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            } else {
                req.deny();
            }
        }
    }

    @Override
    protected void onDestroy() {
        retryHandler.removeCallbacksAndMessages(null);
        if (connectivityManager != null && networkCallback != null) {
            try { connectivityManager.unregisterNetworkCallback(networkCallback); } catch (Exception ignored) {}
            networkCallback = null;
        }
        if (pendingWebPermissionRequest != null) {
            pendingWebPermissionRequest.deny();
            pendingWebPermissionRequest = null;
        }
        CookieManager.getInstance().flush();
        super.onDestroy();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (offlineView != null && offlineView.getVisibility() == View.VISIBLE) {
            if (isNetworkAvailable()) scheduleRetry(400);
            else updateOfflineStatus("");
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onStop() {
        super.onStop();
        CookieManager.getInstance().flush();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyFullscreen();
        }
    }

    @SuppressWarnings("deprecation")
    private void applyFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (offlineView != null && offlineView.getVisibility() == View.VISIBLE) {
            moveTaskToBack(true);
            return;
        }
        String url = webView != null ? webView.getUrl() : null;
        if (url != null && url.startsWith("file:///android_asset/")) {
            super.onBackPressed();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            moveTaskToBack(true);
        }
    }

    public class AndroidBridge {
        @JavascriptInterface
        public void saveServerUrl(String url) {
            final String clean = url == null ? "" : url.trim().replaceAll("/+$", "");
            if (clean.isEmpty() || !isHttpUrl(clean)) return;
            prefs.edit().putString(KEY_SERVER_URL, clean).apply();
            runOnUiThread(() -> {
                hideOfflineView();
                failedUrl = "";
                mainFrameFailed = false;
                webView.loadUrl(clean + "/mobile/");
            });
        }

        @JavascriptInterface
        public String getServerUrl() {
            String saved = prefs.getString(KEY_SERVER_URL, "").trim();
            return saved.isEmpty() ? DEFAULT_SERVER_URL : saved;
        }

        @JavascriptInterface
        public void openServerSetup() {
            runOnUiThread(() -> {
                hideOfflineView();
                webView.loadUrl(SETUP_ASSET);
            });
        }

        @JavascriptInterface
        public String getAppVersion() {
            return "1.2.2";
        }

        @JavascriptInterface
        public void fetchTikTokRoomIdAsync(final String reqId, final String rawUsername) {
            final String safeReqId = reqId == null ? "" : reqId;
            final String username = rawUsername == null ? "" : rawUsername.replaceAll("^@+", "").trim();
            Thread t = new Thread(() -> {
                JSONObject out = new JSONObject();
                try {
                    if (username.isEmpty()) {
                        out.put("ok", false);
                        out.put("error", "Chưa nhập tên kênh TikTok");
                    } else {
                        out = resolveTikTokRoomIdFromPhone(username);
                    }
                } catch (Exception e) {
                    try {
                        out.put("ok", false);
                        out.put("error", e.getMessage() == null ? "Lỗi tra Room ID" : e.getMessage());
                    } catch (Exception ignored) {}
                }
                final String payload = out.toString();
                runOnUiThread(() -> {
                    if (webView != null) {
                        String js = "window.__onAndroidRoomId && window.__onAndroidRoomId("
                                + JSONObject.quote(safeReqId) + ", "
                                + JSONObject.quote(payload) + ");";
                        webView.evaluateJavascript(js, null);
                    }
                });
            }, "tiktok-roomid-resolver");
            t.setDaemon(true);
            t.start();
        }
    }

    private String httpGetText(String urlStr, String cookieHeader) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
            conn.setRequestProperty("Accept", "text/html,application/json;q=0.9,*/*;q=0.8");
            conn.setRequestProperty("Accept-Language", "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7");
            conn.setRequestProperty("Referer", "https://www.tiktok.com/");
            if (cookieHeader != null && !cookieHeader.isEmpty()) {
                conn.setRequestProperty("Cookie", cookieHeader);
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 200 && code < 400 ? conn.getInputStream() : conn.getErrorStream();
            if (is == null) return "";
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                char[] buf = new char[4096];
                int n;
                int total = 0;
                while ((n = br.read(buf)) != -1 && total < 1024 * 1024) {
                    sb.append(buf, 0, n);
                    total += n;
                }
            }
            return code >= 200 && code < 400 ? sb.toString() : "";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private JSONObject resolveTikTokRoomIdFromPhone(String username) throws Exception {
        JSONObject res = new JSONObject();
        String enc = URLEncoder.encode(username, "UTF-8");
        boolean confirmedOffline = false;

        // Step A: TikTok api-live endpoint directly from phone residential IP (4G/WiFi)
        try {
            String apiUrl = "https://www.tiktok.com/api-live/user/room/?aid=1988&app_language=vi&app_name=tiktok_web&device_platform=web_pc&sourceType=54&uniqueId=" + enc;
            String body = httpGetText(apiUrl, "tt-target-idc=useast1a");
            if (body != null && body.startsWith("{")) {
                JSONObject json = new JSONObject(body);
                JSONObject data = json.optJSONObject("data");
                if (data != null) {
                    JSONObject liveRoom = data.optJSONObject("liveRoom");
                    JSONObject user = data.optJSONObject("user");
                    int status = liveRoom != null ? liveRoom.optInt("status", -1) : -1;
                    String roomId = user != null ? user.optString("roomId", "").replaceAll("\\D", "") : "";
                    if (roomId.isEmpty() && liveRoom != null) {
                        roomId = liveRoom.optString("roomId", "").replaceAll("\\D", "");
                    }
                    if (status == 4) {
                        confirmedOffline = true;
                    } else if (roomId.length() >= 10) {
                        res.put("ok", true);
                        res.put("roomId", roomId);
                        res.put("source", "api");
                        return res;
                    }
                }
            }
        } catch (Exception ignored) {}

        if (confirmedOffline) {
            res.put("ok", false);
            res.put("offline", true);
            res.put("error", "Kênh @" + username + " chưa phát LIVE trên TikTok");
            return res;
        }

        // Step B: Fallback to /@username/live HTML parsing from phone IP
        try {
            String htmlUrl = "https://www.tiktok.com/@" + enc + "/live";
            String html = httpGetText(htmlUrl, "");
            if (html != null && !html.isEmpty()) {
                Matcher statusM = Pattern.compile("\"liveRoom\"\\s*:\\s*\\{[^}]*\"status\"\\s*:\\s*4\\b").matcher(html);
                if (statusM.find()) {
                    res.put("ok", false);
                    res.put("offline", true);
                    res.put("error", "Kênh @" + username + " chưa phát LIVE trên TikTok");
                    return res;
                }
                Matcher roomM = Pattern.compile("\"roomId\"\\s*:\\s*\"(\\d{12,25})\"").matcher(html);
                if (roomM.find()) {
                    res.put("ok", true);
                    res.put("roomId", roomM.group(1));
                    res.put("source", "html");
                    return res;
                }
            }
        } catch (Exception ignored) {}

        res.put("ok", false);
        res.put("offline", false);
        res.put("error", "Không lấy được Room ID từ mạng điện thoại");
        return res;
    }
}
