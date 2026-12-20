import Capacitor
import Foundation
import Security
import UIKit

/// Keeps the person's private key (src/platform/identity.ts) in the Keychain,
/// readable only while the phone is unlocked and only on this phone: it is in
/// no backup, no transfer to a new phone, and not in iCloud Keychain.
///
/// A Keychain item outlives the app that made it. So that deleting Souspli
/// deletes the identity, as it does on Android and as the privacy policy says,
/// the first use after an install removes whatever an earlier install left.
@objc(IdentityStorePlugin)
public class IdentityStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IdentityStorePlugin"
    public let jsName = "IdentityStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)
    ]

    private static let service = "org.souspli.app.identity"
    private static let account = "identity"
    /// Kept with the app's own data, so it is gone when the app is deleted.
    private static let installed = "identity-store-installed"
    private let lock = NSLock()

    private struct KeychainError: Error { let status: OSStatus }

    private func query(_ account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.service,
            kSecAttrAccount as String: account,
            kSecAttrSynchronizable as String: false
        ]
    }

    /// nil only when there is no such item. Anything else it cannot read throws.
    private func read(_ account: String) throws -> Data? {
        var q = query(account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &out)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = out as? Data else { throw KeychainError(status: status) }
        return data
    }

    private func add(_ account: String, _ data: Data) throws {
        var q = query(account)
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(q as CFDictionary, nil)
        guard status == errSecSuccess else { throw KeychainError(status: status) }
    }

    private func forgetAnEarlierInstall() throws {
        let defaults = UserDefaults.standard
        if defaults.bool(forKey: Self.installed) { return }
        // Before the first unlock the app's settings read as empty, which would
        // look like a new install. Nothing is removed on that evidence.
        let unlocked = DispatchQueue.main.sync { UIApplication.shared.isProtectedDataAvailable }
        guard unlocked else { throw KeychainError(status: errSecInteractionNotAllowed) }
        let all: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Self.service,
            kSecAttrSynchronizable as String: false
        ]
        let status = SecItemDelete(all as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw KeychainError(status: status) }
        defaults.set(true, forKey: Self.installed)
    }

    // Never the contents, and never an answer that looks like "none yet".
    private func said(_ error: Error) -> String {
        "the key store said: \((error as? KeychainError)?.status ?? -1)"
    }

    /// {secretHex: null} only when there has never been an identity.
    @objc func load(_ call: CAPPluginCall) {
        lock.lock()
        defer { lock.unlock() }
        do {
            try forgetAnEarlierInstall()
            guard let data = try read(Self.account) else {
                call.resolve(["secretHex": NSNull()])
                return
            }
            guard let hex = String(data: data, encoding: .ascii) else { throw KeychainError(status: errSecDecode) }
            call.resolve(["secretHex": hex])
        } catch {
            call.reject(said(error))
        }
    }

    @objc func save(_ call: CAPPluginCall) {
        let hex = call.getString("secretHex") ?? ""
        guard hex.utf8.count == 64, hex.utf8.allSatisfy({ ($0 >= 48 && $0 <= 57) || ($0 >= 97 && $0 <= 102) }) else {
            call.reject("not a private key")
            return
        }
        lock.lock()
        defer { lock.unlock() }
        do {
            try forgetAnEarlierInstall()
            let data = Data(hex.utf8)
            if let held = try read(Self.account) {
                // The way back after a replacement, kept before anything changes.
                try add("\(Self.account).bak-\(Int64(Date().timeIntervalSince1970 * 1000))", held)
                let status = SecItemUpdate(query(Self.account) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
                guard status == errSecSuccess else { throw KeychainError(status: status) }
            } else {
                try add(Self.account, data)
            }
            call.resolve()
        } catch {
            call.reject(said(error))
        }
    }
}
