package local.pgrstory.reader;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.stream.Collectors;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

public final class MainActivity extends Activity {
    private static final int FOLDER = 1, EXPORT = 2, IMPORT = 3, UPLOAD = 4, OLDEST_WEBVIEW = 111;
    private static final String MENU = "local.pgrstory.reader.MENU", FORMAT = "pgr-story-progress";
    private FrameLayout root;
    private WebView page;
    private View full;
    private WebChromeClient.CustomViewCallback leaveFull;
    private android.webkit.ValueCallback<Uri[]> upload;
    private SharedPreferences settings;
    private Library library;
    private Folder downloads;
    private Chapters chapters;
    private Computer computer;
    private volatile boolean stopDownload;

    // --- start ---
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        settings = getSharedPreferences("client", MODE_PRIVATE);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.night));
        setContentView(root);
        layoutBehindBars();
        File outside = getExternalFilesDir(null);
        downloads = new Folder(new File(outside == null ? getFilesDir() : outside, "resources"));
        library = new Library(new Packaged(getAssets()));
        try { chapters = new Chapters(getAssets()); }
        catch (IOException | JSONException error) { throw new IllegalStateException("The APK was built without the exported reader", error); }
        connect();
        if (Build.VERSION.SDK_INT >= 33)
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        library.bridge = bridge(backup());
        openPage(settings.getString("last", "/"));
        checkWebView();
        if (MENU.equals(getIntent().getAction())) root.post(this::menu);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (MENU.equals(intent.getAction())) menu();
    }

    private void connect() {
        library.others.clear();
        library.others.add(downloads);
        String tree = settings.getString("tree", null), address = settings.getString("address", null);
        if (tree != null) {
            Tree found = null;
            try { found = Tree.find(getContentResolver(), Uri.parse(tree), chapters.release, chapters.effects); }
            catch (RuntimeException revoked) { android.util.Log.w("PGR", "folder", revoked); }
            if (found != null) library.others.add(found);
        }
        computer = null;
        if (address != null) {
            computer = new Computer(address, settings.getString("key", ""), downloads);
            library.others.add(computer);
        }
    }

    private boolean economy() {
        String choice = settings.getString("quality", "auto");
        if (!choice.equals("auto")) return choice.equals("low");
        ActivityManager manager = getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        manager.getMemoryInfo(memory);
        return manager.isLowRamDevice() || memory.totalMem < 3_500_000_000L;
    }

    private String bridge(JSONObject restore) {
        try (InputStream in = getResources().openRawResource(R.raw.bridge)) {
            return "const restore=" + restore + ",economy=" + economy() + ";\n" + read(in);
        } catch (IOException impossible) { throw new IllegalStateException(impossible); }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void openPage(String address) {
        page = new WebView(this);
        page.setBackgroundColor(Color.TRANSPARENT);
        WebSettings web = page.getSettings();
        web.setJavaScriptEnabled(true);
        web.setDomStorageEnabled(true);
        web.setMediaPlaybackRequiresUserGesture(false);
        web.setAllowFileAccess(false);
        web.setAllowContentAccess(false);
        web.setUseWideViewPort(true);
        web.setTextZoom(100);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        page.addJavascriptInterface(new Native(), "PGRNative");
        page.setWebViewClient(new Client());
        page.setWebChromeClient(new Chrome());
        root.addView(page, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        page.loadUrl(Library.ORIGIN + address);
    }

    private void checkWebView() {
        PackageInfo info = WebView.getCurrentWebViewPackage();
        String version = info == null ? "0" : info.versionName;
        android.util.Log.i("PGR", "WebView " + version);
        String major = version.replaceAll("\\D.*", "");
        if (!major.isEmpty() && Integer.parseInt(major) >= OLDEST_WEBVIEW || version.equals(settings.getString("warned", null))) return;
        settings.edit().putString("warned", version).apply();
        say("系统 WebView 版本过旧",
            "现在是 " + version + "，需要 " + OLDEST_WEBVIEW + " 或更新的版本。请在应用商店更新“Android System WebView”，否则画面可能不正常。");
    }

    public final class Native {
        @JavascriptInterface public void lock(String kind) {
            runOnUiThread(() -> setRequestedOrientation(kind.startsWith("landscape") ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : kind.startsWith("portrait") ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_FULL_USER));
        }
        @JavascriptInterface public void unlock() {
            runOnUiThread(() -> setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER));
        }
    }

    private final class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return library.answer(request); }
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (url.startsWith(Library.ORIGIN + "/")) return false;
            browse(url);
            return true;
        }
        // The saved copy is for the first page only; a later page already has the newer progress.
        @Override public void onPageFinished(WebView view, String url) { library.bridge = bridge(null); }
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            android.util.Log.w("PGR", "page process gone, crashed " + detail.didCrash());
            leaveFullscreen();
            root.removeView(view);
            view.destroy();
            library.bridge = bridge(backup());
            openPage(settings.getString("last", "/"));
            return true;
        }
    }

    private void browse(String url) {
        if (!url.startsWith("https://") && !url.startsWith("http://")) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (android.content.ActivityNotFoundException none) { Toast.makeText(this, "没有可以打开网页的应用", Toast.LENGTH_SHORT).show(); }
    }

    // --- screen ---
    private void layoutBehindBars() {
        WindowManager.LayoutParams window = getWindow().getAttributes();
        if (Build.VERSION.SDK_INT >= 28) window.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30
            ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        getWindow().setAttributes(window);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        // Normal pages stay clear of the bars and the cutout. Fullscreen runs to the edges; the reader's own styles keep text clear there.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets keyboard = insets.getInsets(WindowInsets.Type.ime()), bars = full != null ? Insets.NONE
                    : insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
            } else if (full != null) view.setPadding(0, 0, 0, 0);
            else view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
    }

    @SuppressWarnings("deprecation")
    private void bars(boolean hidden) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (hidden) bars.hide(WindowInsets.Type.systemBars()); else bars.show(WindowInsets.Type.systemBars());
        } else getWindow().getDecorView().setSystemUiVisibility(!hidden ? View.SYSTEM_UI_FLAG_VISIBLE
            : View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
              | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        root.requestApplyInsets();
    }

    private final class Chrome extends WebChromeClient {
        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            if (full != null) { callback.onCustomViewHidden(); return; }
            full = view;
            leaveFull = callback;
            root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            bars(true);
        }
        @Override public void onHideCustomView() { leaveFullscreen(); }
        @Override public boolean onShowFileChooser(WebView view, android.webkit.ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (upload != null) upload.onReceiveValue(null);
            upload = callback;
            startActivityForResult(params.createIntent(), UPLOAD);
            return true;
        }
    }

    private void leaveFullscreen() {
        if (full == null) return;
        root.removeView(full);
        full = null;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        bars(false);
        leaveFull.onCustomViewHidden();
    }

    @SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { back(); }

    /** Panel, then fullscreen, then the previous page, then the directory, then the client menu. */
    private void back() {
        page.evaluateJavascript("window.PGRClient?.back()", used -> {
            if ("true".equals(used)) return;
            if (full != null) leaveFullscreen();
            else if (page.canGoBack()) page.goBack();
            else if (!"/".equals(path())) { page.loadUrl(Library.ORIGIN + "/"); }
            else menu();
        });
    }

    private String path() {
        String url = page.getUrl();
        return url == null || !url.startsWith(Library.ORIGIN + "/") ? "/" : url.substring(Library.ORIGIN.length());
    }

    // --- leaving and coming back ---
    @Override protected void onPause() {
        super.onPause();
        String path = path();
        if (!path.startsWith(Library.BLANK)) settings.edit().putString("last", path).apply();
        savedProgress(text -> {
            try { write(new File(getFilesDir(), "progress.json"), text); }
            catch (IOException error) { android.util.Log.w("PGR", "progress copy", error); }
        });
        page.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        page.onResume();
        if (full != null) bars(true);
    }

    @Override protected void onDestroy() {
        stopDownload = true;
        page.destroy();
        super.onDestroy();
    }

    private interface Text { void use(String text); }

    private void savedProgress(Text next) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        String at = format.format(new Date());
        page.evaluateJavascript("window.PGRClient?.collect('" + at + "')", value -> {
            try {
                // evaluateJavascript returns a JSON string holding the JSON text.
                Object parsed = new JSONTokener(value).nextValue();
                if (!(parsed instanceof String)) return;
                String items = (String) parsed;
                next.use(new JSONObject().put("format", FORMAT).put("version", 1).put("savedAt", at).put("items", new JSONObject(items)).toString());
            } catch (JSONException error) { android.util.Log.w("PGR", "progress", error); }
        });
    }

    private JSONObject backup() {
        try (InputStream in = new FileInputStream(new File(getFilesDir(), "progress.json"))) { return progress(read(in)); }
        catch (IOException | JSONException absent) { return null; }
    }

    private static JSONObject progress(String text) throws JSONException {
        JSONObject data = new JSONObject(text), items = data.getJSONObject("items");
        if (!FORMAT.equals(data.getString("format")) || data.getInt("version") != 1) throw new JSONException("format");
        for (Iterator<String> keys = items.keys(); keys.hasNext(); ) if (!(items.get(keys.next()) instanceof String)) throw new JSONException("items");
        return data;
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16 * 1024];
        for (int count; (count = in.read(buffer)) >= 0; ) out.write(buffer, 0, count);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static void write(File file, String text) throws IOException {
        File part = new File(file.getPath() + ".new");
        try (OutputStream out = new FileOutputStream(part)) { out.write(text.getBytes(StandardCharsets.UTF_8)); }
        if (!part.renameTo(file)) throw new IOException("rename");
    }

    // --- client menu ---
    private void say(String title, String text) { new AlertDialog.Builder(this).setTitle(title).setMessage(text).setPositiveButton("知道了", null).show(); }

    private void menu() {
        String quality = settings.getString("quality", "auto");
        String[] items = {"从电脑读取资源", "从手机文件夹读取资源", "下载章节", "清空已下载的资源", "导出阅读进度", "导入阅读进度",
            "画质：" + (quality.equals("auto") ? "自动" + (economy() ? "（现在是省电）" : "") : quality.equals("low") ? "省电" : "完整"), "退出"};
        Runnable[] actions = {this::askComputer, this::askFolder, this::askChapter, this::askClear, this::askExport, this::askImport, this::nextQuality, this::finish};
        new AlertDialog.Builder(this).setTitle(R.string.client_menu).setItems(items, (dialog, which) -> actions[which].run()).setNegativeButton("继续阅读", null).show();
    }

    private void askComputer() {
        int gap = Math.round(20 * getResources().getDisplayMetrics().density);
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(gap, gap / 2, gap, 0);
        EditText address = new EditText(this), key = new EditText(this);
        address.setHint("电脑地址，例如 192.168.1.5:8960");
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setText(settings.getString("address", ""));
        key.setHint("配对码");
        key.setInputType(InputType.TYPE_CLASS_NUMBER);
        key.setText(settings.getString("key", ""));
        form.addView(address);
        form.addView(key);
        new AlertDialog.Builder(this).setTitle("从电脑读取资源").setView(form)
            .setMessage("在电脑客户端的“资源”菜单打开“共享给手机”，把显示的地址和配对码填在这里。读过的图片和声音会留在手机上。")
            .setNeutralButton("不使用电脑", (dialog, which) -> { settings.edit().remove("address").remove("key").apply(); connect(); page.reload(); })
            .setNegativeButton("取消", null)
            .setPositiveButton("连接", (dialog, which) -> {
                Computer next;
                String typed = address.getText().toString(), code = key.getText().toString().trim();
                try { next = new Computer(typed, code, downloads); }
                catch (IllegalArgumentException error) { say("地址不对", error.getMessage()); return; }
                new Thread(() -> {
                    String problem = next.test();
                    runOnUiThread(() -> {
                        if (isDestroyed()) return;
                        if (problem != null) { say("没有连上", problem); return; }
                        settings.edit().putString("address", typed.trim()).putString("key", code).apply();
                        connect();
                        page.reload();
                        Toast.makeText(this, "已连接电脑", Toast.LENGTH_SHORT).show();
                    });
                }).start();
            }).show();
    }

    private void askFolder() { start(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), FOLDER); }
    private void askExport() {
        start(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, "剧情阅读进度-" + new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date()) + ".json"), EXPORT);
    }
    private void askImport() { start(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), IMPORT); }
    private void start(Intent intent, int request) {
        if (request != FOLDER) intent.addCategory(Intent.CATEGORY_OPENABLE);
        try { startActivityForResult(intent, request); }
        catch (android.content.ActivityNotFoundException none) { say("没有完成", "这台设备没有系统文件选择器。"); }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == UPLOAD) {
            if (upload != null) upload.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            upload = null;
            return;
        }
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri == null) return;
        if (request == FOLDER) useFolder(uri);
        else if (request == EXPORT) savedProgress(text -> {
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                Toast.makeText(this, "进度已导出", Toast.LENGTH_SHORT).show();
            } catch (IOException | RuntimeException error) { say("没有导出", String.valueOf(error.getMessage())); }
        });
        else useProgress(uri);
    }

    private void useFolder(Uri tree) {
        if (Tree.find(getContentResolver(), tree, chapters.release, chapters.effects) == null) {
            say("这里没有资源包", "请选择从电脑复制过来的文件夹 " + chapters.release + "，或者它外面的文件夹。");
            return;
        }
        getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        settings.edit().putString("tree", tree.toString()).apply();
        connect();
        page.reload();
        Toast.makeText(this, "已使用这个文件夹", Toast.LENGTH_SHORT).show();
    }

    private void useProgress(Uri uri) {
        JSONObject data;
        try (InputStream in = getContentResolver().openInputStream(uri)) { data = progress(read(in)); }
        catch (IOException | JSONException | RuntimeException error) { say("没有导入", "这不是进度文件。"); return; }
        new AlertDialog.Builder(this).setTitle("用这份进度覆盖现在的进度？")
            .setMessage("保存时间：" + data.optString("savedAt") + "\n文件里没有的项目保持不变。")
            .setNegativeButton("取消", null)
            .setPositiveButton("导入", (dialog, which) -> {
                // The next page writes it before the reader starts, see bridge.js.
                library.bridge = bridge(data);
                page.clearHistory();
                page.loadUrl(Library.ORIGIN + "/");
            }).show();
    }

    private void askChapter() {
        if (computer == null) { say("还没有连接电脑", "请先选“从电脑读取资源”。"); return; }
        List<Chapters.Chapter> list = chapters.all.stream().filter(chapter -> !chapter.included && chapter.files > 0).collect(Collectors.toList());
        String[] names = list.stream().map(chapter -> chapter.title + "\n" + chapter.category + "　" + megabytes(chapter.bytes)).toArray(String[]::new);
        new AlertDialog.Builder(this).setTitle("下载章节").setItems(names, (dialog, which) -> download(list.get(which))).setNegativeButton("取消", null).show();
    }

    private void download(Chapters.Chapter chapter) {
        stopDownload = false;
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(chapter.title).setMessage("正在准备…").setCancelable(false)
            .setNegativeButton("停止", (ignored, which) -> stopDownload = true).show();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        Computer from = computer;
        new Thread(() -> {
            String outcome;
            long[] shown = {0};
            try {
                chapters.download(chapter, library, downloads, from, (done, total) -> {
                    long now = System.currentTimeMillis();
                    if (now - shown[0] < 250) return;
                    shown[0] = now;
                    runOnUiThread(() -> dialog.setMessage(megabytes(done) + " / " + megabytes(total)));
                }, () -> stopDownload);
                outcome = stopDownload ? "已停止。下次会接着下载。" : "下载完成，不连电脑也能读。";
            } catch (IOException | JSONException error) { outcome = "没有下完：" + error.getMessage() + "\n下次会接着下载。"; }
            String text = outcome;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                if (full == null) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                dialog.dismiss();
                say(chapter.title, text);
            });
        }).start();
    }

    private void askClear() {
        new Thread(() -> {
            long size = downloads.size();
            runOnUiThread(() -> { if (!isDestroyed()) new AlertDialog.Builder(this).setTitle("清空已下载的资源？")
                .setMessage("会释放 " + megabytes(size) + "。安装包自带的章节和阅读进度不受影响。")
                .setNegativeButton("取消", null)
                .setPositiveButton("清空", (dialog, which) -> new Thread(downloads::clear).start()).show(); });
        }).start();
    }

    private void nextQuality() {
        String now = settings.getString("quality", "auto");
        settings.edit().putString("quality", now.equals("auto") ? "low" : now.equals("low") ? "full" : "auto").apply();
        library.bridge = bridge(null);
        page.reload();
        menu();
    }

    private static String megabytes(long bytes) { return String.format(Locale.ROOT, bytes >= 1L << 30 ? "%.1f GB" : "%.0f MB", bytes / (bytes >= 1L << 30 ? 1073741824.0 : 1048576.0)); }
}
