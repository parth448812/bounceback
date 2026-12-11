import UIKit
import AVFoundation
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Tech Spec §8: ambient audio respects the silent switch and mixes with other audio.
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

    // UIScene life cycle (required when building with the iOS 27 SDK): see SceneDelegate.swift.
    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// Tells the web app when another app is playing audio (Spotify, Apple Music, a video mini player),
/// so our music can step aside while sound effects keep playing (GDD §14, Tech Spec §7.6).
/// "Playing" = the silence hint AND isOtherAudioPlaying: an app that is paused but keeps its audio
/// session active leaves the hint on, so the hint alone kept our music off after a pause. The state
/// is re-checked on the hint notification, on becoming active, and every second while active
/// (a pause from Control Center sends nothing while our app is only inactive).
@objc(AudioSessionPlugin)
public class AudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AudioSessionPlugin"
    public let jsName = "AudioSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "otherAudioPlaying", returnType: CAPPluginReturnPromise)
    ]
    private var last: Bool?
    private var timer: Timer?

    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(check),
                           name: AVAudioSession.silenceSecondaryAudioHintNotification,
                           object: AVAudioSession.sharedInstance())
        center.addObserver(self, selector: #selector(becameActive),
                           name: UIApplication.didBecomeActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(enteredBackground),
                           name: UIApplication.didEnterBackgroundNotification, object: nil)
        startPolling()
    }

    private static func otherAudio() -> Bool {
        let session = AVAudioSession.sharedInstance()
        return session.secondaryAudioShouldBeSilencedHint && session.isOtherAudioPlaying
    }

    @objc func otherAudioPlaying(_ call: CAPPluginCall) {
        let playing = AudioSessionPlugin.otherAudio()
        last = playing
        call.resolve(["playing": playing])
    }

    @objc private func check() {
        let playing = AudioSessionPlugin.otherAudio()
        if playing == last { return }
        last = playing
        notifyListeners("otherAudio", data: ["playing": playing])
    }

    @objc private func becameActive() {
        check()
        startPolling()
    }

    @objc private func enteredBackground() {
        timer?.invalidate()
        timer = nil
    }

    private func startPolling() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.timer == nil else { return }
            let t = Timer(timeInterval: 1.0, repeats: true) { [weak self] _ in self?.check() }
            t.tolerance = 0.3
            RunLoop.main.add(t, forMode: .common)
            self.timer = t
        }
    }
}

/// The app's bridge view controller (SceneDelegate makes it the window root): registers the local plugins.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AudioSessionPlugin())
        // StoreKit 2 purchases (StorePlugin.swift) and Game Center (GameCenterPlugin.swift).
        bridge?.registerPluginInstance(StorePlugin())
        bridge?.registerPluginInstance(GameCenterPlugin())
    }
}
