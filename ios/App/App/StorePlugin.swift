import Foundation
import UIKit
import StoreKit
import Capacitor

/// In-app purchases with StoreKit 2 (ADR 0010, Tech Spec §7.6): a local plugin, no npm package.
/// Only StoreKit-verified transactions reach JS, as "purchase" events; they stay unfinished until
/// JS calls finish({transactionId}) after the save holds what they gave (RULE-META-07).
/// Refunded or revoked transactions are sent as "revoke" events and finished here (RULE-META-18).
@objc(StorePlugin)
public class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StorePlugin"
    public let jsName = "Store"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "entitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "redeemCode", returnType: CAPPluginReturnPromise)
    ]

    private let lock = NSLock()
    /// Verified transactions sent to JS and not finished yet, by transaction id.
    private var pending: [String: Transaction] = [:]
    /// Products loaded by products(), so buy() needn't ask the App Store again.
    private var loaded: [String: Product] = [:]
    private var updates: Task<Void, Never>?

    deinit {
        updates?.cancel()
    }

    // MARK: JS methods

    /// Starts listening for transactions (once) and replays the unfinished ones: purchases made
    /// while the app was closed, Ask to Buy approvals, offer codes redeemed in the App Store.
    @objc func start(_ call: CAPPluginCall) {
        let first: Bool = lock.withLock {
            if updates != nil { return false }
            updates = Task.detached { [weak self] in
                for await result in Transaction.updates {
                    await self?.handle(result)
                }
            }
            return true
        }
        Task {
            if first {
                for await result in Transaction.unfinished {
                    await self.handle(result)
                }
            }
            call.resolve()
        }
    }

    @objc func products(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids") ?? []).compactMap { $0 as? String }
        Task {
            do {
                let products = try await Product.products(for: ids)
                self.lock.withLock {
                    for p in products { self.loaded[p.id] = p }
                }
                let list: JSArray = products.map { p -> JSValue in
                    let item: JSObject = ["id": p.id, "displayPrice": p.displayPrice]
                    return item
                }
                call.resolve(["products": list])
            } catch {
                print("[Store] products failed: \(error)")
                call.reject("products failed")
            }
        }
    }

    @objc func buy(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.resolve(["result": "failed"])
            return
        }
        Task {
            do {
                guard let product = try await self.product(id) else {
                    call.resolve(["result": "failed"])
                    return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        self.emit(transaction)
                        call.resolve(["result": "purchased"])
                    case .unverified(_, let error):
                        print("[Store] unverified transaction: \(error)")
                        call.resolve(["result": "failed"])
                    }
                case .userCancelled:
                    call.resolve(["result": "cancelled"])
                case .pending:
                    call.resolve(["result": "pending"])
                @unknown default:
                    call.resolve(["result": "failed"])
                }
            } catch {
                print("[Store] purchase failed: \(error)")
                call.resolve(["result": "failed"])
            }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        guard let transactionId = call.getString("transactionId") else {
            call.resolve()
            return
        }
        let transaction = lock.withLock { pending.removeValue(forKey: transactionId) }
        Task {
            await transaction?.finish()
            call.resolve()
        }
    }

    @objc func entitlements(_ call: CAPPluginCall) {
        Task {
            call.resolve(["ids": await self.owned()])
        }
    }

    /// Restore Purchases (RULE-META-09): Apple asks to sign in if needed, then re-reads entitlements.
    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
            } catch {
                print("[Store] sync failed: \(error)")
            }
            call.resolve(["ids": await self.owned()])
        }
    }

    /// Apple's offer-code sheet; redeemed products arrive through Transaction.updates.
    @objc func redeemCode(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.resolve()
                return
            }
            do {
                try await AppStore.presentOfferCodeRedeemSheet(in: scene)
            } catch {
                print("[Store] offer code sheet failed: \(error)")
            }
            call.resolve()
        }
    }

    // MARK: Helpers

    private func product(_ id: String) async throws -> Product? {
        if let cached = lock.withLock({ loaded[id] }) { return cached }
        return try await Product.products(for: [id]).first
    }

    /// Non-consumables owned now (Supporter): verified and not revoked.
    private func owned() async -> [String] {
        var ids: [String] = []
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result,
               transaction.revocationDate == nil,
               transaction.productType == .nonConsumable {
                ids.append(transaction.productID)
            }
        }
        return ids
    }

    private func handle(_ result: VerificationResult<Transaction>) async {
        guard case .verified(let transaction) = result else {
            print("[Store] ignoring an unverified transaction")
            return
        }
        if transaction.revocationDate != nil {
            notifyListeners("revoke", data: [
                "productId": transaction.productID,
                "transactionId": String(transaction.id)
            ], retainUntilConsumed: true)
            await transaction.finish()
            return
        }
        emit(transaction)
    }

    /// Sends a verified transaction to JS once and keeps it until JS finishes it.
    private func emit(_ transaction: Transaction) {
        let id = String(transaction.id)
        let known: Bool = lock.withLock {
            let had = pending[id] != nil
            pending[id] = transaction
            return had
        }
        if known { return }
        notifyListeners("purchase", data: [
            "productId": transaction.productID,
            "transactionId": id
        ], retainUntilConsumed: true)
    }
}
