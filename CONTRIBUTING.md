# Contributing to QuotaPilot

Issues and pull requests are welcome in English or Simplified Chinese. [中文指南](#中文指南)

## Start with a small change

Use a [bug report or feature request](https://github.com/ClearJan/QuotaPilot/issues/new/choose) to explain the user problem. For security concerns, use the [private reporting instructions](SECURITY.md). Keep credentials, account files, login URLs, real emails and full logs out of issues, screenshots and test cases.

## Run locally

Use Node.js 24, stable Rust and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS. Windows builds require the MSVC toolchain and WebView2. macOS builds with the widget require the macOS 14 SDK or newer.

```sh
npm ci
npm run dev
```

The browser preview at <http://127.0.0.1:1420> uses fictional accounts. Add `?empty=1` to test the first launch or `?tray=1` to test the tray. Reloading resets the sample accounts. Use this preview for screenshots.

`npm run tauri dev` starts the desktop app with access to local profiles. Stop the browser preview first so the port is free. Test desktop changes with a separate OS account or disposable profiles. Save work before restarting any client.

## Check a change

```sh
npm run check
npm run demo
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --locked -- -D warnings
```

- Put frontend tests in `tests/*.test.mjs` and native tests beside the affected Rust module. Use invented responses, including examples for missing data or failed refreshes.
- Verify user-facing changes in English and Chinese, light and dark themes, and privacy mode. Check the tray when a change affects account labels or quota values.
- Keep any tests requiring real sign-in or an external client opt-in. The bundled app's `--self-check` runs with temporary data. A passing check does not establish the identity of a real desktop client.
- Describe what you tested, any platforms you could not test and the user-visible impact. Include a demo screenshot for visual changes.

## Release checks for maintainers

Pull requests, pushes to `main` and manual runs of [Desktop builds](.github/workflows/release.yml) test and package both platforms without publishing. Inspect the artifacts and test account switching with authorized test profiles. Verify the target email and workspace inside the client after switching A → B → A. Check that cancelling leaves the original client running.

For a public release, align the versions in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`. Push a matching `v<version>` tag only when ready to publish. The release job attaches a universal macOS DMG, a Windows x64 NSIS installer and `SHA256SUMS.txt`. A suffix such as `-beta.1` marks a prerelease.

If GitHub cannot assign a runner, retry the affected jobs from the **Actions** tab. Check whether you are viewing a branch or tag run first. For tags using this workflow, a retry leaves an existing release with both installers and checksums unchanged. If any required file is missing, publication stops for manual review.

## 中文指南

- 欢迎使用中文提交问题和改动。安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。不要上传真实邮箱、凭据、账号文件、登录链接或原始日志。
- 安装 Node.js 24、稳定版 Rust 和 [Tauri 构建环境](https://v2.tauri.app/start/prerequisites/)。依次运行 `npm ci` 和 `npm run dev`，使用演示账号复现问题和截图。
- 桌面开发模式 `npm run tauri dev` 会访问本机配置。请先关闭网页预览，并使用独立测试环境。重启客户端前请保存工作。
- 提交前运行上面的检查命令。涉及界面时请验证中英文、深浅色和隐私模式，注明已测平台和未验证的场景。
- 主分支推送、拉取请求和手动运行只会验证并打包。推送与软件版本一致的 `v` 开头的标签会触发公开发布。
- 如果 GitHub 未能分配构建机，在 **Actions** 中确认是分支还是标签任务，再重试受影响的任务。使用此流程的标签重试时会保留已有的完整发布，若缺少任一安装包或校验文件则停止并提示人工检查。
