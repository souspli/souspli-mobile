import Capacitor
import Foundation

/// The link the app was opened with, waiting for the page: an invitation to a
/// forum, https://souspli.org/f#<hash> (App.swift hears of it).
enum IncomingLink {
    private static var waiting: String?
    static var tell: (() -> Void)?

    static func offer(_ url: URL?) {
        guard let url = url else { return }
        waiting = url.absoluteString
        tell?()
    }

    static func take() -> String? {
        defer { waiting = nil }
        return waiting
    }
}

/// Hands the page that link (src/platform/incoming.ts).
@objc(IncomingPlugin)
public class IncomingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IncomingPlugin"
    public let jsName = "Incoming"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        IncomingLink.tell = { [weak self] in self?.notifyListeners("arrived", data: [:]) }
    }

    /// The link that is waiting, once. Nothing waiting: an empty answer.
    @objc func take(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let link = IncomingLink.take() { call.resolve(["link": link]) } else { call.resolve() }
        }
    }
}
