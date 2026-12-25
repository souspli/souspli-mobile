package org.souspli.app

import android.content.Intent
import android.net.Uri
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.ByteArrayOutputStream

/** A file another app handed over with "Open with" or "Share".
 *
 *  Any app can send one, so nothing here trusts it: the bytes go to the page,
 *  which gives them to admission like a file picked by hand. Only a content:
 *  address is read, never a path, and no more than MAX_BYTES of it. */
@CapacitorPlugin(name = "Incoming")
class IncomingPlugin : Plugin() {
    private var waiting: Uri? = null

    override fun load() {
        consider(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) {
        if (consider(intent)) notifyListeners("arrived", JSObject())
    }

    private fun consider(intent: Intent?): Boolean {
        if (intent == null) return false
        // The same intent comes back when the app is reopened from Recents.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return false
        val uri = when (intent.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            else -> null
        }
        if (uri == null || uri.scheme != "content") return false
        waiting = uri
        return true
    }

    /** The file that is waiting, once. Nothing waiting: an empty answer. */
    @PluginMethod
    fun take(call: PluginCall) {
        val uri = waiting ?: return call.resolve(JSObject())
        waiting = null
        try {
            val out = ByteArrayOutputStream()
            val stream = context.contentResolver.openInputStream(uri) ?: return call.reject("the file could not be read")
            stream.use {
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = it.read(buffer)
                    if (n < 0) break
                    out.write(buffer, 0, n)
                    if (out.size() > MAX_BYTES) return call.reject("the file is too large to be a letter this phone can open")
                }
            }
            call.resolve(JSObject().put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)))
        } catch (e: Exception) {
            // SecurityException when the sender did not grant the read, among others.
            call.reject("the file could not be read")
        }
    }

    private companion object {
        /** A little over what a letter may be to be opened (src/worker/letters.ts). */
        const val MAX_BYTES = 20 * 1024 * 1024
    }
}
