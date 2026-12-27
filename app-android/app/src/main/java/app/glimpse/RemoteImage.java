package app.glimpse;

import android.graphics.BitmapFactory;
import android.os.SystemClock;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.Collections;

final class RemoteImage {
    private static final int MAX_BYTES = 4 * 1024 * 1024;
    private static final long MAX_PIXELS = 8_000_000;
    private static final int TIMEOUT_MS = 5000;

    private RemoteImage() {}

    static WebResourceResponse open(String source) throws IOException {
        try {
            return download(new URL(source));
        } catch (SocketTimeoutException timeout) {
            // A cold network connection can time out before the first widget render.
            return download(new URL(source));
        }
    }

    private static WebResourceResponse download(URL url) throws IOException {
        long deadline = SystemClock.elapsedRealtime() + TIMEOUT_MS;
        for (int redirects = 0; redirects <= 3; redirects++) {
            String protocol = url.getProtocol();
            if ((!protocol.equals("http") && !protocol.equals("https"))
                    || url.getHost().isEmpty() || url.getUserInfo() != null) {
                throw new IOException("图片地址必须是 HTTP 或 HTTPS");
            }

            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            try {
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setConnectTimeout(remaining(deadline));
                connection.setReadTimeout(remaining(deadline));
                connection.setRequestProperty("Accept", "image/png, image/jpeg, image/webp");
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = connection.getHeaderField("Location");
                    if (location == null || location.isEmpty()) throw new IOException("图片重定向缺少地址");
                    url = new URL(url, location);
                    continue;
                }
                if (status < 200 || status >= 300) throw new IOException("图片请求失败 HTTP " + status);
                if (connection.getContentLength() > MAX_BYTES) throw new IOException("图片超过 4 MiB");

                try (InputStream in = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    while (true) {
                        remaining(deadline);
                        int count = in.read(buffer);
                        if (count == -1) break;
                        if (bytes.size() + count > MAX_BYTES) throw new IOException("图片超过 4 MiB");
                        bytes.write(buffer, 0, count);
                    }
                    return response(bytes.toByteArray());
                }
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("图片重定向次数过多");
    }

    private static int remaining(long deadline) throws IOException {
        long millis = deadline - SystemClock.elapsedRealtime();
        if (millis <= 0) throw new SocketTimeoutException("图片请求超时");
        return (int) millis;
    }

    private static WebResourceResponse response(byte[] bytes) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        String mime = bounds.outMimeType;
        if (!"image/png".equals(mime) && !"image/jpeg".equals(mime) && !"image/webp".equals(mime)) {
            throw new IOException("仅支持 PNG、JPEG 或 WebP 图片");
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0
                || (long) bounds.outWidth * bounds.outHeight > MAX_PIXELS) {
            throw new IOException("图片尺寸超出限制");
        }
        return new WebResourceResponse(mime, null, 200, "OK",
                Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(bytes));
    }
}
