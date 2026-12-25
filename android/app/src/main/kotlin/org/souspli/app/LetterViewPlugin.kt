package org.souspli.app

import android.util.Base64
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.webkit.WebViewFeature
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import org.souspli.container.Attachment
import org.souspli.container.Layer
import org.souspli.container.LetterContainer
import kotlin.math.roundToInt

/**
 * Shows one letter: its program in a WebView of its own (LetterContainer), over
 * the part of the screen the page gives it. The page keeps the header, so who
 * signed a letter is never drawn by the letter. src/platform/letter-view.ts.
 */
@CapacitorPlugin(name = "LetterView")
class LetterViewPlugin : Plugin() {
    private var shown: LetterContainer? = null

    override fun load() {
        // The profiles of letters read last time. They cannot be deleted while
        // in use, so this is the one moment for it.
        activity.runOnUiThread {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) runCatching { LetterContainer.deleteOldProfiles() }
        }
    }

    /** Whether this phone can keep a letter off the network, and if not, why. */
    @PluginMethod
    fun support(call: PluginCall) {
        val missing = Layer.missing(context)
        call.resolve(
            JSObject()
                .put("ok", missing.isEmpty())
                .put("webView", Layer.version(context))
                .put("needs", Layer.MIN_WEBVIEW)
                .put("missing", JSArray(missing))
        )
    }

    /**
     * Send everything this app's web views ask for to a proxy where nothing
     * listens, except these hosts: the relays the app itself talks to. It
     * holds for the whole app, which is why the exceptions are needed.
     */
    @PluginMethod
    fun guard(call: PluginCall) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) return call.reject("no proxy override")
        val hosts = (call.getArray("except") ?: JSArray()).toList<String>().filter { HOST.matches(it) }
        activity.runOnUiThread { LetterContainer.setDeadProxy(true, context, hosts) { call.resolve() } }
    }

    @PluginMethod
    fun open(call: PluginCall) {
        val missing = Layer.missing(context)
        if (missing.isNotEmpty()) return call.reject("this phone cannot keep a letter off the network: ${missing.joinToString()}")
        val html = call.getString("html")?.let(::bytes) ?: return call.reject("no program")
        val args = call.getObject("args") ?: return call.reject("no args")
        val attachments = LinkedHashMap<String, Attachment>()
        val list = call.getArray("attachments") ?: JSArray()
        for (i in 0 until list.length()) {
            val a = list.getJSONObject(i)
            attachments[a.getString("name")] = Attachment(a.getString("mime"), bytes(a.getString("data")))
        }
        activity.runOnUiThread {
            closeNow()
            val container = LetterContainer(
                activity, html, argsScript(args), attachments, Layer.entries.toSet(),
                // Reading a letter gives it nothing to ask for.
                onEmit = { _, _ -> },
                onLoaded = { notifyListeners("loaded", JSObject()) },
                onGone = { activity.runOnUiThread { closeNow(); notifyListeners("gone", JSObject()) } }
            )
            shown = container
            stage().addView(container.view, frame(call))
            container.open()
            call.resolve()
        }
    }

    /** The page moved or resized the place it keeps for the letter. */
    @PluginMethod
    fun place(call: PluginCall) {
        activity.runOnUiThread {
            shown?.view?.layoutParams = frame(call)
            call.resolve()
        }
    }

    @PluginMethod
    fun close(call: PluginCall) {
        activity.runOnUiThread {
            closeNow()
            call.resolve()
        }
    }

    override fun handleOnDestroy() = closeNow()

    private fun closeNow() {
        val container = shown ?: return
        shown = null
        (container.view.parent as? ViewGroup)?.removeView(container.view)
        container.close()
    }

    private fun stage(): FrameLayout = activity.findViewById(android.R.id.content)

    /** The page's rectangle, in its own units, as a place on the screen. */
    private fun frame(call: PluginCall): FrameLayout.LayoutParams {
        val page = bridge.webView
        val scale = page.width / (call.getDouble("pageWidth") ?: page.width.toDouble()).coerceAtLeast(1.0)
        val px = { name: String -> ((call.getDouble(name) ?: 0.0) * scale).roundToInt() }
        val at = IntArray(2).also(page::getLocationInWindow)
        val origin = IntArray(2).also(stage()::getLocationInWindow)
        return FrameLayout.LayoutParams(px("width").coerceAtLeast(0), px("height").coerceAtLeast(0)).apply {
            gravity = Gravity.TOP or Gravity.START
            leftMargin = at[0] - origin[0] + px("x")
            topMargin = at[1] - origin[1] + px("y")
        }
    }

    private fun bytes(base64: String): ByteArray = Base64.decode(base64, Base64.DEFAULT)

    /**
     * JavaScript that makes the letter's args afresh each time it is asked.
     * JSON cannot carry bytes or large whole numbers, so those travel beside it
     * with the path to where each belongs (src/shared/args-json.ts).
     */
    private fun argsScript(a: JSObject): String {
        val q = { name: String -> JSONObject.quote(a.getString(name) ?: "null") }
        return """
            (() => {
              const box = { v: JSON.parse(${q("json")}) };
              const put = (path, value) => {
                let at = box, key = 'v';
                for (const next of path) { at = at[key]; key = next; }
                at[key] = value;
              };
              for (const [path, b64] of JSON.parse(${q("bytes")})) put(path, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
              for (const [path, digits] of JSON.parse(${q("big")})) put(path, BigInt(digits));
              return box.v;
            })()
        """.trimIndent()
    }

    companion object {
        private val HOST = Regex("^[A-Za-z0-9.-]{1,253}$")
    }
}
