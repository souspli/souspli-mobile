package org.souspli.app

import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Hands the page a file that OpenActivity received from another app. */
@CapacitorPlugin(name = "Incoming")
class IncomingPlugin : Plugin() {
    override fun load() = Incoming.listen { notifyListeners("arrived", JSObject()) }

    override fun handleOnDestroy() = Incoming.listen(null)

    /** The file that is waiting, once. Nothing waiting: an empty answer. */
    @PluginMethod
    fun take(call: PluginCall) {
        val file = Incoming.take() ?: return call.resolve(JSObject())
        val bytes = file.bytes ?: return call.reject(file.error ?: "the file could not be read")
        call.resolve(JSObject().put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)))
    }
}
