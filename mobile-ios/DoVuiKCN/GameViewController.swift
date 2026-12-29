import AVFoundation
import UIKit
import WebKit

final class GameViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private static let serverHost = "live.hrpartner.vn"
    private static let gameURL = URL(string: "https://\(serverHost)/mobile/")!
    private static let background = UIColor(red: 7.0 / 255.0, green: 17.0 / 255.0, blue: 36.0 / 255.0, alpha: 1)

    private let errorPanel = UIStackView()
    private let errorLabel = UILabel()
    private var downloadFiles: [ObjectIdentifier: URL] = [:]
    private lazy var webView: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        // The page's existing Bắt đầu trò chơi gate still controls when sound can play.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.underPageBackgroundColor = Self.background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.translatesAutoresizingMaskIntoConstraints = false
        return webView
    }()

    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.background
        view.addSubview(webView)
        let safeArea = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safeArea.topAnchor),
            webView.bottomAnchor.constraint(equalTo: safeArea.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: safeArea.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safeArea.trailingAnchor)
        ])
        addErrorPanel()
        loadGame()
    }

    private func addErrorPanel() {
        errorLabel.font = .preferredFont(forTextStyle: .body)
        errorLabel.adjustsFontForContentSizeCategory = true
        errorLabel.textColor = .white
        errorLabel.textAlignment = .center
        errorLabel.numberOfLines = 0

        var retryStyle = UIButton.Configuration.filled()
        retryStyle.title = "Thử tải lại"
        retryStyle.cornerStyle = .medium
        let retryButton = UIButton(configuration: retryStyle, primaryAction: UIAction { [weak self] _ in
            self?.loadGame()
        })

        errorPanel.axis = .vertical
        errorPanel.alignment = .center
        errorPanel.spacing = 16
        errorPanel.addArrangedSubview(errorLabel)
        errorPanel.addArrangedSubview(retryButton)
        errorPanel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(errorPanel)
        let safeArea = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            errorPanel.centerXAnchor.constraint(equalTo: safeArea.centerXAnchor),
            errorPanel.centerYAnchor.constraint(equalTo: safeArea.centerYAnchor),
            errorPanel.leadingAnchor.constraint(greaterThanOrEqualTo: safeArea.leadingAnchor, constant: 24),
            errorPanel.trailingAnchor.constraint(lessThanOrEqualTo: safeArea.trailingAnchor, constant: -24)
        ])
    }

    private func loadGame() {
        errorPanel.isHidden = true
        webView.isHidden = false
        webView.load(URLRequest(url: Self.gameURL, timeoutInterval: 20))
    }

    private func showError(_ message: String) {
        errorLabel.text = message
        webView.isHidden = true
        errorPanel.isHidden = false
    }

    private static func isGameURL(_ url: URL) -> Bool {
        url.scheme == "https" && url.host?.lowercased() == serverHost
            && (url.port == nil || url.port == 443) && url.user == nil && url.password == nil
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = action.request.url else {
            decisionHandler(.cancel)
            return
        }
        if action.shouldPerformDownload,
           Self.isGameURL(url) || url.absoluteString.hasPrefix("blob:https://\(Self.serverHost)/") {
            decisionHandler(.download)
            return
        }
        if Self.isGameURL(url) || (action.targetFrame?.isMainFrame == false && url.absoluteString == "about:blank") {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated && url.scheme == "https" {
            UIApplication.shared.open(url)
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        let response = navigationResponse.response as? HTTPURLResponse
        if let url = response?.url, Self.isGameURL(url),
           let disposition = response?.value(forHTTPHeaderField: "Content-Disposition"),
           disposition.lowercased().hasPrefix("attachment") {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String
    ) async -> URL? {
        let filename = (suggestedFilename as NSString).lastPathComponent
        guard !filename.isEmpty, filename != ".", filename != ".." else { return nil }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
            let file = folder.appendingPathComponent(filename, isDirectory: false)
            downloadFiles[ObjectIdentifier(download)] = file
            return file
        } catch {
            return nil
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloadFiles.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let folder = file.deletingLastPathComponent()
        guard view.window != nil, presentedViewController == nil else {
            try? FileManager.default.removeItem(at: folder)
            return
        }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: folder)
        }
        present(share, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = downloadFiles.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
        }
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url, action.targetFrame == nil, Self.isGameURL(url) {
            webView.load(action.request)
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor @Sendable (Bool) -> Void
    ) {
        guard view.window != nil, presentedViewController == nil,
              let url = frame.request.url, Self.isGameURL(url) else {
            completionHandler(false)
            return
        }
        let confirmation = UIAlertController(title: Self.serverHost, message: message, preferredStyle: .alert)
        confirmation.addAction(UIAlertAction(title: "Hủy", style: .cancel) { _ in completionHandler(false) })
        confirmation.addAction(UIAlertAction(title: "Đồng ý", style: .default) { _ in completionHandler(true) })
        present(confirmation, animated: true)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let failure = error as NSError
        guard failure.domain == NSURLErrorDomain, failure.code != NSURLErrorCancelled else { return }
        showError("Không kết nối được Đố vui KCN. Kiểm tra Internet rồi thử lại.")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // A new visit to /mobile/ starts a fresh game; let the operator decide when to reload.
        showError("Màn hình Đố vui KCN đã dừng. Bấm Thử tải lại khi anh sẵn sàng.")
    }

    func webView(
        _ webView: WKWebView,
        decideMediaCapturePermissionsFor origin: WKSecurityOrigin,
        initiatedBy frame: WKFrameInfo,
        type: WKMediaCaptureType
    ) async -> WKPermissionDecision {
        guard frame.isMainFrame, type == .camera, origin.protocol == "https",
              origin.host.lowercased() == Self.serverHost, origin.port == 0 || origin.port == 443 else {
            return .deny
        }

        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            return .grant
        case .notDetermined:
            return await AVCaptureDevice.requestAccess(for: .video) ? .grant : .deny
        default:
            return .deny
        }
    }
}
