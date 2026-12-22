import AppKit

// A disposable application for the macOS normal-quit integration test.
// No access to the user's clients or their project files.
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(
    contentRect: NSRect(x: 32, y: 32, width: 280, height: 72),
    styleMask: [.titled, .closable],
    backing: .buffered,
    defer: false
)
window.title = "QuotaPilot · 临时重启测试"
window.orderBack(nil)
let marker = URL(fileURLWithPath: CommandLine.arguments[1])
let profile = ProcessInfo.processInfo.environment["CODEX_HOME"] ?? "default"
try profile.write(to: marker, atomically: true, encoding: .utf8)
DispatchQueue.main.asyncAfter(deadline: .now() + 25) { app.terminate(nil) }
app.run()
