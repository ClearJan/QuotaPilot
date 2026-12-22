<img src="docs/images/banner.svg" alt="QuotaPilot · Gemini, Antigravity and Codex · macOS and Windows" width="100%">

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a></p>

<p align="center"><a href="https://github.com/ClearJan/QuotaPilot/releases"><b>Download the beta</b></a> · <a href="docs/guide.md">User guide</a> · <a href="SECURITY.md">Privacy &amp; security</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="LICENSE">MIT</a></p>

# QuotaPilot

**See which account has quota left and when it resets.** QuotaPilot puts Gemini, Antigravity and Codex in one desktop dashboard. Check short and weekly limits, compare your own accounts and open the one you need from the keyboard or tray.

Press **⌘ K** on macOS or **Ctrl K** on Windows to search. The action on each row tells you what will happen before you press Enter.

<p align="center">
  <img width="100%" alt="Remaining quotas across six example accounts" src="docs/images/overview-en.png">
</p>
<p align="center">
  <img width="49%" alt="Find an account using Quick switch" src="docs/images/quick-en.png">
  <img width="49%" alt="Upcoming quota resets grouped by local date" src="docs/images/schedule-en.png">
</p>

*The screenshots use fictional demo accounts. Percentages show quota remaining. Real limits and reset times depend on your provider and plan.*

## Get started

1. Choose a [release](https://github.com/ClearJan/QuotaPilot/releases). On **macOS 14+**, open the universal DMG and drag QuotaPilot to Applications. On **Windows x64**, run the installer or extract the entire portable ZIP if available. Windows requires [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/).
2. Select **Add account**. For Antigravity or Codex, start with your existing default profile, then add a separate profile if needed. Sign in through the provider.
3. Click a quota card to inspect every time window. Star an account to keep it near the top. Click **Next reset** for the schedule across model groups. Close the window to keep monitoring from the tray.

> [!IMPORTANT]
> This is a beta. The macOS build is ad hoc signed and has not been notarized. Windows binaries are unsigned. Verify the download against the release checksums. You can also build from source.

## How switching works

| Service | Where the numbers come from | What switching does |
| --- | --- | --- |
| Gemini | [Google usage page](https://gemini.google.com/usage) | Opens an independent Google web session. Your default browser account stays unchanged. |
| Antigravity | Official `agy` CLI or a separate web session | Restarts the installed desktop client with the chosen profile, or switches the web session if you added a web account. |
| Codex | Official Codex CLI and app server | Restarts the detected ChatGPT or Codex desktop application. An optional CLI mode starts a terminal. |

> [!WARNING]
> **Desktop switching is experimental.** Save your work first. Restarting interrupts active tasks. QuotaPilot checks the CLI profile and the running process. A desktop client can keep an earlier session. Verify the email and workspace in the client after every switch. A “Selected” badge describes QuotaPilot’s selection.

## Everyday controls

- **Quick switch** — use ↑ and ↓, Enter to run the displayed action, Shift + Enter for details and Esc to close.
- **Filters** — show favorites, low balances or outdated readings. Refresh only the visible results with ⌘ / Ctrl + R. Automatic monitoring keeps its own schedule.
- **Menu bar and tray** — pin the quick panel, enable threshold alerts or add the macOS widget.
- **Privacy mode** — mask names and email addresses before sharing your screen. Local account metadata remains readable on disk. Some CLI profiles can contain plaintext sign-in files. Keep those directories private.
- **Language** — the main window and tray panel support English and Simplified Chinese. The default follows your system. You can change it in Settings.

## Try it without signing in

With Node.js 24, run the browser demo using the sample data shown above.

```sh
git clone https://github.com/ClearJan/QuotaPilot.git
cd QuotaPilot
npm ci
npm run dev
```

Open [the demo](http://127.0.0.1:1420/?lang=en). Reload to reset the sample accounts. To build the desktop app, install stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), then follow the [build guide](docs/guide.md#build-from-source).

## Project

[What's changed](CHANGELOG.md) · [Report a bug](https://github.com/ClearJan/QuotaPilot/issues/new/choose) · [Report a security issue privately](https://github.com/ClearJan/QuotaPilot/security/advisories/new)

QuotaPilot builds on [GeminiQuota](https://github.com/ClearJan/GeminiQuota) and is distributed under the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt). The service tiles are original QuotaPilot artwork. Product names belong to their owners. This is an independent project with no affiliation with Google or OpenAI.
