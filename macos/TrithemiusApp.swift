/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import Cocoa
import WebKit
import Darwin
import Speech
import AVFoundation

final class DictationManager: NSObject {
    private let audioEngine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var speechRecognizer: SFSpeechRecognizer?
    private weak var activeWebView: WKWebView?
    private var currentLocaleId: String = "en-US"
    private var preferOnDevice: Bool = true
    private var sessionId: String = ""
    private var segmentId: String = ""
    private var isListening: Bool = false
    private var lastSegmentText: String = ""
    private var levelTick: Int = 0
    private var pauseTimer: DispatchWorkItem?
    private let pauseFinalizeDelay: TimeInterval = 3.0

    func capabilities() -> [String: Any] {
        let supportedCodes = ["de-DE", "en-US", "en-GB"]
        let locales: [[String: Any]] = supportedCodes.map { code in
            let rec = SFSpeechRecognizer(locale: Locale(identifier: code))
            return [
                "code": code,
                "available": rec?.isAvailable ?? false,
                "onDevice": rec?.supportsOnDeviceRecognition ?? false,
            ]
        }
        return [
            "supported": true,
            "native": true,
            "locales": locales,
        ]
    }

    func start(
        localeId: String,
        preferOnDevice: Bool,
        webView: WKWebView?,
        completion: @escaping ([String: Any]) -> Void
    ) {
        stop(commit: false)
        let targetLocale = ["de-DE", "en-US", "en-GB"].contains(localeId) ? localeId : "en-US"

        SFSpeechRecognizer.requestAuthorization { [weak self] authStatus in
            DispatchQueue.main.async {
                guard let self = self else { return }
                guard authStatus == .authorized else {
                    completion([
                        "ok": false,
                        "error": "Speech Recognition permission denied. Enable Trithemius in System Settings → Privacy & Security → Speech Recognition.",
                    ])
                    return
                }

                AVCaptureDevice.requestAccess(for: .audio) { [weak self] granted in
                    DispatchQueue.main.async {
                        guard let self = self else { return }
                        guard granted else {
                            completion([
                                "ok": false,
                                "error": "Microphone permission denied. Enable Trithemius in System Settings → Privacy & Security → Microphone.",
                            ])
                            return
                        }

                        self.activeWebView = webView
                        self.currentLocaleId = targetLocale
                        self.preferOnDevice = preferOnDevice
                        self.isListening = true
                        self.sessionId = UUID().uuidString
                        self.beginRecognitionSegment(isRestart: false, completion: completion)
                    }
                }
            }
        }
    }

    private func cancelPauseTimer() {
        pauseTimer?.cancel()
        pauseTimer = nil
    }

    private func schedulePauseFinalize(activeSession: String, activeSegment: String, useOnDevice: Bool) {
        cancelPauseTimer()
        let work = DispatchWorkItem { [weak self] in
            guard let self = self,
                  self.isListening,
                  self.sessionId == activeSession,
                  self.segmentId == activeSegment else { return }

            let text = self.lastSegmentText.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { return }

            self.emit([
                "phase": "final",
                "text": text,
                "sessionId": activeSession,
                "locale": self.currentLocaleId,
                "onDevice": useOnDevice,
            ])
            self.lastSegmentText = ""
            self.segmentId = ""
            self.teardownAudioAndTask()

            DispatchQueue.main.asyncAfter(deadline: .now() + 0.06) { [weak self] in
                guard let self = self, self.isListening, self.sessionId == activeSession else { return }
                self.beginRecognitionSegment(isRestart: true, completion: nil)
            }
        }
        pauseTimer = work
        DispatchQueue.main.asyncAfter(deadline: .now() + pauseFinalizeDelay, execute: work)
    }

    private func teardownAudioAndTask() {
        cancelPauseTimer()
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        audioEngine.inputNode.removeTap(onBus: 0)
        recognitionRequest?.endAudio()
        recognitionTask?.cancel()
        recognitionRequest = nil
        recognitionTask = nil
    }

    private func beginRecognitionSegment(isRestart: Bool, completion: (([String: Any]) -> Void)?) {
        guard isListening else { return }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: currentLocaleId)), recognizer.isAvailable else {
            let msg = "Speech recognizer for \(currentLocaleId) is not available on this Mac."
            isListening = false
            sessionId = ""
            emit(["phase": "error", "error": msg])
            completion?(["ok": false, "error": msg])
            return
        }

        teardownAudioAndTask()
        speechRecognizer = recognizer

        let activeSegment = UUID().uuidString
        segmentId = activeSegment

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.taskHint = .dictation
        if #available(macOS 13.0, *) {
            request.addsPunctuation = true
        }
        let useOnDevice = preferOnDevice && recognizer.supportsOnDeviceRecognition
        request.requiresOnDeviceRecognition = useOnDevice
        recognitionRequest = request
        lastSegmentText = ""
        levelTick = 0

        let activeSession = self.sessionId
        let inputNode = audioEngine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        guard format.sampleRate > 0 && format.channelCount > 0 else {
            let msg = "No active audio input / microphone detected."
            isListening = false
            sessionId = ""
            emit(["phase": "error", "error": msg, "sessionId": activeSession])
            completion?(["ok": false, "error": msg])
            return
        }

        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
            guard let self = self else { return }
            self.recognitionRequest?.append(buffer)
            self.levelTick += 1
            if self.levelTick % 5 == 0, let ch = buffer.floatChannelData?[0] {
                let count = Int(buffer.frameLength)
                if count > 0 {
                    var sum: Float = 0
                    for i in 0..<count {
                        let s = ch[i]
                        sum += s * s
                    }
                    let rms = sqrt(sum / Float(count))
                    let scaled = min(1.0, Double(rms) * 8.0)
                    DispatchQueue.main.async {
                        guard self.isListening && self.sessionId == activeSession else { return }
                        self.emit(["phase": "level", "level": scaled, "sessionId": activeSession])
                    }
                }
            }
        }

        do {
            audioEngine.prepare()
            try audioEngine.start()
        } catch {
            teardownAudioAndTask()
            let msg = "Unable to start microphone audio engine: \(error.localizedDescription)"
            isListening = false
            sessionId = ""
            emit(["phase": "error", "error": msg, "sessionId": activeSession])
            completion?(["ok": false, "error": msg])
            return
        }

        recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self,
                      self.isListening,
                      self.sessionId == activeSession,
                      self.segmentId == activeSegment else { return }

                if let result = result {
                    let text = result.bestTranscription.formattedString
                    let changed = text != self.lastSegmentText
                    self.lastSegmentText = text
                    if result.isFinal {
                        self.cancelPauseTimer()
                        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !trimmed.isEmpty {
                            self.emit([
                                "phase": "final",
                                "text": trimmed,
                                "sessionId": activeSession,
                                "locale": self.currentLocaleId,
                                "onDevice": useOnDevice,
                            ])
                        }
                        self.lastSegmentText = ""
                        self.segmentId = ""
                        if self.isListening {
                            self.teardownAudioAndTask()
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.06) { [weak self] in
                                guard let self = self, self.isListening, self.sessionId == activeSession else { return }
                                self.beginRecognitionSegment(isRestart: true, completion: nil)
                            }
                        }
                        return
                    } else {
                        self.emit([
                            "phase": "partial",
                            "text": text,
                            "sessionId": activeSession,
                            "locale": self.currentLocaleId,
                            "onDevice": useOnDevice,
                        ])
                        if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && (changed || self.pauseTimer == nil) {
                            self.schedulePauseFinalize(
                                activeSession: activeSession,
                                activeSegment: activeSegment,
                                useOnDevice: useOnDevice
                            )
                        }
                    }
                }

                if let err = error {
                    self.cancelPauseTimer()
                    let nsErr = err as NSError
                    let pending = self.lastSegmentText.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !pending.isEmpty {
                        self.emit([
                            "phase": "final",
                            "text": pending,
                            "sessionId": activeSession,
                            "locale": self.currentLocaleId,
                            "onDevice": useOnDevice,
                        ])
                        self.lastSegmentText = ""
                    }

                    // Benign silence/segment-boundary codes while still listening: restart seamlessly
                    let benignCodes = [1110, 203, 216, 301]
                    if benignCodes.contains(nsErr.code) && self.isListening {
                        self.segmentId = ""
                        self.teardownAudioAndTask()
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { [weak self] in
                            guard let self = self, self.isListening, self.sessionId == activeSession else { return }
                            self.beginRecognitionSegment(isRestart: true, completion: nil)
                        }
                        return
                    }

                    self.isListening = false
                    self.sessionId = ""
                    self.segmentId = ""
                    self.teardownAudioAndTask()
                    self.emit([
                        "phase": "error",
                        "error": err.localizedDescription,
                        "sessionId": activeSession,
                    ])
                    self.emit([
                        "phase": "stopped",
                        "sessionId": activeSession,
                    ])
                }
            }
        }

        if !isRestart {
            emit([
                "phase": "started",
                "sessionId": activeSession,
                "locale": currentLocaleId,
                "onDevice": useOnDevice,
            ])
            completion?([
                "ok": true,
                "sessionId": activeSession,
                "locale": currentLocaleId,
                "onDevice": useOnDevice,
            ])
        }
    }

    func stop(commit: Bool) {
        let wasListening = isListening
        let prevSession = sessionId
        let pendingText = lastSegmentText.trimmingCharacters(in: .whitespacesAndNewlines)
        let prevLocale = currentLocaleId

        cancelPauseTimer()
        isListening = false
        sessionId = ""
        segmentId = ""
        lastSegmentText = ""
        teardownAudioAndTask()

        if wasListening {
            if commit && !pendingText.isEmpty {
                emit([
                    "phase": "final",
                    "text": pendingText,
                    "sessionId": prevSession,
                    "locale": prevLocale,
                ])
            }
            emit([
                "phase": "stopped",
                "sessionId": prevSession,
            ])
        }
    }

    func stopIfMatches(webView: WKWebView) {
        if activeWebView === webView {
            stop(commit: false)
        }
    }

    private func emit(_ payload: [String: Any]) {
        guard let webView = activeWebView,
              let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async {
            webView.evaluateJavaScript("window.__trithemiusDictationEvent && window.__trithemiusDictationEvent(\(json));", completionHandler: nil)
        }
    }
}

final class TrithemiusWebView: WKWebView {
    override init(frame: CGRect, configuration: WKWebViewConfiguration) {
        super.init(frame: frame, configuration: configuration)
        registerForDraggedTypes([.fileURL])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    private func fileURLs(from sender: NSDraggingInfo) -> [URL] {
        let options: [NSPasteboard.ReadingOptionKey: Any] = [.urlReadingFileURLsOnly: true]
        guard let objs = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: options) as? [URL] else {
            return []
        }
        return objs.filter { $0.isFileURL }
    }

    private func viewportPoint(from sender: NSDraggingInfo) -> (Double, Double) {
        let pt = convert(sender.draggingLocation, from: nil)
        let y = isFlipped ? Double(pt.y) : Double(bounds.height - pt.y)
        return (Double(pt.x), y)
    }

    private func emitNativeDrag(phase: String, payload: [String: Any]) {
        guard let phaseData = try? JSONSerialization.data(withJSONObject: [phase]),
              let phaseArr = String(data: phaseData, encoding: .utf8),
              let payloadData = try? JSONSerialization.data(withJSONObject: payload),
              let payloadJSON = String(data: payloadData, encoding: .utf8) else {
            return
        }
        let phaseLit = String(phaseArr.dropFirst().dropLast())
        let js = "window.__trithemiusNativeDrag && window.__trithemiusNativeDrag(\(phaseLit), \(payloadJSON));"
        evaluateJavaScript(js, completionHandler: nil)
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        let urls = fileURLs(from: sender)
        if urls.isEmpty {
            return super.draggingEntered(sender)
        }
        let (x, y) = viewportPoint(from: sender)
        emitNativeDrag(phase: "over", payload: ["x": x, "y": y, "count": urls.count])
        return .copy
    }

    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        let urls = fileURLs(from: sender)
        if urls.isEmpty {
            return super.draggingUpdated(sender)
        }
        let (x, y) = viewportPoint(from: sender)
        emitNativeDrag(phase: "over", payload: ["x": x, "y": y, "count": urls.count])
        return .copy
    }

    override func draggingExited(_ sender: NSDraggingInfo?) {
        if let sender = sender, fileURLs(from: sender).isEmpty {
            super.draggingExited(sender)
            return
        }
        emitNativeDrag(phase: "leave", payload: [:])
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = fileURLs(from: sender)
        if urls.isEmpty {
            return super.performDragOperation(sender)
        }
        let (x, y) = viewportPoint(from: sender)
        emitNativeDrag(phase: "drop", payload: [
            "x": x,
            "y": y,
            "paths": urls.map { $0.path }
        ])
        return true
    }
}

final class SplashOverlayView: NSView {
    private let trackView = NSView()
    private let fillView = NSView()
    private let statusLabel = NSTextField(labelWithString: "Starting local studio…")
    private var fillWidthConstraint: NSLayoutConstraint?
    private let trackWidth: CGFloat = 240

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor(calibratedRed: 0.98, green: 0.976, blue: 0.965, alpha: 1.0).cgColor

        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 10
        stack.translatesAutoresizingMaskIntoConstraints = false

        let iconView = NSImageView()
        iconView.image = NSApp.applicationIconImage
        iconView.imageScaling = .scaleProportionallyUpOrDown
        iconView.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            iconView.widthAnchor.constraint(equalToConstant: 84),
            iconView.heightAnchor.constraint(equalToConstant: 84),
        ])

        let titleLabel = NSTextField(labelWithString: "Trithemius")
        titleLabel.font = NSFont(name: "Georgia-Bold", size: 24) ?? NSFont.boldSystemFont(ofSize: 24)
        titleLabel.textColor = NSColor(calibratedRed: 0.16, green: 0.14, blue: 0.13, alpha: 1.0)

        let subtitleLabel = NSTextField(labelWithString: "Calm Writing Studio")
        subtitleLabel.font = NSFont.systemFont(ofSize: 12.5, weight: .medium)
        subtitleLabel.textColor = NSColor(calibratedRed: 0.45, green: 0.41, blue: 0.38, alpha: 1.0)

        trackView.wantsLayer = true
        trackView.layer?.backgroundColor = NSColor(calibratedRed: 0.89, green: 0.87, blue: 0.84, alpha: 1.0).cgColor
        trackView.layer?.cornerRadius = 3
        trackView.translatesAutoresizingMaskIntoConstraints = false

        fillView.wantsLayer = true
        fillView.layer?.backgroundColor = NSColor(calibratedRed: 0.55, green: 0.23, blue: 0.17, alpha: 1.0).cgColor
        fillView.layer?.cornerRadius = 3
        fillView.translatesAutoresizingMaskIntoConstraints = false
        trackView.addSubview(fillView)

        let widthConstraint = fillView.widthAnchor.constraint(equalToConstant: 24)
        self.fillWidthConstraint = widthConstraint
        NSLayoutConstraint.activate([
            trackView.widthAnchor.constraint(equalToConstant: trackWidth),
            trackView.heightAnchor.constraint(equalToConstant: 6),
            fillView.leadingAnchor.constraint(equalTo: trackView.leadingAnchor),
            fillView.topAnchor.constraint(equalTo: trackView.topAnchor),
            fillView.bottomAnchor.constraint(equalTo: trackView.bottomAnchor),
            widthConstraint,
        ])

        statusLabel.font = NSFont.systemFont(ofSize: 11.5)
        statusLabel.textColor = NSColor(calibratedRed: 0.48, green: 0.44, blue: 0.41, alpha: 1.0)
        statusLabel.alignment = .center

        stack.addArrangedSubview(iconView)
        stack.addArrangedSubview(titleLabel)
        stack.addArrangedSubview(subtitleLabel)
        stack.setCustomSpacing(18, after: subtitleLabel)
        stack.addArrangedSubview(trackView)
        stack.setCustomSpacing(8, after: trackView)
        stack.addArrangedSubview(statusLabel)

        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func setProgress(_ fraction: Double, status: String) {
        let clamped = max(0.05, min(1.0, fraction))
        statusLabel.stringValue = status
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.22
            ctx.allowsImplicitAnimation = true
            fillWidthConstraint?.animator().constant = trackWidth * CGFloat(clamped)
            layoutSubtreeIfNeeded()
        }
    }

    func fadeOutAndRemove() {
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = 0.28
            self.animator().alphaValue = 0.0
        }, completionHandler: { [weak self] in
            self?.removeFromSuperview()
        })
    }
}

final class TrithemiusWindowController: NSObject, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, NSWindowDelegate {
    let window: NSWindow
    let webView: TrithemiusWebView
    weak var appDelegate: AppDelegate?
    private var splashView: SplashOverlayView?
    private var splashShownAt: Date?
    private var progressObs: NSKeyValueObservation?
    private var splashDismissed = false

    init(frame: NSRect, configuration: WKWebViewConfiguration, title: String, appDelegate: AppDelegate) {
        self.appDelegate = appDelegate
        self.window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        self.window.title = title
        self.window.isReleasedWhenClosed = false
        self.window.backgroundColor = NSColor(calibratedRed: 0.98, green: 0.976, blue: 0.965, alpha: 1.0)
        self.webView = TrithemiusWebView(frame: frame, configuration: configuration)
        super.init()

        self.webView.autoresizingMask = [.width, .height]
        self.webView.uiDelegate = self
        self.webView.navigationDelegate = self
        self.window.delegate = self
        self.window.contentView = self.webView
        self.window.makeKeyAndOrderFront(nil)
    }

    func windowWillClose(_ notification: Notification) {
        progressObs?.invalidate()
        progressObs = nil
        webView.uiDelegate = nil
        webView.navigationDelegate = nil
        window.delegate = nil
        DispatchQueue.main.async { [weak appDelegate, weak self] in
            guard let self = self else { return }
            appDelegate?.unregisterWindow(self)
        }
    }

    // MARK: - Startup Splash Screen

    func showLaunchSplash() {
        guard splashView == nil, let host = window.contentView else { return }
        let overlay = SplashOverlayView(frame: host.bounds)
        overlay.autoresizingMask = [.width, .height]
        host.addSubview(overlay)
        self.splashView = overlay
        self.splashShownAt = Date()
        self.splashDismissed = false
        overlay.setProgress(0.15, status: "Starting local studio…")

        progressObs = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] wv, _ in
            DispatchQueue.main.async {
                guard let self = self, !self.splashDismissed else { return }
                let mapped = 0.65 + (wv.estimatedProgress * 0.31)
                self.splashView?.setProgress(mapped, status: "Loading workspace…")
            }
        }
    }

    func updateLaunchSplash(progress: Double, status: String) {
        guard !splashDismissed else { return }
        splashView?.setProgress(progress, status: status)
    }

    func completeLaunchSplash() {
        guard !splashDismissed else { return }
        splashDismissed = true
        progressObs?.invalidate()
        progressObs = nil
        splashView?.setProgress(1.0, status: "Ready")

        let elapsed = Date().timeIntervalSince(splashShownAt ?? Date())
        let wait = max(0.0, 1.0 - elapsed)
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
            guard let self = self else { return }
            self.splashView?.fadeOutAndRemove()
            self.splashView = nil
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        completeLaunchSplash()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        completeLaunchSplash()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        completeLaunchSplash()
    }

    // MARK: - Multi-window support (window.open)

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        // Allow target="_blank" PDF/blob tabs or dedicated tool windows
        let width = windowFeatures.width?.doubleValue ?? 1080
        let height = windowFeatures.height?.doubleValue ?? 760
        let originX = windowFeatures.x?.doubleValue ?? Double(self.window.frame.origin.x + 36)
        let originY = windowFeatures.y?.doubleValue ?? Double(self.window.frame.origin.y - 36)
        let rect = NSRect(x: originX, y: max(60, originY), width: width, height: height)

        guard let app = appDelegate else { return nil }
        let child = app.createWindow(frame: rect, configuration: configuration, title: "Trithemius")
        if let url = navigationAction.request.url {
            child.webView.load(URLRequest(url: url))
        }
        return child.webView
    }

    func webViewDidClose(_ webView: WKWebView) {
        window.close()
    }

    // MARK: - JS Alerts & Confirms

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Trithemius"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.runModal()
        completionHandler()
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "Trithemius"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }

    // MARK: - Downloads (.tex, .scriv.zip, .trithemius-template.zip)

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
            return
        }
        if let http = navigationResponse.response as? HTTPURLResponse,
           let disp = http.value(forHTTPHeaderField: "Content-Disposition"),
           disp.lowercased().contains("attachment") {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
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
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { resp in
            completionHandler(resp == .OK ? panel.url : nil)
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var windows: [TrithemiusWindowController] = []
    private var settingsWindowController: TrithemiusWindowController?
    private let dictationManager = DictationManager()
    private var serverProcess: Process?
    private var serverStdinPipe: Pipe?
    private var serverURL: URL?
    private var coreDir: URL!

    func applicationDidFinishLaunching(_ notification: Notification) {
        coreDir = resolveCoreDirectory()
        setupMenuBar()

        let frame = NSRect(x: 160, y: 120, width: 1180, height: 800)
        let splashWC = createWindow(frame: frame, title: "Trithemius")
        splashWC.window.center()
        splashWC.showLaunchSplash()

        do {
            splashWC.updateLaunchSplash(progress: 0.25, status: "Starting local server…")
            let port = findFreePort(startingAt: 4174)
            try startNodeServer(port: port)
            let url = URL(string: "http://127.0.0.1:\(port)/")!
            serverURL = url
            splashWC.updateLaunchSplash(progress: 0.42, status: "Waiting for local server…")

            var pollCount = 0
            waitForServerReady(url: url.appendingPathComponent("api/health"), timeout: 12.0, onProgress: { [weak splashWC] in
                pollCount += 1
                let frac = min(0.60, 0.42 + Double(pollCount) * 0.025)
                splashWC?.updateLaunchSplash(progress: frac, status: "Connecting to studio…")
            }) { [weak self, weak splashWC] ok in
                guard let self = self else { return }
                if !ok {
                    splashWC?.completeLaunchSplash()
                    let alert = NSAlert()
                    alert.alertStyle = .critical
                    alert.messageText = "Trithemius Server Failed to Start"
                    alert.informativeText = "Make sure Node.js is installed and `npm run build` has been run in:\n\(self.coreDir.path)"
                    alert.runModal()
                    NSApp.terminate(nil)
                    return
                }
                splashWC?.updateLaunchSplash(progress: 0.65, status: "Loading workspace…")
                splashWC?.webView.load(URLRequest(url: url))
            }
        } catch {
            splashWC.completeLaunchSplash()
            let alert = NSAlert()
            alert.alertStyle = .critical
            alert.messageText = "Unable to Launch Trithemius"
            alert.informativeText = error.localizedDescription
            alert.runModal()
            NSApp.terminate(nil)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            openMainWindow()
        }
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        dictationManager.stop(commit: false)
        serverStdinPipe?.fileHandleForWriting.closeFile()
        serverStdinPipe = nil
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
        }
    }

    // MARK: - Window & Configuration

    private func makeConfiguration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        let ucc = WKUserContentController()
        ucc.add(self, name: "trithemiusBridge")

        let bridgeJS = """
        (function() {
          if (window.trithemiusNative) return;
          const pending = new Map();
          let seq = 0;
          window.__trithemiusNativeResolve = function(id, payload) {
            const entry = pending.get(id);
            if (!entry) return;
            pending.delete(id);
            if (payload && payload.error) entry.reject(new Error(payload.error));
            else entry.resolve(payload ? payload.result : null);
          };
          function callNative(action, args) {
            return new Promise(function(resolve, reject) {
              const id = ++seq;
              pending.set(id, { resolve: resolve, reject: reject });
              window.webkit.messageHandlers.trithemiusBridge.postMessage({ id: id, action: action, args: args || {} });
            });
          }
          window.trithemiusNative = {
            isNativeMacApp: true,
            pickPaths: function(opts) { return callNative('pickPaths', opts || {}); },
            openInBrowser: function() { return callNative('openInBrowser', {}); },
            revealFolder: function(kind) { return callNative('revealFolder', { kind: kind || 'addons' }); },
            startDictation: function(opts) { return callNative('dictationStart', opts || {}); },
            stopDictation: function() { return callNative('dictationStop', {}); },
            getDictationCapabilities: function() { return callNative('dictationCapabilities', {}); }
          };
          window.__trithemiusNativeDrag = function(phase, detail) {
            window.dispatchEvent(new CustomEvent('trithemius-native-drag', { detail: Object.assign({ phase: phase }, detail || {}) }));
          };
          window.__trithemiusDictationEvent = function(detail) {
            window.dispatchEvent(new CustomEvent('trithemius-dictation', { detail: detail || {} }));
          };
        })();
        """
        ucc.addUserScript(WKUserScript(source: bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        config.userContentController = ucc
        return config
    }

    @discardableResult
    func createWindow(frame: NSRect, configuration: WKWebViewConfiguration? = nil, title: String = "Trithemius") -> TrithemiusWindowController {
        let cfg = configuration ?? makeConfiguration()
        let wc = TrithemiusWindowController(frame: frame, configuration: cfg, title: title, appDelegate: self)
        windows.append(wc)
        return wc
    }

    func unregisterWindow(_ wc: TrithemiusWindowController) {
        dictationManager.stopIfMatches(webView: wc.webView)
        windows.removeAll { $0 === wc }
    }

    @objc func openMainWindow() {
        guard let url = serverURL else { return }
        let frame = NSRect(x: 160, y: 120, width: 1180, height: 800)
        let wc = createWindow(frame: frame, title: "Trithemius")
        wc.window.center()
        wc.webView.load(URLRequest(url: url))
    }

    // MARK: - JS Bridge Handler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let reqId = body["id"] as? Int,
              let action = body["action"] as? String else { return }
        let args = body["args"] as? [String: Any] ?? [:]

        switch action {
        case "pickPaths":
            let panel = NSOpenPanel()
            panel.canChooseFiles = true
            panel.canChooseDirectories = (args["allowDirectories"] as? Bool) ?? true
            panel.allowsMultipleSelection = (args["multiple"] as? Bool) ?? true
            panel.treatsFilePackagesAsDirectories = false
            panel.prompt = "Select"
            let parentWin = message.webView?.window
            let complete: (NSApplication.ModalResponse) -> Void = { [weak webView = message.webView] resp in
                let paths = resp == .OK ? panel.urls.map { $0.path } : []
                self.resolveJS(webView: webView, reqId: reqId, result: paths)
            }
            if let win = parentWin {
                panel.beginSheetModal(for: win, completionHandler: complete)
            } else {
                complete(panel.runModal())
            }

        case "openInBrowser":
            if let url = serverURL {
                NSWorkspace.shared.open(url)
            }
            resolveJS(webView: message.webView, reqId: reqId, result: true)

        case "revealFolder":
            let kind = (args["kind"] as? String) ?? "addons"
            revealSubfolder(named: kind)
            resolveJS(webView: message.webView, reqId: reqId, result: true)

        case "dictationCapabilities":
            resolveJS(webView: message.webView, reqId: reqId, result: dictationManager.capabilities())

        case "dictationStart":
            let localeId = (args["locale"] as? String) ?? "en-US"
            let preferOnDevice = (args["preferOnDevice"] as? Bool) ?? true
            dictationManager.start(localeId: localeId, preferOnDevice: preferOnDevice, webView: message.webView) { [weak self, weak webView = message.webView] res in
                self?.resolveJS(webView: webView, reqId: reqId, result: res)
            }

        case "dictationStop":
            dictationManager.stop(commit: true)
            resolveJS(webView: message.webView, reqId: reqId, result: ["ok": true])

        default:
            resolveJS(webView: message.webView, reqId: reqId, result: nil)
        }
    }

    private func resolveJS(webView: WKWebView?, reqId: Int, result: Any?) {
        guard let webView = webView else { return }
        let payload: [String: Any] = ["result": result ?? NSNull()]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async {
            webView.evaluateJavaScript("window.__trithemiusNativeResolve(\(reqId), \(json));", completionHandler: nil)
        }
    }

    // MARK: - Core & Node Server Management

    private func resolveCoreDirectory() -> URL {
        if let env = ProcessInfo.processInfo.environment["TRITHEMIUS_CORE_DIR"], !env.isEmpty {
            return URL(fileURLWithPath: env)
        }
        if let plistPath = Bundle.main.object(forInfoDictionaryKey: "TrithemiusCorePath") as? String, !plistPath.isEmpty {
            return URL(fileURLWithPath: plistPath)
        }
        // Fallback: parent of dist/Trithemius.app -> repo root
        return Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
    }

    private func resolveNodeExecutable() -> String? {
        let candidates = ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"]
        for c in candidates where FileManager.default.isExecutableFile(atPath: c) {
            return c
        }
        return nil
    }

    private func findFreePort(startingAt start: UInt16) -> UInt16 {
        for candidate in start..<(start + 50) {
            let sock = Darwin.socket(AF_INET, SOCK_STREAM, 0)
            if sock < 0 { continue }
            defer { Darwin.close(sock) }
            var addr = sockaddr_in()
            addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
            addr.sin_family = sa_family_t(AF_INET)
            addr.sin_port = candidate.bigEndian
            addr.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))
            let res = withUnsafePointer(to: &addr) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    Darwin.bind(sock, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
                }
            }
            if res == 0 {
                return candidate
            }
        }
        return start
    }

    private func startNodeServer(port: UInt16) throws {
        guard let nodePath = resolveNodeExecutable() else {
            throw NSError(domain: "Trithemius", code: 1, userInfo: [NSLocalizedDescriptionKey: "Node.js binary not found in /opt/homebrew/bin/node or /usr/local/bin/node."])
        }
        let serverEntry = coreDir.appendingPathComponent("server/dist/index.js").path
        guard FileManager.default.fileExists(atPath: serverEntry) else {
            throw NSError(domain: "Trithemius", code: 2, userInfo: [NSLocalizedDescriptionKey: "Missing built server at \(serverEntry). Run `npm run build` first."])
        }

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: nodePath)
        proc.arguments = [serverEntry]
        proc.currentDirectoryURL = coreDir
        let stdinPipe = Pipe()
        proc.standardInput = stdinPipe
        self.serverStdinPipe = stdinPipe
        var env = ProcessInfo.processInfo.environment
        env["PORT"] = String(port)
        env["NODE_ENV"] = "production"
        env["TRITHEMIUS_ROOT"] = coreDir.path
        env["TRITHEMIUS_EXIT_ON_STDIN_CLOSE"] = "1"
        env["PATH"] = "/opt/homebrew/bin:/Library/TeX/texbin:/usr/local/bin:/usr/bin:/bin"
        proc.environment = env
        try proc.run()
        self.serverProcess = proc
    }

    private func waitForServerReady(url: URL, timeout: TimeInterval, onProgress: (() -> Void)? = nil, completion: @escaping (Bool) -> Void) {
        let deadline = Date().addingTimeInterval(timeout)
        func probe() {
            var req = URLRequest(url: url)
            req.timeoutInterval = 0.8
            URLSession.shared.dataTask(with: req) { _, resp, _ in
                if let http = resp as? HTTPURLResponse, http.statusCode == 200 {
                    DispatchQueue.main.async { completion(true) }
                    return
                }
                if Date() >= deadline {
                    DispatchQueue.main.async { completion(false) }
                    return
                }
                DispatchQueue.main.async { onProgress?() }
                DispatchQueue.global().asyncAfter(deadline: .now() + 0.15) {
                    probe()
                }
            }.resume()
        }
        probe()
    }

    // MARK: - Menu Bar

    private func revealSubfolder(named name: String) {
        let folder = coreDir.appendingPathComponent(name)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        NSWorkspace.shared.selectFile(nil, inFileViewerRootedAtPath: folder.path)
    }

    @objc private func menuOpenInBrowser() {
        if let url = serverURL {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func menuRevealAddons() { revealSubfolder(named: "addons") }
    @objc private func menuRevealProjects() { revealSubfolder(named: "projects") }
    @objc private func menuRevealTemplates() { revealSubfolder(named: "templates") }

    @objc private func menuShowAbout() {
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .center
        let credits = NSAttributedString(
            string: "Calm multi-window writing studio\n2027 Created by Daniel Wieser",
            attributes: [
                .font: NSFont.systemFont(ofSize: 12),
                .foregroundColor: NSColor.secondaryLabelColor,
                .paragraphStyle: paragraph
            ]
        )
        NSApp.orderFrontStandardAboutPanel(options: [
            .applicationName: "Trithemius",
            .applicationVersion: "1.0.0",
            .version: "1",
            .credits: credits
        ])
    }

    private func activeProjectId() -> String? {
        let keyWin = NSApp.keyWindow
        let candidateControllers: [TrithemiusWindowController] = {
            if let current = windows.first(where: { $0.window === keyWin }) {
                return [current] + windows.filter { $0 !== current }
            }
            return windows
        }()
        for wc in candidateControllers {
            if let path = wc.webView.url?.path {
                let parts = path.split(separator: "/").map(String.init)
                if let idx = parts.firstIndex(of: "project"), idx + 1 < parts.count {
                    return parts[idx + 1]
                }
            }
        }
        return nil
    }

    private func openActiveProjectRoute(_ routeSuffix: String, title: String, width: Double = 1140, height: Double = 780) {
        guard let projectId = activeProjectId(), let baseUrl = serverURL else {
            let alert = NSAlert()
            alert.messageText = "No Active Project"
            alert.informativeText = "Open a project first to access Project Settings, Design Studio, or Templates."
            alert.addButton(withTitle: "OK")
            alert.runModal()
            return
        }
        let targetString = "\(baseUrl.absoluteString)project/\(projectId)/\(routeSuffix)"
        guard let targetUrl = URL(string: targetString) else { return }
        let frame = NSRect(x: 190, y: 130, width: width, height: height)
        let wc = createWindow(frame: frame, title: title)
        wc.window.center()
        wc.webView.load(URLRequest(url: targetUrl))
    }

    @objc private func menuProjectSettings() {
        openActiveProjectRoute("export", title: "Project Settings — Export & Metadata")
    }

    @objc private func menuProjectDesignStudio() {
        openActiveProjectRoute("design", title: "Project Design Studio", width: 1240, height: 820)
    }

    @objc private func menuProjectTemplates() {
        openActiveProjectRoute("export?tab=layout", title: "Project Templates & Page Setup")
    }

    @objc private func menuProjectStructure() {
        openActiveProjectRoute("structure", title: "Structure & Organizer")
    }

    @objc private func menuProjectEntities() {
        openActiveProjectRoute("entities", title: "Entities & Story Bible")
    }

    @objc private func menuProjectBlocks() {
        openActiveProjectRoute("blocks", title: "Reusable Blocks")
    }

    @objc private func menuProjectAddons() {
        openActiveProjectRoute("addons", title: "Project Addons & Extensions")
    }

    @objc private func menuOpenSettings() {
        if let existing = settingsWindowController, existing.window.isVisible || windows.contains(where: { $0 === existing }) {
            existing.window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }
        guard let baseUrl = serverURL else { return }
        let settingsUrl = baseUrl.appendingPathComponent("settings")
        let frame = NSRect(x: 0, y: 0, width: 680, height: 600)
        let wc = createWindow(frame: frame, title: "Trithemius Settings")
        wc.window.center()
        wc.webView.load(URLRequest(url: settingsUrl))
        self.settingsWindowController = wc
        NSApp.activate(ignoringOtherApps: true)
    }

    private func setupMenuBar() {
        let mainMenu = NSMenu()

        // App Menu
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        let aboutItem = appMenu.addItem(withTitle: "About Trithemius", action: #selector(menuShowAbout), keyEquivalent: "")
        aboutItem.target = self
        appMenu.addItem(.separator())
        let settingsItem = appMenu.addItem(withTitle: "Settings…", action: #selector(menuOpenSettings), keyEquivalent: ",")
        settingsItem.target = self
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Open in Web Browser", action: #selector(menuOpenInBrowser), keyEquivalent: "B")
        appMenu.addItem(withTitle: "Reveal Addons Folder", action: #selector(menuRevealAddons), keyEquivalent: "")
        appMenu.addItem(withTitle: "Reveal Projects Folder", action: #selector(menuRevealProjects), keyEquivalent: "")
        appMenu.addItem(withTitle: "Reveal Templates Folder", action: #selector(menuRevealTemplates), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Trithemius", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        // File Menu
        let fileItem = NSMenuItem()
        mainMenu.addItem(fileItem)
        let fileMenu = NSMenu(title: "File")
        fileMenu.addItem(withTitle: "New Window", action: #selector(openMainWindow), keyEquivalent: "n")
        fileMenu.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileItem.submenu = fileMenu

        // Edit Menu (enables Cmd+C/V/X/Z/A inside WKWebView)
        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        // Project Menu
        let projectItem = NSMenuItem()
        mainMenu.addItem(projectItem)
        let projectMenu = NSMenu(title: "Project")
        let projSettingsItem = projectMenu.addItem(withTitle: "Project Settings…", action: #selector(menuProjectSettings), keyEquivalent: ",")
        projSettingsItem.keyEquivalentModifierMask = [.command, .shift]
        projSettingsItem.target = self
        let designItem = projectMenu.addItem(withTitle: "Design Studio…", action: #selector(menuProjectDesignStudio), keyEquivalent: "D")
        designItem.target = self
        let tplItem = projectMenu.addItem(withTitle: "Templates & Page Setup…", action: #selector(menuProjectTemplates), keyEquivalent: "T")
        tplItem.target = self
        projectMenu.addItem(.separator())
        let structItem = projectMenu.addItem(withTitle: "Structure & Organizer…", action: #selector(menuProjectStructure), keyEquivalent: "")
        structItem.target = self
        let entItem = projectMenu.addItem(withTitle: "Entities & Variables…", action: #selector(menuProjectEntities), keyEquivalent: "")
        entItem.target = self
        let blkItem = projectMenu.addItem(withTitle: "Reusable Blocks…", action: #selector(menuProjectBlocks), keyEquivalent: "")
        blkItem.target = self
        let addonItem = projectMenu.addItem(withTitle: "Addons & Extensions…", action: #selector(menuProjectAddons), keyEquivalent: "")
        addonItem.target = self
        projectItem.submenu = projectMenu

        // Window Menu
        let winItem = NSMenuItem()
        mainMenu.addItem(winItem)
        let winMenu = NSMenu(title: "Window")
        winMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        winItem.submenu = winMenu

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = winMenu
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.activate(ignoringOtherApps: true)
app.run()
