package com.fuqian.favourites;

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 把导出的数据文件交给系统分享面板（可分享到 QQ、微信等应用）。
 *
 * 前端用法：
 *   await window.Capacitor.Plugins.FileShare.shareFile({ filename, content, title })
 */
@CapacitorPlugin(name = "FileShare")
public class FileSharePlugin extends Plugin {

    @PluginMethod
    public void shareFile(PluginCall call) {
        try {
            String filename = call.getString("filename", "favourites-backup.json");
            String content = call.getString("content", "");
            String title = call.getString("title", "Favourites Manager");

            File dir = new File(getContext().getCacheDir(), "share");
            if (!dir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
            }
            File file = new File(dir, filename);
            FileOutputStream out = new FileOutputStream(file);
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.close();

            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                file
            );

            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.putExtra(Intent.EXTRA_SUBJECT, title);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(intent, title);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Share failed", e);
        }
    }
}
