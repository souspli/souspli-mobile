package org.souspli.app;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Keeps the person's private key. It is encrypted by a key that the phone's
 * Keystore made and never gives out, in a file that is left out of backups and
 * device transfers: on another phone nothing could decrypt it.
 */
@CapacitorPlugin(name = "IdentityStore")
public class IdentityStorePlugin extends Plugin {

    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "souspli-identity";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final String FILE = "identity.enc";
    private static final int TAG_BITS = 128;

    private File file() {
        return new File(getContext().getNoBackupFilesDir(), FILE);
    }

    /** {secretHex: null} only when there has never been an identity. */
    @PluginMethod
    public synchronized void load(PluginCall call) {
        try {
            JSObject out = new JSObject();
            out.put("secretHex", exists() ? decrypt(new AtomicFile(file()).readFully()) : JSObject.NULL);
            call.resolve(out);
        } catch (IOException | GeneralSecurityException | RuntimeException e) {
            // Never the contents, and never an answer that looks like "none yet".
            call.reject("the key store said: " + e.getClass().getSimpleName());
        }
    }

    @PluginMethod
    public synchronized void save(PluginCall call) {
        String secretHex = call.getString("secretHex", "");
        if (secretHex == null || !secretHex.matches("[0-9a-f]{64}")) {
            call.reject("not a private key");
            return;
        }
        try {
            byte[] sealed = encrypt(secretHex);
            if (exists()) {
                // The way back after a replacement, encrypted as it was.
                File kept = new File(getContext().getNoBackupFilesDir(), FILE + ".bak-" + System.currentTimeMillis());
                write(kept, new AtomicFile(file()).readFully());
            }
            write(file(), sealed);
            call.resolve();
        } catch (IOException | GeneralSecurityException | RuntimeException e) {
            call.reject("the key store said: " + e.getClass().getSimpleName());
        }
    }

    /** AtomicFile keeps the old copy under another name while it writes. */
    private boolean exists() {
        return file().exists() || new File(file().getPath() + ".bak").exists();
    }

    private static void write(File to, byte[] bytes) throws IOException {
        AtomicFile f = new AtomicFile(to);
        FileOutputStream out = f.startWrite();
        try {
            out.write(bytes);
            f.finishWrite(out);
        } catch (IOException e) {
            f.failWrite(out);
            throw e;
        }
    }

    private static SecretKey existingKey() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return (SecretKey) store.getKey(ALIAS, null);
    }

    private static SecretKey keyForWriting() throws GeneralSecurityException, IOException {
        SecretKey held = existingKey();
        if (held != null) return held;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        maker.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return maker.generateKey();
    }

    /** One byte for the length of the IV, the IV, then the ciphertext. */
    private static byte[] encrypt(String text) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, keyForWriting());
        byte[] iv = cipher.getIV();
        byte[] body = cipher.doFinal(text.getBytes(StandardCharsets.US_ASCII));
        return ByteBuffer.allocate(1 + iv.length + body.length).put((byte) iv.length).put(iv).put(body).array();
    }

    private static String decrypt(byte[] sealed) throws GeneralSecurityException, IOException {
        SecretKey key = existingKey();
        if (key == null) throw new GeneralSecurityException("the key is gone");
        ByteBuffer in = ByteBuffer.wrap(sealed);
        byte[] iv = new byte[in.get()];
        in.get(iv);
        byte[] body = new byte[in.remaining()];
        in.get(body);
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
        return new String(cipher.doFinal(body), StandardCharsets.US_ASCII);
    }
}
