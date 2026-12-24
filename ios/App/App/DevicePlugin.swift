import Capacitor
import UIKit
import UniformTypeIdentifiers

/// Small things the phone does and a page cannot (src/platform/device.ts).
@objc(DevicePlugin)
public class DevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DevicePlugin"
    public let jsName = "Device"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "copy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shield", returnType: CAPPluginReturnPromise)
    ]

    private var shielded = false
    private var cover: UIView?

    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(hide), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(show), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    /// A secret stays on this phone: it is not offered to the person's other
    /// Apple devices through the shared clipboard.
    @objc func copy(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let secret = call.getBool("secret") ?? false
        DispatchQueue.main.async {
            UIPasteboard.general.setItems(
                [[UTType.utf8PlainText.identifier: text]],
                options: secret ? [.localOnly: true] : [:]
            )
            call.resolve()
        }
    }

    /// While on, the app is covered whenever it is not in front, so the screen
    /// is not seen among recent apps. An iPhone gives an app no way to refuse a
    /// screenshot, so that part of the promise is Android's alone.
    @objc func shield(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            self.shielded = on
            if !on { self.show() }
            call.resolve()
        }
    }

    @objc private func hide() {
        guard shielded, cover == nil, let window = bridge?.viewController?.view.window else { return }
        let view = UIView(frame: window.bounds)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = UIColor(red: 0xC6 / 255.0, green: 0x71 / 255.0, blue: 0x39 / 255.0, alpha: 1)
        window.addSubview(view)
        cover = view
    }

    @objc private func show() {
        cover?.removeFromSuperview()
        cover = nil
    }
}
