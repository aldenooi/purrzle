import UIKit
import Capacitor
import AVFoundation

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Game sound: the iPhone ends the app's audio session when it goes to the background (or another app
        // takes the speaker), and the web view never turns it back on, so the game came back silent.
        // "Playback" means the game is heard even with the ringer switch on silent (players asked for that);
        // mix-with-others lets the user's own music keep playing alongside it.
        // the session is switched back on every time the app comes to the front or an interruption ends.
        // The web view sets its own audio type over this one, and its "playback" type stops Spotify and other
        // music apps, so the game is also told whether other audio is playing (see tellGameAboutOtherAudio).
        configureAudioSession()
        // The page may not have loaded yet at launch, so say it again a little later.
        for delay in [1.0, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.tellGameAboutOtherAudio() }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(reactivateAudioSession),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(reactivateAudioSession),
                                               name: AVAudioSession.interruptionNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(reactivateAudioSession),
                                               name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
        return true
    }

    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
    }

    @objc private func reactivateAudioSession(_ note: Notification) {
        // An interruption sends a "began" and an "ended" note: only switch back on once it has ended.
        if note.name == AVAudioSession.interruptionNotification,
           let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
           AVAudioSession.InterruptionType(rawValue: raw) == .began { return }
        guard UIApplication.shared.applicationState != .background else { return }
        configureAudioSession()
        tellGameAboutOtherAudio()
    }

    // Tells the game whether another app (Spotify, Apple Music, a podcast) is playing. While one is, the game
    // switches its web audio to "ambient" so it plays over that music instead of stopping it.
    private func tellGameAboutOtherAudio() {
        let session = AVAudioSession.sharedInstance()
        let other = session.isOtherAudioPlaying || session.secondaryAudioShouldBeSilencedHint
        let js = "window.purrzleOtherAudio=\(other);window.dispatchEvent(new Event('purrzleotheraudio'));"
        for scene in UIApplication.shared.connectedScenes {
            guard let windowScene = scene as? UIWindowScene else { continue }
            for window in windowScene.windows {
                (window.rootViewController as? CAPBridgeViewController)?.webView?.evaluateJavaScript(js, completionHandler: nil)
            }
        }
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

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
