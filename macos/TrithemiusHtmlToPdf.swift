/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import Cocoa
import WebKit

final class PdfRenderer: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private let htmlURL: URL
    private let outURL: URL
    private let widthPt: CGFloat
    private let heightPt: CGFloat
    private let marginTopPt: CGFloat
    private let marginBottomPt: CGFloat
    private let marginLeftPt: CGFloat
    private let marginRightPt: CGFloat

    private var window: NSWindow!
    private var webView: WKWebView!
    private var exitCode: Int32 = 1

    init(
        htmlURL: URL,
        outURL: URL,
        widthPt: CGFloat,
        heightPt: CGFloat,
        marginTopPt: CGFloat,
        marginBottomPt: CGFloat,
        marginLeftPt: CGFloat,
        marginRightPt: CGFloat
    ) {
        self.htmlURL = htmlURL
        self.outURL = outURL
        self.widthPt = max(100, widthPt)
        self.heightPt = max(100, heightPt)
        self.marginTopPt = max(0, marginTopPt)
        self.marginBottomPt = max(0, marginBottomPt)
        self.marginLeftPt = max(0, marginLeftPt)
        self.marginRightPt = max(0, marginRightPt)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 30.0) {
            fputs("TrithemiusHtmlToPdf timed out.\n", stderr)
            exit(1)
        }

        let contentW = max(80, widthPt - marginLeftPt - marginRightPt)
        let contentH = max(80, heightPt - marginTopPt - marginBottomPt)
        let rect = NSRect(x: -10000, y: -10000, width: contentW, height: contentH)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        let cfg = WKWebViewConfiguration()
        cfg.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        webView = WKWebView(frame: NSRect(x: 0, y: 0, width: contentW, height: contentH), configuration: cfg)
        webView.navigationDelegate = self
        window.contentView = webView

        let readAccessDir = htmlURL.deletingLastPathComponent()
        webView.loadFileURL(htmlURL, allowingReadAccessTo: readAccessDir)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fputs("WebView navigation failed: \(error.localizedDescription)\n", stderr)
        exit(1)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fputs("WebView provisional navigation failed: \(error.localizedDescription)\n", stderr)
        exit(1)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Give local fonts & SVG/PNG assets a moment to settle
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) {
            self.exportPdf()
        }
    }

    private func exportPdf() {
        let printInfo = NSPrintInfo()
        printInfo.paperSize = NSSize(width: widthPt, height: heightPt)
        printInfo.topMargin = marginTopPt
        printInfo.bottomMargin = marginBottomPt
        printInfo.leftMargin = marginLeftPt
        printInfo.rightMargin = marginRightPt
        printInfo.horizontalPagination = .fit
        printInfo.verticalPagination = .automatic
        printInfo.isHorizontallyCentered = false
        printInfo.isVerticallyCentered = false
        printInfo.jobDisposition = .save
        printInfo.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = outURL

        let op = webView.printOperation(with: printInfo)
        op.showsPrintPanel = false
        op.showsProgressPanel = false
        op.view?.frame = NSRect(x: 0, y: 0, width: widthPt, height: heightPt)
        op.runModal(
            for: window,
            delegate: self,
            didRun: #selector(printOperationDidRun(_:success:contextInfo:)),
            contextInfo: nil
        )
    }

    @objc private func printOperationDidRun(
        _ printOperation: NSPrintOperation,
        success: Bool,
        contextInfo: UnsafeMutableRawPointer?
    ) {
        if success && FileManager.default.fileExists(atPath: outURL.path) {
            exitCode = 0
        } else {
            fputs("WebKit NSPrintOperation failed to save PDF.\n", stderr)
            exitCode = 1
        }
        exit(exitCode)
    }
}

let args = CommandLine.arguments
guard args.count >= 9 else {
    fputs("Usage: trithemius-html2pdf <input.html> <output.pdf> <wPt> <hPt> <topPt> <bottomPt> <leftPt> <rightPt>\n", stderr)
    exit(2)
}

let htmlURL = URL(fileURLWithPath: args[1])
let outURL = URL(fileURLWithPath: args[2])
let wPt = CGFloat(Double(args[3]) ?? 432)
let hPt = CGFloat(Double(args[4]) ?? 648)
let tPt = CGFloat(Double(args[5]) ?? 51)
let bPt = CGFloat(Double(args[6]) ?? 56)
let lPt = CGFloat(Double(args[7]) ?? 54)
let rPt = CGFloat(Double(args[8]) ?? 42)

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let renderer = PdfRenderer(
    htmlURL: htmlURL,
    outURL: outURL,
    widthPt: wPt,
    heightPt: hPt,
    marginTopPt: tPt,
    marginBottomPt: bPt,
    marginLeftPt: lPt,
    marginRightPt: rPt
)
app.delegate = renderer
app.run()
