package com.fuqian.favourites;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShareReceiverPlugin.class);
        registerPlugin(NativeHttpPlugin.class);
        registerPlugin(FileSharePlugin.class);
        super.onCreate(savedInstanceState);
        // 封面图片走原生抓取（不走 Cloudflare，也不受 CORS/防盗链影响）
        getBridge().setWebViewClient(new NativeImageWebViewClient(getBridge()));
    }
}
