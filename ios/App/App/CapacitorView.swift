import SwiftUI
import Capacitor

/// The page, with the plugins that live in this app and not in a package.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(IdentityStorePlugin())
        bridge?.registerPluginInstance(DevicePlugin())
        bridge?.registerPluginInstance(IncomingPlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
