# QuotaPilot user guide

[Project](../README.md) · [简体中文](guide.zh-CN.md) · [Security and privacy](../SECURITY.md)

## Set up a service

Use the [release page](https://github.com/ClearJan/QuotaPilot/releases) to download a build for macOS 14+ or Windows x64. The macOS DMG contains a universal app with a widget. On Windows, keep `WebView2Loader.dll` next to the executable if using the portable ZIP. Install the [WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if needed. The beta is not notarized on Mac or publisher-signed on Windows.

Quit the old GeminiQuota app before first launch. The macOS version can import the old account list and polling interval while retaining the original files. Existing IDs let the app reuse WebKit containers. A new device requires new sign-ins.

### Gemini

Choose **Add account → Gemini** and sign in on the provider's page. Each web account has a separate session. If a reading is missing, open the account details and select **Open usage**. Follow any prompts on the page. Provider policy can block embedded sign-in and usage page changes can break recognition. QuotaPilot does not import cookies from your usual browser.

### Antigravity

For desktop use, install the client and a compatible official `agy` CLI. Use the default entry to check the current identity and quota. A separate desktop profile opens the provider’s login flow. The app checks the CLI with `agy login --status` and reads [usage data](https://antigravity.google/docs/cli/commands/usage/) with `agy usage --json`.

Managed profiles use a separate home directory and file-based sign-in. The resulting files may contain plaintext credentials. A different home can also affect Git, SSH or other tool configuration. A compatible CLI does not guarantee that every desktop build will honor the selected profile.

A web profile switches the Antigravity webpage only. Linking an existing verified Gemini account shares its Google web session. Signing out of either can affect both.

### Codex

The app queries account and rate-limit data through the official Codex CLI app server. API billing is separate from subscription quota. Some desktop versions include a CLI. Check **Settings → Services** to see what was detected.

Use a default entry for your existing profile. Additional profiles use separate `CODEX_HOME` directories. Turning off desktop switching in settings explicitly selects CLI mode and opens a new terminal instead.

## Test desktop switching carefully

1. Save files and finish running tasks. Close extra instances of the target app.
2. Add or verify your default profile, then sign in to a second profile. Check the two identities.
3. Choose **Restart** for the target. QuotaPilot asks the existing application to quit normally, waits for exit and starts the same application with the target profile. Respond to save prompts in the client. If Windows hides it in the tray, quit it there first.
4. Check the actual email and workspace in the desktop client. A CLI identity check and a process check cannot establish which session the app kept. If the identity differs, stop and return to the default profile. Launching from the Dock or Start menu may restore the default profile.
5. Test switching back. Profiles keep separate histories. Only consider **Restart without confirmation** after verifying both directions. This option affects the tray and keyboard actions too.

## Read quotas and reset times

Percentages show remaining quota. The main ring favors a five-hour window when available. The displayed group determines the account row, low-quota filter and tray summary. Open details to select the group. The menu bar and widget use the lowest available percentage in that group.

**Next reset** opens the schedule. It includes future timestamps from all groups with current data, in local time. The account list uses the earliest reset within the displayed group. A deadline never automatically turns a reading into 100%. Failed updates keep the previous reading marked as outdated.

Monitoring runs every five minutes by default. You can change the interval, pause individual accounts or enable threshold alerts. Rate limits delay retries. A filtered manual refresh only covers matching accounts. Closing the window keeps the app in the tray. Right-click its icon to quit.

## Build from source

Use Node.js 24, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). macOS requires the Xcode tools and SDK. Windows requires MSVC and WebView2.

```sh
npm ci
npm run check
npm run demo
```

Open `release/QuotaPilot-Demo.html` for the offline sample dashboard. To develop the UI, use `npm run dev` with `?lang=en`, `?lang=zh`, `?empty=1` or `?tray=1`. For the desktop application use `npm run tauri dev` after stopping the preview server. Desktop mode uses the real local profile store.

| Target | Command |
| --- | --- |
| Current Mac | `bash scripts/macos.sh` |
| Universal Mac | `rustup target add x86_64-apple-darwin aarch64-apple-darwin` then `bash scripts/macos.sh --universal` |
| Windows installer on Windows x64 | `npm run tauri build -- --bundles nsis` |
| Windows portable archive on a Unix build host | Install LLVM-MinGW and Rust target `x86_64-pc-windows-gnullvm`, then `bash scripts/windows-portable.sh` |

The app binary accepts `--self-check` for a temporary-data smoke test. Native identity checks and real account switching require a separate authorized test environment. See [Contributing](../CONTRIBUTING.md) for release checks.
