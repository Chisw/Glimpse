package app.glimpse;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;

final class TemplateRenderer implements AutoCloseable {
    private static final String ORIGIN = "https://glimpse.invalid";

    interface Callback {
        void ready(String png, String name, String warning);
        void failed(String message);
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final JSONObject fonts;
    private final WebView web;
    private boolean loaded;
    private boolean closed;
    private int generation;
    private Callback pending;
    private String script;

    TemplateRenderer(Context context, JSONObject fonts) {
        this.fonts = fonts;
        web = new WebView(context);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Result(), "Snapshot");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                try {
                    if ((ORIGIN + "/renderer.html").equals(url)) return asset(context, "renderer.html", "text/html");
                    if ((ORIGIN + "/renderer.js").equals(url)) return asset(context, "renderer.js", "application/javascript");
                    if ((ORIGIN + "/logo.png").equals(url)) return asset(context, "logo.png", "image/png");
                    if (url.startsWith(ORIGIN + "/remote-image?")) {
                        // Serve validated image bytes at the renderer origin so the canvas remains readable.
                        String source = request.getUrl().getQueryParameter("src");
                        if (source != null) return RemoteImage.open(source);
                    }
                    if (url.startsWith(ORIGIN + "/fonts/")) {
                        return new WebResourceResponse("application/octet-stream", null,
                                FontLibrary.openFace(context, fonts, request.getUrl().getPath()));
                    }
                } catch (IOException ignored) {
                    // The renderer can fall back when an asset is unavailable.
                }
                return new WebResourceResponse("text/plain", "UTF-8", null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (closed || !url.equals(ORIGIN + "/renderer.html")) return;
                loaded = true;
                evaluate();
            }
        });
        web.loadUrl(ORIGIN + "/renderer.html");
    }

    String fontRevision() {
        return fonts.optString("revision");
    }

    void render(String json, String data, Callback callback) {
        int token = ++generation;
        pending = callback;
        JSONArray faces = fonts.optJSONArray("faces");
        script = "window.renderTemplate(" + token + "," + jsString(json) + "," + jsString(data) + ","
                + (faces == null ? "[]" : jsSafe(faces.toString())) + ")";
        evaluate();
        main.postDelayed(() -> {
            Callback result = take(token);
            if (result != null) result.failed("渲染超时，请检查图片或字体资源，或更新 Android System WebView");
        }, 20000);
    }

    private void evaluate() {
        if (!loaded || script == null) return;
        web.evaluateJavascript(script, null);
        script = null;
    }

    private Callback take(int token) {
        if (closed || token != generation) return null;
        Callback result = pending;
        pending = null;
        script = null;
        return result;
    }

    private static WebResourceResponse asset(Context context, String name, String mime) throws IOException {
        return new WebResourceResponse(mime, "UTF-8", context.getAssets().open(name));
    }

    private static String jsString(String text) {
        return jsSafe(JSONObject.quote(text));
    }

    private static String jsSafe(String text) {
        return text.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    private final class Result {
        @JavascriptInterface
        public void ready(int token, String png, String name, String warning) {
            main.post(() -> {
                Callback callback = take(token);
                if (callback != null) callback.ready(png, name, warning);
            });
        }

        @JavascriptInterface
        public void failed(int token, String message) {
            main.post(() -> {
                Callback callback = take(token);
                if (callback != null) callback.failed(message);
            });
        }
    }

    @Override
    public void close() {
        closed = true;
        pending = null;
        script = null;
        main.removeCallbacksAndMessages(null);
        web.removeJavascriptInterface("Snapshot");
        web.destroy();
    }
}
