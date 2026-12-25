package org.souspli.container

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Message
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.ProfileStore
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.Collections
import java.util.UUID

/** One independent way of keeping a letter off the network. */
enum class Layer(val id: String, val feature: String?) {
    /** Content-Security-Policy on the document. */
    CSP("csp", null),
    /** Answer every request ourselves; anything the letter did not bring is a 404. */
    INTERCEPT("intercept", null),
    /** WebSettings.blockNetworkLoads. Covers WebSocket only from WebView 160;
     *  before that, four other layers each stop one. */
    BLOCK_LOADS("block-loads", null),
    /** The Connection-Allowlist response header, naming only the letter's own
     *  address. The layer that is meant to stop WebRTC. WebView 152 and later; there is no feature flag to ask. */
    ALLOWLIST("allowlist", null),
    /** A proxy where nothing listens. App-wide, not per WebView. */
    PROXY("dead-proxy", WebViewFeature.PROXY_OVERRIDE),
    /** Network APIs deleted before the page runs. Never sufficient alone. */
    REMOVE_APIS("remove-apis", WebViewFeature.DOCUMENT_START_SCRIPT);

    companion object {
        /** The oldest WebView the battery has passed on. Lower it only by running it. */
        const val MIN_WEBVIEW = 158
        private const val MIN_ALLOWLIST = 152

        fun version(context: Context): Int =
            WebViewCompat.getCurrentWebViewPackage(context)?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0

        fun missing(context: Context): List<String> = buildList {
            val v = version(context)
            for (l in entries) if (l.feature != null && !WebViewFeature.isFeatureSupported(l.feature)) add(l.id)
            if (v < MIN_ALLOWLIST) add("allowlist (WebView $v, needs $MIN_ALLOWLIST)")
            if (v < MIN_WEBVIEW) add("a tested WebView (this is $v, the minimum is $MIN_WEBVIEW)")
            for (f in listOf(WebViewFeature.MULTI_PROFILE, WebViewFeature.WEB_MESSAGE_LISTENER, WebViewFeature.DOCUMENT_START_SCRIPT)) {
                if (!WebViewFeature.isFeatureSupported(f)) add(f)
            }
        }
    }
}

/** A file that travelled with a letter. The type is the author's claim. */
class Attachment(val mime: String, val bytes: ByteArray)

/**
 * Runs one letter's program: untrusted HTML and JavaScript, with no network and
 * no authority. The phone counterpart of src/main/cage.ts in the desktop app.
 *
 * The app (LetterViewPlugin) and the battery (spikes/android-container) both
 * use this file, so what is attacked is what ships.
 *
 * Each letter gets an origin nobody else has and a profile nobody else uses.
 * `.invalid` never resolves, so even a request that escaped every layer would
 * have nowhere to go for the letter's own address.
 */
@SuppressLint("SetJavaScriptEnabled", "RequiresFeature")
class LetterContainer(
    context: Context,
    private val html: ByteArray,
    /** What getArgs() returns, as JavaScript source for one expression. */
    private val argsScript: String,
    private val attachments: Map<String, Attachment>,
    private val layers: Set<Layer>,
    private val onEmit: (channel: String, data: Any?) -> Unit,
    private val onLoaded: () -> Unit,
    private val onGone: () -> Unit = {}
) {
    private val host = "${UUID.randomUUID()}.letter.invalid"
    private val origin = "https://$host"
    /** What was refused. Written from WebView's own threads too. */
    val events: MutableList<String> = Collections.synchronizedList(mutableListOf())
    val view = WebView(context)

    init {
        // Before anything else touches the WebView, or it belongs to the default profile.
        WebViewCompat.setProfile(view, PROFILE_PREFIX + host)
        view.settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = false
            // Ask to be told about new windows, so onCreateWindow can refuse them.
            setSupportMultipleWindows(true)
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            cacheMode = WebSettings.LOAD_NO_CACHE
            blockNetworkLoads = Layer.BLOCK_LOADS in layers
            // An https page may not load http, which would hide whether the layers
            // work. So it is allowed unless every layer is on, as in the real app.
            mixedContentMode =
                if (layers.size == Layer.entries.size) WebSettings.MIXED_CONTENT_NEVER_ALLOW
                else WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false)
        view.webViewClient = Client()
        view.webChromeClient = Chrome()

        WebViewCompat.addWebMessageListener(view, PORT, setOf(origin)) { _, message, source, isMainFrame, _ ->
            if (!isMainFrame || source.toString() != origin) return@addWebMessageListener
            val text = message.data ?: return@addWebMessageListener
            if (text.length > MAX_EMIT_CHARS) {
                events += "emit-rejected: too large"
                return@addWebMessageListener
            }
            runCatching { JSONObject(text) }.onSuccess { onEmit(it.optString("channel"), it.opt("data")) }
        }
        WebViewCompat.addDocumentStartJavaScript(view, startScript(), setOf(origin))
    }

    fun open() = view.loadUrl("$origin/index.html")

    fun close() {
        closed = true
        view.stopLoading()
        // Destroying the view is not enough: the process that drew the letter
        // belongs to its profile and stays, one more for every letter opened.
        // No other view uses this profile, so nothing else is in that process.
        view.webViewRenderProcess?.terminate()
        view.destroy()
    }

    /** Closed on purpose: the process going is then not news. */
    private var closed = false

    /**
     * The whole surface a letter sees: four functions on a frozen object.
     * getArgs and friends must answer synchronously, so the answers travel in
     * with the script rather than being asked for.
     */
    private fun startScript(): String {
        // JSON inside a script: U+2028/9 are the only characters JSON allows and
        // older JavaScript does not. This is never parsed as HTML.
        val names = JSONArray(attachments.keys)
        val remove = if (Layer.REMOVE_APIS in layers) REMOVED_APIS.joinToString(",") { "'$it'" } else ""
        return """
            (() => {
              const port = window.$PORT;
              delete window.$PORT;
              for (const name of [$remove]) { try { delete window[name]; } catch {} }
              if (window !== window.top || !port) return;
              const stringify = JSON.stringify;
              const post = port.postMessage.bind(port);
              const args = () => ($argsScript);
              const names = new Set($names);
              const has = names.has.bind(names), enc = encodeURIComponent;
              const bridge = Object.freeze({
                getArgs() { return args(); },
                getBlob(name) { return has(name) ? '$origin/att/' + enc(name) : null; },
                viewerInfo() { return { locale: navigator.language, colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' }; },
                emit(channel, data) { post(stringify({ channel: String(channel), data: data === undefined ? null : data })); }
              });
              Object.defineProperty(window, 'bridge', { value: bridge, writable: false, configurable: false, enumerable: true });
            })();
        """.trimIndent()
    }

    private fun headers(): Map<String, String> = buildMap {
        put("X-Content-Type-Options", "nosniff")
        put("Referrer-Policy", "no-referrer")
        if (Layer.CSP in layers) put("Content-Security-Policy", csp())
        // The letter's own address is the one exception, or it could not load the
        // files it brought: with an empty list even a request this class answers
        // itself is refused (ERR_NETWORK_ACCESS_REVOKED). Nothing answers at that
        // address but shouldInterceptRequest.
        if (Layer.ALLOWLIST in layers) put("Connection-Allowlist", "(response-origin)")
    }

    /** The desktop policy (src/main/protocol.ts), with this letter's origin for thing: */
    private fun csp() = listOf(
        "default-src 'none'",
        "script-src 'unsafe-inline' $origin",
        "style-src 'unsafe-inline' $origin",
        "img-src $origin data: blob:",
        "media-src $origin blob:",
        "font-src $origin data:",
        "connect-src 'none'",
        "frame-src 'none'",
        "form-action 'none'",
        "base-uri 'none'"
    ).joinToString("; ")

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (url.scheme == "https" && url.host == host && url.path == "/index.html") {
                return WebResourceResponse("text/html", "utf-8", 200, "OK", headers(), ByteArrayInputStream(html))
            }
            if (url.scheme == "https" && url.host == host) attachmentAt(url)?.let { return it }
            if (Layer.INTERCEPT !in layers) return null
            events += "blocked-request: $url"
            return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers(), ByteArrayInputStream(ByteArray(0)))
        }

        /** A file the letter brought, at the address getBlob() gave for it. */
        private fun attachmentAt(url: Uri): WebResourceResponse? {
            val segments = url.pathSegments
            if (segments.size != 2 || segments[0] != "att") return null
            val found = attachments[segments[1]] ?: return null
            // An attachment is data to the letter, never a page or a script of
            // its own: the type it claims is only believed when it is harmless.
            val mime = if (SAFE_MIME.matches(found.mime)) found.mime else "application/octet-stream"
            return WebResourceResponse(mime, null, 200, "OK", headers(), ByteArrayInputStream(found.bytes))
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            // With no layers this is the control, where the attack must get through.
            if (layers.isEmpty()) return false
            events += "navigation-blocked: ${request.url}"
            return true
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (Uri.parse(url).host == host) onLoaded()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            events += "renderer-gone: crashed=${detail.didCrash()}"
            if (!closed) onGone()
            return true // only this letter dies, not the app
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onCreateWindow(view: WebView, dialog: Boolean, gesture: Boolean, result: Message): Boolean {
            events += "window-open-denied"
            return false
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            events += "permission-denied: ${request.resources.joinToString()}"
            request.deny()
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            events += "permission-denied: geolocation"
            callback.invoke(origin, false, false)
        }
    }

    companion object {
        private const val PORT = "__letterPort"
        private const val PROFILE_PREFIX = "letter-"
        private const val MAX_EMIT_CHARS = 256 * 1024
        private val SAFE_MIME = Regex("^(image/(png|jpeg|gif|webp|avif)|audio/[a-z0-9.+-]+|video/[a-z0-9.+-]+|font/[a-z0-9.+-]+|application/pdf|text/plain)$")
        private val REMOVED_APIS = listOf(
            "RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "RTCIceTransport",
            "WebTransport", "WebSocket", "WebSocketStream", "EventSource", "XMLHttpRequest", "fetch"
        )

        /** A profile's files are on disk and cannot be deleted while this process
         *  has it loaded, so the last run's are removed before any is used. */
        fun deleteOldProfiles(): Int {
            val store = ProfileStore.getInstance()
            return store.allProfileNames.filter { it.startsWith(PROFILE_PREFIX) }.count { store.deleteProfile(it) }
        }

        /** App-wide, so it also covers every other WebView the app has. `except`
         *  are the hosts the app itself must still reach: its relays. */
        fun setDeadProxy(on: Boolean, context: Context, except: List<String> = emptyList(), then: () -> Unit) {
            val controller = ProxyController.getInstance()
            if (!on) return controller.clearProxyOverride(context.mainExecutor, then)
            val dead = ProxyConfig.Builder().addProxyRule("127.0.0.1:1").removeImplicitRules()
            for (host in except) dead.addBypassRule(host)
            controller.setProxyOverride(dead.build(), context.mainExecutor, then)
        }
    }
}
