package com.fuqian.favourites;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 原生 HTTP 抓取插件（Android 端封面提取用）。
 *
 * 用法（前端）：
 *   await window.Capacitor.Plugins.NativeHttp.fetchPage({ url })
 * 返回 { ok, status, contentType, body, finalUrl } 或 { ok: false, error }。
 *
 * 请求走设备自己的网络，不经过 Cloudflare，所以不会被 B 站等站点风控拦截。
 */
@CapacitorPlugin(name = "NativeHttp")
public class NativeHttpPlugin extends Plugin {

    private static final int MAX_BODY_CHARS = 3 * 1024 * 1024;

    @PluginMethod
    public void fetchPage(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "invalid url");
            call.resolve(ret);
            return;
        }
        // 网络请求放到独立线程，避免阻塞 WebView 的 JS 桥线程
        new Thread(() -> call.resolve(fetchPageSync(url))).start();
    }

    private JSObject fetchPageSync(String url) {
        JSObject ret = new JSObject();
        try {
            NativeHttp.TextResult result = NativeHttp.fetchText(url, MAX_BODY_CHARS);
            ret.put("ok", true);
            ret.put("status", result.status);
            ret.put("contentType", result.contentType);
            ret.put("finalUrl", result.finalUrl);
            ret.put("body", result.body);
        } catch (Exception e) {
            ret.put("ok", false);
            ret.put("error", e.getMessage() != null ? e.getMessage() : "fetch failed");
        }
        return ret;
    }
}
