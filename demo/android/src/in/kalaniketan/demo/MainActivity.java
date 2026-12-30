package in.kalaniketan.demo;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Shows the bundled demo pages. Pages come only from the app itself; other links open outside it. */
public class MainActivity extends Activity {
    // Google reserves this name for pages packed inside apps, so it never reaches the internet.
    private static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/index.html";
    private static final int PICK = 1, SAVE = 2;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private Uri shot;
    private byte[] saving;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "KccApp");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Picker());
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost())) {
                String path = u.getPath() == null || u.getPath().length() < 2 ? "index.html" : u.getPath().substring(1);
                try { return new WebResourceResponse(type(path), path.matches(".*\\.(html|js|css|webmanifest)") ? "utf-8" : null, getAssets().open("www/" + path)); }
                catch (IOException e) { return none(); }
            }
            return "data".equals(u.getScheme()) || "blob".equals(u.getScheme()) ? null : none();
        }
        // Added in Android 7 (API 24), our minimum, but missing from the API 23 library we compile with, so no @Override.
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost())) return false;
            try { startActivity(new Intent("tel".equals(u.getScheme()) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u)); }
            catch (ActivityNotFoundException e) { say("No app on this phone can open that."); }
            return true;
        }
        private WebResourceResponse none() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0])); }
        private String type(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "text/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".woff2")) return "font/woff2";
            return p.endsWith(".webmanifest") ? "application/manifest+json" : "text/plain";
        }
    }

    private class Picker extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            shot = null;
            Intent ask = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
            if (params.isCaptureEnabled() && Build.VERSION.SDK_INT >= 29) { // older versions would need a storage permission, so they get the gallery
                ContentValues c = new ContentValues();
                c.put(MediaStore.MediaColumns.DISPLAY_NAME, "kalaniketan-" + System.currentTimeMillis() + ".jpg");
                c.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
                shot = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, c);
                if (shot != null) ask = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, shot).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }
            try { startActivityForResult(ask, PICK); }
            catch (ActivityNotFoundException e) { dropShot(); picking = null; say("No camera or gallery app was found."); return false; }
            return true;
        }
    }

    private void dropShot() { if (shot != null) getContentResolver().delete(shot, null, null); shot = null; }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK) {
            Uri got = result != RESULT_OK ? null : shot != null ? shot : data == null ? null : data.getData();
            if (got == null) dropShot();
            if (picking != null) picking.onReceiveValue(got == null ? null : new Uri[] { got });
            picking = null;
        } else if (code == SAVE) {
            if (result == RESULT_OK && data != null && data.getData() != null && saving != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) { out.write(saving); say("File saved"); }
                catch (IOException | RuntimeException e) { say("The file couldn’t be saved. Try another folder."); }
            }
            saving = null;
        }
    }

    private void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private class Bridge {
        @JavascriptInterface public void save(final String name, final String mime, final String base64) {
            runOnUiThread(new Runnable() { @Override public void run() {
                saving = Base64.decode(base64, Base64.DEFAULT);
                try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), SAVE); }
                catch (ActivityNotFoundException e) { saving = null; say("This phone has no Files app to save with."); }
            } });
        }
    }
}
