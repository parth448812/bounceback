import Foundation
import UIKit
import GameKit
import Capacitor

/// Apple Game Center through GameKit (ADR 0012, Tech Spec §7.6): a local plugin, no npm package.
/// Game Center is never required to play, so every failure resolves quietly and is only logged
/// (GameKit retries network failures itself).
@objc(GameCenterPlugin)
public class GameCenterPlugin: CAPPlugin, CAPBridgedPlugin, GKGameCenterControllerDelegate {
    public let identifier = "GameCenterPlugin"
    public let jsName = "GameCenter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "submit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "report", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise)
    ]

    // Main thread only.
    private var handlerSet = false
    /// The alias GameKit last reported (nil = signed out); unset until its first answer.
    private var known: String??
    private var waiting: [CAPPluginCall] = []

    private static func currentAlias() -> String? {
        let player = GKLocalPlayer.local
        return player.isAuthenticated ? player.alias : nil
    }

    private static func result(_ alias: String?) -> [String: Any] {
        if let alias = alias { return ["alias": alias] }
        return ["alias": NSNull()]
    }

    // MARK: JS methods

    /// Sets the authenticate handler once (Apple's banner or sign-in sheet), then answers with the
    /// player. Later changes (signing out in the Settings app) arrive as "player" events.
    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let known = self.known {
                call.resolve(GameCenterPlugin.result(known))
                return
            }
            self.waiting.append(call)
            if self.handlerSet { return }
            self.handlerSet = true
            GKLocalPlayer.local.authenticateHandler = { [weak self] viewController, error in
                DispatchQueue.main.async {
                    self?.authenticated(viewController, error)
                }
            }
        }
    }

    @objc func submit(_ call: CAPPluginCall) {
        let scores = (call.getArray("scores") ?? []).compactMap { $0 as? JSObject }
        let player = GKLocalPlayer.local
        guard player.isAuthenticated else {
            call.resolve()
            return
        }
        let group = DispatchGroup()
        for score in scores {
            guard let board = score["board"] as? String,
                  let value = (score["value"] as? NSNumber)?.intValue else { continue }
            group.enter()
            GKLeaderboard.submitScore(value, context: 0, player: player,
                                      leaderboardIDs: [board]) { error in
                if let error = error {
                    print("[GameCenter] submit \(board) failed: \(error)")
                }
                group.leave()
            }
        }
        group.notify(queue: .main) {
            call.resolve()
        }
    }

    @objc func report(_ call: CAPPluginCall) {
        let progress = (call.getArray("progress") ?? []).compactMap { $0 as? JSObject }
        guard GKLocalPlayer.local.isAuthenticated else {
            call.resolve()
            return
        }
        var achievements: [GKAchievement] = []
        for item in progress {
            guard let id = item["id"] as? String,
                  let percent = (item["percent"] as? NSNumber)?.doubleValue else { continue }
            let achievement = GKAchievement(identifier: id)
            achievement.percentComplete = min(100, max(0, percent))
            achievement.showsCompletionBanner = true
            achievements.append(achievement)
        }
        if achievements.isEmpty {
            call.resolve()
            return
        }
        GKAchievement.report(achievements) { error in
            if let error = error {
                print("[GameCenter] report failed: \(error)")
            }
            call.resolve()
        }
    }

    /// Game Center's own leaderboards or achievements view over the app.
    @objc func show(_ call: CAPPluginCall) {
        let state: GKGameCenterViewControllerState =
            call.getString("view") == "achievements" ? .achievements : .leaderboards
        DispatchQueue.main.async {
            guard GKLocalPlayer.local.isAuthenticated,
                  let presenter = self.bridge?.viewController else {
                call.resolve()
                return
            }
            let controller = GKGameCenterViewController(state: state)
            controller.gameCenterDelegate = self
            presenter.present(controller, animated: true)
            call.resolve()
        }
    }

    public func gameCenterViewControllerDidFinish(_ gameCenterViewController: GKGameCenterViewController) {
        gameCenterViewController.dismiss(animated: true)
    }

    // MARK: Authentication

    /// GameKit calls this on sign-in, on failure, and again whenever the player changes.
    private func authenticated(_ viewController: UIViewController?, _ error: Error?) {
        if let viewController = viewController {
            // Not signed in yet: show Apple's sign-in; GameKit calls back again when it closes.
            if let presenter = bridge?.viewController {
                presenter.present(viewController, animated: true)
                return
            }
        }
        if let error = error {
            print("[GameCenter] not signed in: \(error)")
        }
        let alias = GameCenterPlugin.currentAlias()
        var changed = false
        if let previous = known {
            changed = previous != alias
        }
        known = .some(alias)
        let calls = waiting
        waiting = []
        for call in calls {
            call.resolve(GameCenterPlugin.result(alias))
        }
        if changed {
            notifyListeners("player", data: GameCenterPlugin.result(alias))
        }
    }
}
