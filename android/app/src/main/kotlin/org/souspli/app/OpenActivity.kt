package org.souspli.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import java.io.ByteArrayOutputStream

/** Where "Open with" and "Share" arrive.
 *
 *  Not MainActivity: another app may start this inside its own task, and a
 *  second MainActivity is a second page trying to open the one library. This
 *  one shows nothing. It reads the file while the sender's permission to read
 *  it certainly holds, brings the app's own page to the front, and is gone.
 *
 *  Any app can send anything here, so nothing is trusted: only a content:
 *  address is read, never a path, no more than MAX_BYTES of it, and the bytes
 *  go to admission like a file picked by hand. */
class OpenActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uri = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            else -> null
        }
        // Reopened from Recents, the same intent would come again.
        val again = savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0)
        if (uri == null || uri.scheme != "content" || again) return leave()
        Thread {
            Incoming.offer(read(uri))
            runOnUiThread(::leave)
        }.start()
    }

    private fun leave() {
        startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    private fun read(uri: Uri): Incoming.File = try {
        val out = ByteArrayOutputStream()
        var tooLarge = false
        contentResolver.openInputStream(uri)?.use {
            val buffer = ByteArray(64 * 1024)
            while (!tooLarge) {
                val n = it.read(buffer)
                if (n < 0) break
                out.write(buffer, 0, n)
                tooLarge = out.size() > MAX_BYTES
            }
        } ?: throw IllegalStateException("no stream")
        if (tooLarge) Incoming.File(null, "the file is too large to be a letter this phone can open")
        else Incoming.File(out.toByteArray(), null)
    } catch (e: Exception) {
        // SecurityException when the sender did not grant the read, among others.
        Incoming.File(null, "the file could not be read")
    }

    private companion object {
        /** A little over what a letter may be to be opened (src/worker/letters.ts). */
        const val MAX_BYTES = 20 * 1024 * 1024
    }
}

/** The one file waiting for the page, and who to tell when one comes. */
object Incoming {
    class File(val bytes: ByteArray?, val error: String?)

    private var waiting: File? = null
    private var link: String? = null
    private var tell: (() -> Unit)? = null

    /** A link the app was opened with (MainActivity): an invitation to a forum. */
    @Synchronized
    fun offerLink(url: String) {
        link = url
        tell?.invoke()
    }

    @Synchronized
    fun takeLink(): String? = link.also { link = null }

    @Synchronized
    fun offer(file: File) {
        waiting = file
        tell?.invoke()
    }

    @Synchronized
    fun take(): File? = waiting.also { waiting = null }

    @Synchronized
    fun listen(fn: (() -> Unit)?) {
        tell = fn
    }
}
