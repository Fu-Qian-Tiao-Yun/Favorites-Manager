package com.fuqian.favourites;

import android.net.Uri;
import android.util.LruCache;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * 拦截 WebView 里的封面图片请求：
 *   https://localhost/__native_img?url=<encoded image url>
 *
 * 由原生代码用设备网络抓取图片后直接返回：绕过 CORS 和防盗链，
 * 也不经过 Cloudflare。其余请求交回 Capacitor 默认处理。
 */
public class NativeImageWebViewClient extends BridgeWebViewClient {

    private static final int MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    private static final String IMAGE_PATH = "/__native_img";

    // 简单的内存缓存（最多 16MB），避免滚动时重复抓取同一张封面
    private final LruCache<String, CachedImage> cache = new LruCache<String, CachedImage>(16 * 1024 * 1024) {
        @Override
        protected int sizeOf(String key, CachedImage value) {
            return value.bytes.length;
        }
    };

    public NativeImageWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        try {
            Uri uri = request != null ? request.getUrl() : null;
            if (uri != null && IMAGE_PATH.equals(uri.getPath())) {
                return serveImage(uri.getQueryParameter("url"));
            }
        } catch (Exception ignored) {
            // 出错时交回 Capacitor 默认处理
        }
        return super.shouldInterceptRequest(view, request);
    }

    private WebResourceResponse serveImage(String target) {
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Cache-Control", "public, max-age=86400");
        if (target == null || !(target.startsWith("http://") || target.startsWith("https://"))) {
            return errorResponse(headers);
        }
        CachedImage image = cache.get(target);
        if (image == null) {
            try {
                NativeHttp.ByteResult result = NativeHttp.fetchBytes(target, MAX_IMAGE_BYTES);
                image = new CachedImage(result.contentType, result.bytes);
                cache.put(target, image);
            } catch (IOException e) {
                return errorResponse(headers);
            }
        }
        String mime = "image/jpeg";
        if (image.contentType != null && !image.contentType.isEmpty()) {
            mime = image.contentType.split(";")[0].trim();
        }
        return new WebResourceResponse(
            mime,
            null,
            200,
            "OK",
            headers,
            new ByteArrayInputStream(image.bytes)
        );
    }

    private WebResourceResponse errorResponse(Map<String, String> headers) {
        return new WebResourceResponse(
            "text/plain",
            "utf-8",
            502,
            "Bad Gateway",
            headers,
            new ByteArrayInputStream(new byte[0])
        );
    }

    private static final class CachedImage {
        final String contentType;
        final byte[] bytes;

        CachedImage(String contentType, byte[] bytes) {
            this.contentType = contentType;
            this.bytes = bytes;
        }
    }
}
