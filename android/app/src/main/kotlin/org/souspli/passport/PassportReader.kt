package org.souspli.passport

import android.nfc.Tag
import android.nfc.TagLostException
import android.nfc.tech.IsoDep
import android.util.Log
import java.security.Security
import net.sf.scuba.smartcards.CardServiceException
import net.sf.scuba.smartcards.IsoDepCardService
import org.bouncycastle.jce.provider.BouncyCastleProvider
import org.jmrtd.BACKey
import org.jmrtd.PassportService
import org.jmrtd.lds.CardAccessFile
import org.jmrtd.lds.PACEInfo

/** What a proof is made from: the passport's signed list of hashes, and its data page as the chip holds it. */
class PassportReading(val sod: ByteArray, val dg1: ByteArray)

/** Why a read stopped. [lost] means the passport moved away, and holding it there again may work. */
class PassportReadError(message: String, val lost: Boolean = false) : Exception(message)

/**
 * Reads the two files a passport proof needs from an ICAO passport chip, with JMRTD. Reduced
 * from the NFC ID tools' reader: nothing else is read (no photo, no other data group), nothing is
 * checked here (the proof is what checks it) and nothing is written anywhere.
 *
 * Blocks for a few seconds: call it on the NFC callback thread. Logs step names and error
 * classes only, never what was typed or read.
 */
object PassportReader {
    private const val TAG = "SouspliPassport"
    private const val TIMEOUT_MS = 5000

    /** Android's own provider named "BC" lacks curves passports use to open the chip. The full
     *  one takes its place, once, the first time a passport is read. */
    private val provider by lazy {
        Security.removeProvider("BC")
        Security.insertProviderAt(BouncyCastleProvider(), 1)
    }

    fun read(tag: Tag, key: MrzKey, onStep: (String) -> Unit): PassportReading {
        provider
        val isoDep = IsoDep.get(tag) ?: throw PassportReadError("That is not a passport chip.")
        var step = "connecting"
        fun enter(next: String) {
            step = next
            Log.i(TAG, "step $next")
            onStep(next)
        }
        val card = IsoDepCardService(isoDep)
        try {
            enter("connecting")
            isoDep.timeout = TIMEOUT_MS
            card.open()
            val service = PassportService(card, PassportService.NORMAL_MAX_TRANSCEIVE_LENGTH, PassportService.DEFAULT_MAX_BLOCKSIZE, false, false)
            service.open()

            enter("unlocking")
            val bacKey = BACKey(key.documentNumber, key.dateOfBirth, key.dateOfExpiry)
            val pace = tryPace(service, bacKey)
            service.sendSelectApplet(pace)
            if (!pace) service.doBAC(bacKey)

            enter("reading")
            val sod = service.file(PassportService.EF_SOD)
            val dg1 = service.file(PassportService.EF_DG1)
            return PassportReading(sod, dg1)
        } catch (e: PassportReadError) {
            throw e
        } catch (e: Exception) {
            Log.w(TAG, "failed at $step: ${e.javaClass.simpleName} ${swOf(e)}")
            throw when {
                isTagLost(e) -> PassportReadError("The passport moved away. Hold it still against the phone.", lost = true)
                step == "unlocking" -> PassportReadError("The chip did not unlock. Check the document number and the two dates.")
                else -> PassportReadError("Reading stopped while $step (${e.javaClass.simpleName} ${swOf(e)}).".replace(" )", ")"))
            }
        } finally {
            runCatching { card.close() }
        }
    }

    /** Tries each way of PACE the chip offers. False: use the older BAC. */
    private fun tryPace(service: PassportService, bacKey: BACKey): Boolean {
        val infos =
            try {
                CardAccessFile(service.getInputStream(PassportService.EF_CARD_ACCESS, PassportService.DEFAULT_MAX_BLOCKSIZE)).securityInfos.filterIsInstance<PACEInfo>()
            } catch (e: Exception) {
                if (isTagLost(e)) throw e
                return false
            }
        for (info in infos) {
            try {
                service.doPACE(bacKey, info.objectIdentifier, PACEInfo.toParameterSpec(info.parameterId), info.parameterId)
                return true
            } catch (e: Exception) {
                if (isTagLost(e)) throw e
                Log.i(TAG, "PACE ${info.objectIdentifier} failed (${e.javaClass.simpleName} ${swOf(e)})")
            }
        }
        return false
    }

    private fun PassportService.file(fid: Short): ByteArray = getInputStream(fid, PassportService.DEFAULT_MAX_BLOCKSIZE).use { it.readBytes() }

    private fun isTagLost(e: Throwable): Boolean = generateSequence(e) { it.cause }.any { it is TagLostException }

    private fun swOf(e: Throwable): String =
        (e as? CardServiceException)?.sw?.takeIf { it != CardServiceException.SW_NONE && it > 0 }?.let { "SW %04X".format(it and 0xFFFF) }.orEmpty()
}
