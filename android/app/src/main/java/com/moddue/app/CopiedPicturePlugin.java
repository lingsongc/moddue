package com.moddue.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.Context;
import android.net.Uri;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** Reads a picture copied in another app, which the web view can't. Answers with nothing when no picture was copied. */
@CapacitorPlugin(name = "CopiedPicture")
public class CopiedPicturePlugin extends Plugin {
    /** The largest file Moddue takes. */
    private static final int MAX_BYTES = 50 * 1024 * 1024;

    @PluginMethod
    public void read(PluginCall call) {
        JSObject result = new JSObject();
        try {
            ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData copied = clipboard.getPrimaryClip();
            ContentResolver resolver = getContext().getContentResolver();
            for (int i = 0; copied != null && i < copied.getItemCount(); i++) {
                Uri uri = copied.getItemAt(i).getUri();
                // Only what another app shares, never a path that could name one of Moddue's own files.
                if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) continue;
                String type = resolver.getType(uri);
                if (type == null || !type.startsWith("image/")) continue;
                result.put("mimeType", type);
                result.put("data", Base64.encodeToString(readAll(resolver, uri), Base64.NO_WRAP));
                break;
            }
            call.resolve(result);
        } catch (IOException | RuntimeException e) {
            call.reject("The copied picture couldn't be read", "FAILED");
        }
    }

    private static byte[] readAll(ContentResolver resolver, Uri uri) throws IOException {
        try (InputStream in = resolver.openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) throw new IOException("No contents");
            byte[] buffer = new byte[64 * 1024];
            for (int count; (count = in.read(buffer)) > 0; ) {
                if (out.size() + count > MAX_BYTES) throw new IOException("Too large");
                out.write(buffer, 0, count);
            }
            return out.toByteArray();
        }
    }
}
