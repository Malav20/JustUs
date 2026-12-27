import UIKit
import Capacitor
import WebKit
import AVFoundation
import MediaPlayer

class MainViewController: CAPBridgeViewController, WKScriptMessageHandler {
    private var floatingHubButton: UIButton?
    private var hubDragOrigin: CGPoint = .zero
    private var hubDidDrag = false
    private let hubClickThreshold: CGFloat = 10
    private var hubButtonCheck: DispatchWorkItem?
    private static let streamingSites = ["primevideo.com", "amazon.com", "netflix.com", "youtube.com"]

    private var deviceVolumeObservation: NSKeyValueObservation?
    private var volumeView: MPVolumeView?
    private var volumeViewCleanup: DispatchWorkItem?

    private let safariDesktopUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"

    // YouTube's content security policy blocks <script> tags from other hosts (and, on
    // newer iOS, plain-string script URLs), but it allows fetch + eval.
    private static let overlayLoader = """
    (function() {
        if (window.__JUSTUS_PARTY_OVERLAY_LOADED__) {
            if (typeof window.__JUSTUS_ENSURE_MOUNTED__ === 'function') window.__JUSTUS_ENSURE_MOUNTED__();
            return;
        }
        if (window.__JUSTUS_OVERLAY_LOADING__) return;
        window.__JUSTUS_OVERLAY_LOADING__ = true;
        window.__JUSTUS_NATIVE_IOS__ = true;

        var url = 'https://just-us-web.vercel.app/party-overlay.js?t=' + Date.now();
        var policy = null;
        try {
            policy = window.trustedTypes ? window.trustedTypes.createPolicy('justus-loader', {
                createScript: function(s) { return s; },
                createScriptURL: function(s) { return s; }
            }) : null;
        } catch (e) {}
        function done() { window.__JUSTUS_OVERLAY_LOADING__ = false; }
        function loadWithFetch() {
            fetch(url)
                .then(function(res) {
                    if (!res.ok) throw new Error('HTTP ' + res.status);
                    return res.text();
                })
                .then(function(code) { (0, eval)(policy ? policy.createScript(code) : code); })
                .catch(function(err) { console.warn('[JustUS] Overlay failed to load:', err); })
                .then(done);
        }
        var s = document.createElement('script');
        s.onload = done;
        s.onerror = loadWithFetch;
        s.src = policy ? policy.createScriptURL(url) : url;
        (document.head || document.documentElement).appendChild(s);
    })();
    """

    override func viewDidLoad() {
        super.viewDidLoad()
        
        usePlaybackAudioSession()
        AVCaptureDevice.requestAccess(for: .video) { granted in
            print("[JustUS] Camera permission granted: \(granted)")
        }
        
        NotificationCenter.default.addObserver(self, selector: #selector(handleAudioRouteChange), name: AVAudioSession.routeChangeNotification, object: nil)
        deviceVolumeObservation = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async { self?.sendAudioState() }
        }
        
        if let webView = self.webView {
            webView.customUserAgent = safariDesktopUserAgent
            webView.configuration.allowsInlineMediaPlayback = true
            webView.configuration.allowsAirPlayForMediaPlayback = true
            webView.configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
            webView.configuration.mediaTypesRequiringUserActionForPlayback = []
            webView.configuration.websiteDataStore = WKWebsiteDataStore.default()
            webView.allowsBackForwardNavigationGestures = true
            webView.configuration.userContentController.add(self, name: "streamAuth")
            webView.configuration.userContentController.add(self, name: "wakeLock")
            webView.configuration.userContentController.add(self, name: "prepareCallAudio")
            webView.configuration.userContentController.add(self, name: "callAudio")
            let userScript = WKUserScript(source: Self.overlayLoader, injectionTime: .atDocumentEnd, forMainFrameOnly: true)
            webView.configuration.userContentController.addUserScript(userScript)
            
            webView.addObserver(self, forKeyPath: #keyPath(WKWebView.url), options: .new, context: nil)
        }
        
        setupFloatingHubButton()
    }

    // MARK: - Call audio

    /// Normal viewing: full media volume. The call session below is quieter, so it must
    /// not be active unless the mic is on.
    private func usePlaybackAudioSession() {
        guard AVAudioSession.sharedInstance().category != .playback else { return }
        setAudioSession(.playback, mode: .moviePlayback, options: [.mixWithOthers])
    }

    /// Only while the mic is on.
    private func useCallAudioSession() {
        setAudioSession(.playAndRecord, mode: .videoChat, options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .mixWithOthers])
    }

    private func setAudioSession(_ category: AVAudioSession.Category, mode: AVAudioSession.Mode, options: AVAudioSession.CategoryOptions) {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(category, mode: mode, options: options)
            try session.setActive(true, options: [])
        } catch {
            print("[JustUS] AVAudioSession setup: \(error.localizedDescription)")
        }
    }

    /// Tells the overlay the device volume, and whether sound plays in the user's ears
    /// (no echo, so the call does not need echo cancelling).
    private func sendAudioState() {
        let session = AVAudioSession.sharedInstance()
        let personalPorts: Set<AVAudioSession.Port> = [.headphones, .bluetoothA2DP, .bluetoothHFP, .bluetoothLE]
        let onHeadphones = session.currentRoute.outputs.contains { personalPorts.contains($0.portType) }
        let script = "window.__JUSTUS_ON_AUDIO_STATE__ && window.__JUSTUS_ON_AUDIO_STATE__({ volume: \(session.outputVolume), headphones: \(onHeadphones) });"
        webView?.evaluateJavaScript(script, completionHandler: nil)
    }

    /// iPhones ignore volume changes made by a web page, so the overlay's video slider
    /// moves the device volume instead. MPVolumeView is the only public way to set it.
    private func setDeviceVolume(_ value: Float) {
        let volumeView = self.volumeView ?? MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 100, height: 40))
        if volumeView.superview == nil {
            // It only works inside the view hierarchy. Keep it off screen, and remove it
            // soon after, because it also hides the system volume indicator.
            view.addSubview(volumeView)
            self.volumeView = volumeView
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            let slider = volumeView.subviews.compactMap { $0 as? UISlider }.first
            slider?.value = value
        }

        volumeViewCleanup?.cancel()
        let cleanup = DispatchWorkItem { [weak self] in
            self?.volumeView?.removeFromSuperview()
            self?.volumeView = nil
            self?.sendAudioState()
        }
        volumeViewCleanup = cleanup
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0, execute: cleanup)
    }

    private func handleCallAudio(_ message: [String: Any]) {
        switch message["action"] as? String {
        case "ready": // the overlay just loaded, so no call is running
            usePlaybackAudioSession()
            sendAudioState()
        case "release":
            usePlaybackAudioSession()
        case "setVolume":
            if let value = message["value"] as? Double {
                setDeviceVolume(Float(min(max(value, 0), 1)))
            }
        default:
            break
        }
    }

    @objc private func handleAudioRouteChange(_ notification: Notification) {
        // Do NOT reconfigure AVAudioSession on route changes — it interrupts WKWebView
        // camera capture when the mic is enabled mid-call.
        DispatchQueue.main.async { self.sendAudioState() }
    }
    
    deinit {
        NotificationCenter.default.removeObserver(self)
        webView?.removeObserver(self, forKeyPath: #keyPath(WKWebView.url))
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "streamAuth")
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "wakeLock")
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "prepareCallAudio")
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "callAudio")
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }
    
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "streamAuth",
           let dict = message.body as? [String: Any],
           let urlString = dict["url"] as? String,
           let url = URL(string: urlString) {
            DispatchQueue.main.async {
                var request = URLRequest(url: url)
                request.setValue(self.safariDesktopUserAgent, forHTTPHeaderField: "User-Agent")
                self.webView?.load(request)
            }
        } else if message.name == "wakeLock",
                  let dict = message.body as? [String: Any],
                  let keepAwake = dict["keepAwake"] as? Bool {
            DispatchQueue.main.async {
                UIApplication.shared.isIdleTimerDisabled = keepAwake
            }
        } else if message.name == "prepareCallAudio" {
            DispatchQueue.main.async {
                self.useCallAudioSession()
            }
        } else if message.name == "callAudio", let dict = message.body as? [String: Any] {
            DispatchQueue.main.async {
                self.handleCallAudio(dict)
            }
        }
    }
    
    private func setupFloatingHubButton() {
        let btn = UIButton(type: .system)
        btn.translatesAutoresizingMaskIntoConstraints = false
        
        var config = UIButton.Configuration.filled()
        config.title = " ◀ JustUS Hub "
        config.baseBackgroundColor = UIColor(red: 0.07, green: 0.08, blue: 0.13, alpha: 0.92)
        config.baseForegroundColor = .white
        config.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 14, bottom: 8, trailing: 14)
        config.cornerStyle = .capsule
        btn.configuration = config
        
        btn.layer.borderWidth = 1.0
        btn.layer.borderColor = UIColor.white.withAlphaComponent(0.25).cgColor
        btn.layer.shadowColor = UIColor.black.cgColor
        btn.layer.shadowOpacity = 0.45
        btn.layer.shadowOffset = CGSize(width: 0, height: 4)
        btn.layer.shadowRadius = 8
        
        btn.addTarget(self, action: #selector(didTapHubButton), for: .touchUpInside)

        let pan = UIPanGestureRecognizer(target: self, action: #selector(handleHubPan(_:)))
        btn.addGestureRecognizer(pan)
        
        self.view.addSubview(btn)
        self.floatingHubButton = btn
        btn.isHidden = true
        
        NSLayoutConstraint.activate([
            btn.topAnchor.constraint(equalTo: self.view.safeAreaLayoutGuide.topAnchor, constant: 14),
            btn.leadingAnchor.constraint(equalTo: self.view.leadingAnchor, constant: 16),
            btn.heightAnchor.constraint(equalToConstant: 38)
        ])
    }
    
    @objc private func handleHubPan(_ gesture: UIPanGestureRecognizer) {
        guard let btn = floatingHubButton else { return }
        let superview = self.view!

        switch gesture.state {
        case .began:
            hubDragOrigin = btn.center
            hubDidDrag = false
        case .changed:
            let translation = gesture.translation(in: superview)
            if hypot(translation.x, translation.y) >= hubClickThreshold {
                hubDidDrag = true
            }
            var newCenter = CGPoint(x: hubDragOrigin.x + translation.x, y: hubDragOrigin.y + translation.y)
            let halfW = btn.bounds.width / 2
            let halfH = btn.bounds.height / 2
            let safeFrame = superview.safeAreaLayoutGuide.layoutFrame
            newCenter.x = max(safeFrame.minX + halfW, min(safeFrame.maxX - halfW, newCenter.x))
            newCenter.y = max(safeFrame.minY + halfH, min(safeFrame.maxY - halfH, newCenter.y))
            btn.center = newCenter
        case .ended:
            // The pan cancels the button's own tap, so a barely moved finger is handled here
            if !hubDidDrag {
                didTapHubButton()
            }
            gesture.setTranslation(.zero, in: superview)
        default:
            break
        }
    }

    @objc private func didTapHubButton() {
        if let targetUrl = URL(string: "https://just-us-web.vercel.app/mobile") {
            webView?.load(URLRequest(url: targetUrl))
        }
    }
    
    override func observeValue(forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey : Any]?, context: UnsafeMutableRawPointer?) {
        if keyPath == #keyPath(WKWebView.url), let webView = self.webView, let currentUrl = webView.url {
            let host = currentUrl.host ?? ""
            let isStreamingSite = Self.streamingSites.contains { host == $0 || host.hasSuffix("." + $0) }
            let isOwnPage = host.isEmpty || host == "just-us-web.vercel.app"
            
            DispatchQueue.main.async {
                if isStreamingSite {
                    webView.evaluateJavaScript(Self.overlayLoader, completionHandler: nil)
                }
                if isOwnPage {
                    self.hubButtonCheck?.cancel()
                    self.floatingHubButton?.isHidden = true
                } else {
                    self.checkHubButton()
                }
            }
        }
    }

    // The controls on the page have a Home button. This one is the way out of pages without them,
    // such as sign-in pages.
    private func checkHubButton() {
        hubButtonCheck?.cancel()
        let check = DispatchWorkItem { [weak self] in
            self?.webView?.evaluateJavaScript("window.__JUSTUS_HAS_HOME__ === true") { result, _ in
                guard let self = self, let btn = self.floatingHubButton else { return }
                let pageHasHome = (result as? Bool) ?? false
                btn.isHidden = pageHasHome
                if !pageHasHome { self.view.bringSubviewToFront(btn) }
            }
        }
        hubButtonCheck = check
        DispatchQueue.main.asyncAfter(deadline: .now() + 6, execute: check)
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }
}
