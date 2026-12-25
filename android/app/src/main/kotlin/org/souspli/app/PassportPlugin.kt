package org.souspli.app

import android.nfc.NfcAdapter
import android.nfc.Tag
import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.souspli.passport.MrzKey
import org.souspli.passport.PassportReadError
import org.souspli.passport.PassportReader

/**
 * Reads a passport's chip for the page, once per call. What is read goes to the page that asked
 * and nowhere else: nothing is written to storage or to a log, and nothing is kept here after
 * the answer.
 */
@CapacitorPlugin(name = "Passport")
class PassportPlugin : Plugin(), NfcAdapter.ReaderCallback {
    private val main = Handler(Looper.getMainLooper())
    private var waiting: PluginCall? = null
    private var key: MrzKey? = null
    @Volatile private var busy = false
    private val giveUp = Runnable { finish { it.reject("No passport was found. Hold its photo page flat against the back of the phone.", "timeout") } }

    /** `nfc`: "ready", "off" (the phone has it, and it is switched off) or "none". */
    @PluginMethod
    fun support(call: PluginCall) {
        val adapter = NfcAdapter.getDefaultAdapter(context)
        call.resolve(JSObject().put("nfc", if (adapter == null) "none" else if (adapter.isEnabled) "ready" else "off"))
    }

    /** Waits for a passport and reads it. One at a time; `cancel` ends the wait. */
    @PluginMethod
    fun read(call: PluginCall) {
        val adapter = NfcAdapter.getDefaultAdapter(context) ?: return call.reject("This phone has no NFC.", "none")
        if (!adapter.isEnabled) return call.reject("NFC is switched off. Turn it on in the phone's settings.", "off")
        if (waiting != null) return call.reject("A passport is already being read.", "busy")
        val parsed = MrzKey.parse(call.getString("documentNumber") ?: "", call.getString("dateOfBirth") ?: "", call.getString("dateOfExpiry") ?: "")
        val k = parsed.getOrElse { return call.reject(it.message, "input") }
        key = k
        waiting = call
        // Only this app hears the chip while this is on, and no sound is made by the system.
        adapter.enableReaderMode(activity, this, NfcAdapter.FLAG_READER_NFC_A or NfcAdapter.FLAG_READER_NFC_B or NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK, null)
        main.postDelayed(giveUp, WAIT_MS)
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        finish { it.reject("Stopped.", "cancelled") }
        call.resolve()
    }

    /** On an NFC thread. */
    override fun onTagDiscovered(tag: Tag) {
        val k = key ?: return
        if (busy) return
        busy = true
        // Found: the wait for a passport is over, and the read has its own time limits.
        main.removeCallbacks(giveUp)
        try {
            val reading = PassportReader.read(tag, k) { step -> notifyListeners("step", JSObject().put("step", step)) }
            val answer = JSObject().put("sod", Base64.encodeToString(reading.sod, Base64.NO_WRAP)).put("dg1", Base64.encodeToString(reading.dg1, Base64.NO_WRAP))
            main.post { finish { it.resolve(answer) } }
        } catch (e: PassportReadError) {
            if (e.lost) {
                // Keep listening: putting the passport back is the cure.
                notifyListeners("step", JSObject().put("step", "lost"))
                main.postDelayed(giveUp, WAIT_MS)
            } else main.post { finish { it.reject(e.message, "failed") } }
        } catch (e: Exception) {
            main.post { finish { it.reject("The passport could not be read (${e.javaClass.simpleName}).", "failed") } }
        } finally {
            busy = false
        }
    }

    /** Leaving the app ends a read: the chip must not be listened for behind the user's back. */
    override fun handleOnPause() = finish { it.reject("Stopped.", "cancelled") }

    private fun finish(answer: (PluginCall) -> Unit) {
        main.removeCallbacks(giveUp)
        val call = waiting ?: return
        waiting = null
        key = null
        runCatching { NfcAdapter.getDefaultAdapter(context)?.disableReaderMode(activity) }
        answer(call)
    }

    private companion object {
        const val WAIT_MS = 60_000L
    }
}
