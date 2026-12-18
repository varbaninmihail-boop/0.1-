package ru.kabany.grushhub;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.ArrayList;

// Всё приложение - это наш сайт внутри WebView. База и логика на сервере,
// поэтому друзья и чаты общие у всех, кто зашёл с телефона или с компа.
public class MainActivity extends Activity {

    static final String SITE = "https://cubemaster.pythonanywhere.com/";
    static final String HOST = "cubemaster.pythonanywhere.com";

    WebView web;
    PermissionRequest waiting;          // сайт попросил микрофон/камеру, ждём ответа от Android
    ValueCallback<Uri[]> fileCallback;  // сайт открыл выбор файла (аватарка, фон грушарика)

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);  // sessionStorage нужен заставке
        s.setMediaPlaybackRequiresUserGesture(false);  // чтобы звонок было слышно сразу
        CookieManager.getInstance().setAcceptCookie(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (HOST.equals(Uri.parse(url).getHost())) return false;
                // чужие ссылки открываем в обычном браузере
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                ArrayList<String> need = new ArrayList<>();
                for (String r : request.getResources()) {
                    if (r.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) need.add(Manifest.permission.RECORD_AUDIO);
                    if (r.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) need.add(Manifest.permission.CAMERA);
                }
                ArrayList<String> ask = new ArrayList<>();
                for (String p : need) {
                    if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) ask.add(p);
                }
                if (ask.isEmpty()) {
                    request.grant(request.getResources());
                } else {
                    waiting = request;
                    requestPermissions(ask.toArray(new String[0]), 1);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), 2);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.loadUrl(SITE);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (waiting == null) return;
        boolean ok = true;
        for (int r : results) if (r != PackageManager.PERMISSION_GRANTED) ok = false;
        if (ok) waiting.grant(waiting.getResources());
        else waiting.deny();  // сайт сам напишет «нет доступа к микрофону»
        waiting = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == 2 && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();  // чтобы не разлогинивало после закрытия
    }
}
