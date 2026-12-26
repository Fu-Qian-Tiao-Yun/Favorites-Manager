package com.fuqian.favourites;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;

/**
 * 设备本地 HTTP 工具。
 *
 * 请求从用户手机自己的网络发出（移动/家用 IP），不经过 Cloudflare 等
 * 数据中心 IP，因此不会被 B 站等站点的风控拦住；同时原生请求也没有 CORS 限制。
 */
public final class NativeHttp {

    private static final String UA =
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
    private static final int TIMEOUT_MS = 10000;
    private static final int MAX_REDIRECTS = 5;
    /** 每个进程固定一个 buvid3 cookie（B 站接口需要） */
    private static final String BILI_COOKIE = "buvid3=" + UUID.randomUUID() + "infoc; b_nut=100";

    private NativeHttp() {}

    public static final class TextResult {
        public final int status;
        public final String contentType;
        public final String body;
        public final String finalUrl;

        TextResult(int status, String contentType, String body, String finalUrl) {
            this.status = status;
            this.contentType = contentType;
            this.body = body;
            this.finalUrl = finalUrl;
        }
    }

    public static final class ByteResult {
        public final int status;
        public final String contentType;
        public final byte[] bytes;

        ByteResult(int status, String contentType, byte[] bytes) {
            this.status = status;
            this.contentType = contentType;
            this.bytes = bytes;
        }
    }

    private static final class Conn {
        final HttpURLConnection conn;
        final String finalUrl;

        Conn(HttpURLConnection conn, String finalUrl) {
            this.conn = conn;
            this.finalUrl = finalUrl;
        }
    }

    private static String refererFor(String host) {
        if (host.endsWith("bilibili.com") || host.endsWith("b23.tv") || host.endsWith("hdslb.com")) {
            return "https://www.bilibili.com/";
        }
        if (host.endsWith("douyin.com") || host.endsWith("iesdouyin.com")) return "https://www.douyin.com/";
        if (host.endsWith("kuaishou.com") || host.endsWith("kuaishou.cn")) return "https://www.kuaishou.com/";
        if (host.endsWith("cctv.com") || host.endsWith("cctv.cn") || host.endsWith("cntv.cn")) return "https://tv.cctv.com/";
        return null;
    }

    private static HttpURLConnection open(String urlStr, boolean forImage) throws IOException {
        URL url = new URL(urlStr);
        String protocol = url.getProtocol().toLowerCase(Locale.ROOT);
        if (!protocol.equals("http") && !protocol.equals("https")) {
            throw new IOException("unsupported protocol");
        }
        String host = url.getHost().toLowerCase(Locale.ROOT);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(TIMEOUT_MS);
        conn.setReadTimeout(TIMEOUT_MS);
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", UA);
        conn.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
        if (forImage) {
            conn.setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");
        } else {
            conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8");
        }
        String referer = refererFor(host);
        if (referer != null) conn.setRequestProperty("Referer", referer);
        if (host.endsWith("bilibili.com") || host.endsWith("hdslb.com")) {
            conn.setRequestProperty("Cookie", BILI_COOKIE);
        }
        return conn;
    }

    /** 手动跟随重定向（HttpURLConnection 不会跟随 http→https 跨协议重定向）。 */
    private static Conn connectFollowing(String urlStr, boolean forImage) throws IOException {
        String current = urlStr;
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            HttpURLConnection conn = open(current, forImage);
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) throw new IOException("redirect without location");
                current = new URL(new URL(current), location).toString();
                continue;
            }
            return new Conn(conn, current);
        }
        throw new IOException("too many redirects");
    }

    private static byte[] readLimited(InputStream in, int maxBytes) throws IOException {
        if (in == null) return new byte[0];
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int total = 0;
            int n;
            while ((n = in.read(buffer)) != -1) {
                total += n;
                if (total > maxBytes) throw new IOException("body too large");
                out.write(buffer, 0, n);
            }
            return out.toByteArray();
        } finally {
            try {
                in.close();
            } catch (IOException ignored) {
                // ignore close errors
            }
        }
    }

    private static Charset charsetFromContentType(String contentType) {
        if (contentType != null) {
            String lower = contentType.toLowerCase(Locale.ROOT);
            int idx = lower.indexOf("charset=");
            if (idx >= 0) {
                String name = lower.substring(idx + 8).split(";")[0].trim().replace("\"", "");
                try {
                    return Charset.forName(name);
                } catch (Exception ignored) {
                    // fall back to UTF-8
                }
            }
        }
        return StandardCharsets.UTF_8;
    }

    /** 抓取页面 / JSON 文本（最多 maxChars 个字符）。 */
    public static TextResult fetchText(String urlStr, int maxChars) throws IOException {
        Conn c = connectFollowing(urlStr, false);
        try {
            int status = c.conn.getResponseCode();
            String contentType = c.conn.getContentType() != null ? c.conn.getContentType() : "";
            InputStream in = status >= 400 ? c.conn.getErrorStream() : c.conn.getInputStream();
            // UTF-8 中文最多 3 字节/字，按 4 倍字节上限读取
            byte[] bytes = readLimited(in, maxChars * 4);
            String body = new String(bytes, charsetFromContentType(contentType));
            if (body.length() > maxChars) body = body.substring(0, maxChars);
            return new TextResult(status, contentType, body, c.finalUrl);
        } finally {
            c.conn.disconnect();
        }
    }

    /** 抓取图片二进制（最多 maxBytes 字节）。 */
    public static ByteResult fetchBytes(String urlStr, int maxBytes) throws IOException {
        Conn c = connectFollowing(urlStr, true);
        try {
            int status = c.conn.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("upstream HTTP " + status);
            String contentType = c.conn.getContentType() != null ? c.conn.getContentType() : "image/jpeg";
            byte[] bytes = readLimited(c.conn.getInputStream(), maxBytes);
            return new ByteResult(status, contentType, bytes);
        } finally {
            c.conn.disconnect();
        }
    }
}
