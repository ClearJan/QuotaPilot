# QuotaPilot 使用指南

[项目主页](../README.zh-CN.md) · [English](guide.md) · [隐私及安全](../SECURITY.md)

QuotaPilot 是一款独立的 macOS 和 Windows 桌面工具，可在一个界面查看 Gemini、Antigravity 和 Codex 的剩余额度、跟踪重置时间并切换账号。主窗口和托盘面板支持简体中文及英文，默认跟随系统，可在设置中切换。原生菜单、小组件和部分报错可能沿用原语言。

## 安装

- macOS 14 及以上版本支持 Apple 芯片和 Intel 芯片。打开通用 DMG，将 QuotaPilot 拖到“应用程序”。本地构建使用临时签名，未做 Apple 公证。原版 GeminiQuota 建议先退出，避免两个应用同时刷新。
- Windows x64 可以运行安装程序。若使用便携包，需完整解压，再运行 **QuotaPilot.exe**。请将同目录的 **WebView2Loader.dll** 一起保留，安装或更新 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)。请使用最新 Evergreen 运行时，独立网页会话要求运行时版本至少为 101。Windows 程序未做 Authenticode 签名。
- 默认关闭主窗口会收起到菜单栏或系统托盘。左键打开快速面板，右键可退出。点击固定按钮可让快速面板保持置顶，拖动顶部移动位置。Mac 版还有 WidgetKit 桌面小组件，可从系统小组件图库添加。

## 快速操作

- **快速切号**　点击右上角的「快速切号」，或在主窗口按 Mac 的 ⌘ K / Windows 的 Ctrl + K。搜索平台、账号别名或邮箱，支持“反重力”等关键词。按 ↑ ↓ 选账号，回车执行高亮行右侧的操作，Shift + 回车查看详情，Esc 关闭。桌面重启沿用保存确认设置，开启免确认后回车会立即重启。隐私模式下可按平台和编号搜索，真实别名和邮箱不参与匹配。
- **星标账号**　在账号详情右上角点星形图标即可保存。星标账号在默认排序、快速切号和托盘中优先排列，当前账号保持不变。
- **重置日程**　点击卡片下的「下次重置」可按本地日期查看所有额度组的重置时间。支持按服务筛选，点击任一条可查看该账号详情。日程只列出有效记录中服务已提供的未来时间。列表里的「最早重置」只比较各账号当前显示组的所有周期。
- **筛选刷新**　列表旁有对应账号时会出现「星标」「低额度」「待更新」。再次点击可取消筛选。低额度按当前显示组判断，任一周期的剩余百分比不高于设置阈值或剩余次数为零即会列出。过期、未同步或失败的记录只列入待更新。搜索或筛选后，主窗口的刷新按钮与 ⌘ / Ctrl + R 只更新匹配账号。自动监测范围不变。
- 窗口、弹窗、切换账号和额度环的过渡效果遵循系统的“减少动态效果”设置。

## 在原桌面应用中切号

**Antigravity 和 Codex 的桌面切号为实验功能。** QuotaPilot 会先检查目标账号，正常退出已运行的同一款客户端，等它完全退出，然后带着指定配置启动原程序。客户端原来没开时只启动一次。桌面路径不会打开网页、终端或并行实例作为替代。首次授权和登录失效时，官方登录流程可能会打开浏览器。

1. 先在「添加账号」中选择 Antigravity 或 Codex，再选「本机默认」，核对它的邮箱和额度。若已存在该记录，直接查看即可。这是你切回原配置的入口。
2. 为另一个账号选择「桌面账号」，完成官方登录，等待额度刷新。反重力网页与桌面应用分别授权。使用过 Codex 独立配置的用户可沿用原配置，请先退出多余的并行窗口。
3. 保存文件，等待任务结束，再点账号行或托盘里的「重启切号」。**重启会中断进行中的任务，包含新版 ChatGPT 应用里的 Codex 任务。** 如果遇到保存对话框，请在客户端处理。若 Windows 只收起到托盘，请在托盘中完全退出后重试。
4. 核对客户端头像下的邮箱和工作区。QuotaPilot 在重启前后通过 CLI 核对登录配置，同时核对启动的应用路径及进程。「已选」只代表 QuotaPilot 当前展示的账号，无法证明客户端内部最终采用了同一身份。若仍显示原账号或要求重新登录，先停止使用该配置，切回「本机默认」。
5. 验证账号 A → B → A 都符合预期后，可在「设置 → 桌面切号 → 一键重启，跳过保存确认」开启单击执行。默认关闭。开启后主窗口和托盘都不再询问是否已保存。

原账号的配置和历史留在原位置。新增账号有自己的目录，历史分开保存，切回原配置可以继续使用原来的历史。切换只影响这次启动的进程，从程序坞或开始菜单直接启动时可能回到本机默认。不会迁移历史、修改系统级环境变量或强制结束进程。若客户端未能启动，可以按原来的方式重新打开。

| 平台 | 登录和额度 | 客户端要求 |
| --- | --- | --- |
| Gemini | [Google 用量页](https://gemini.google.com/usage) | 沿用独立网页会话 |
| Antigravity | 官方 `agy login --status` 和 [agy usage --json](https://antigravity.google/docs/cli/commands/usage/) | Antigravity 桌面 App、兼容的 agy 和后台服务 |
| Codex | 官方 [App Server](https://learn.chatgpt.com/docs/app-server) 的账号和额度查询 | ChatGPT / Codex 桌面应用及官方 Codex CLI，部分版本已内置 CLI |

### Gemini

Mac 首次启动会读取原版的 `~/Library/Application Support/GeminiQuota/accounts.json` 和轮询间隔，沿用原来的 WebKit 容器标识及应用标识，保留原文件。记录会迁移别名、邮箱、监测开关、当前账号和已有额度。旧版标签、固定到小组件的选择和电池信息不再使用。跨电脑或跨系统需要在对应设备重新登录。

网页结构、用量页面的可用性和 Google 登录策略可能变化。如果出现验证提示，选择账号详情里的“打开用量页”，按照 Google 页面操作。若遇到[不支持的浏览器](https://support.google.com/accounts/answer/7675428?hl=zh-Hans)，嵌入式登录可能不可用。应用不导入其他浏览器的 Cookie。识别不到身份时不会声称已经切换成功。移除账号会关闭其窗口。共用的网页会话会保留至最后一个关联账号被移除。

### Antigravity

QuotaPilot 直接管理 Antigravity 桌面应用的正常退出与重启。切换前后都会通过官方 agy 核对登录配置。本机默认登录与新增账号分别保存。

- [官方登录说明](https://antigravity.google/docs/install/)提到默认使用系统凭据存储。新增账号通过官方程序首次登录。QuotaPilot 为该账号设置独立的 HOME，Windows 也设置 USERPROFILE，并启用客户端的本地文件登录模式。该模式有[社区的 CLI 使用报告](https://github.com/nguyenthanguth/agy-parallel)，尚无 Google 对桌面版本兼容性的保证。缺少相应选项标识时会停止操作。某些版本的桌面端可能仍沿用默认登录，CLI 与桌面应用的授权也可能不同。
- 新登录目录位于下方数据目录的 `profiles/<配置 ID>/`。登录文件可能是明文，不能随意分享或纳入公开同步。独立 HOME 也可能影响客户端查找 Git、SSH 和工具配置。移除反重力账号只删除列表记录，保留本地登录文件和历史。若需注销，先在对应客户端中退出。
- 使用「独立网页」时，可以关联已验证的 Gemini 账号。关联后两个平台共用 Google 网页登录，额度分别更新。

### Codex

- QuotaPilot 支持检测独立 Codex 客户端以及集成 Codex 的 [ChatGPT 桌面应用](https://help.openai.com/en/articles/20001276-moving-to-the-new-chatgpt-desktop-app)。需要 ChatGPT 订阅登录才能读取订阅额度，API Key 单独计费。
- 官方 [app-server](https://learn.chatgpt.com/docs/app-server) 支持读取登录身份与额度，暂无公开接口保证将原生桌面窗口切换到指定账号。[多账号需求](https://github.com/openai/codex/issues/51224)也记录了这一限制。独立配置通过 `CODEX_HOME` 传给原应用，不指定额外的 Electron 用户目录。客户端可能沿用桌面应用原会话。不要从 CLI 查询成功推断桌面已切换。
- 系统默认账号和独立账号都可以切回。关闭「Codex 桌面切号」后才会显式改为 CLI 模式。移除独立账号前请先退出对应的桌面客户端。移除时调用该目录的 `codex logout`，保留本地配置和历史。移除「本机默认」只影响列表。

## 额度与隐私

- 所有百分比表示**剩余**。可按模型组、账号、套餐查看，服务只返回单个周期时只显示该周期。未读到额度显示待同步或错误，刷新失败时保留上次成功记录。重置时再查询，禁止把倒计时到零直接换算成满额。
- 点击额度可查看该组各周期的重置日期。总览的重置倒计时对应圆环周期。菜单栏数字和小组件摘要使用该账号所选组内最低的可用百分比。小组件的更新频率由 macOS 决定。
- 默认每 5 分钟检查启用监测的账号。可逐个暂停，或在设置中更改间隔。点击刷新可手动更新，遇到 429 会延后重试。提醒默认关闭，开启并授予通知权限后，跨过低额度阈值或从零恢复时发送通知。
- 账号别名、邮箱、套餐、额度和设置保存在本机 `pilot-v2.json` 中。Mac 路径为 `~/Library/Application Support/com.opensource.geminiquota/QuotaPilot/`，Windows 为 `%APPDATA%` 下的 `com.opensource.geminiquota/QuotaPilot/`。该文件是明文元数据，请保护个人系统账号。
- 隐私模式遮盖 QuotaPilot 里的别名和邮箱，隐藏菜单栏摘要，并让下次生成的小组件快照不含额度。第三方登录页和终端输出由对应服务控制。
- 快捷键支持 Cmd / Ctrl + R 刷新，Cmd / Ctrl + N 添加，Cmd / Ctrl + F 搜索，Cmd / Ctrl + 逗号打开设置。

## 开发和测试

本机项目目录内如已有独立工具链，可先从项目根目录运行 `source scripts/local-env.sh`，仅对当前终端生效。

项目使用 Tauri 2、Rust、React 19、TypeScript 和 Vite。安装 Node 24、Rust stable 及 [Tauri 构建前置工具](https://v2.tauri.app/start/prerequisites/)。Windows 需要 MSVC 和 WebView2，Mac 需要 Xcode Command Line Tools。

```sh
npm ci
npm run check
npm run tauri dev
```

`npm run dev` 仅在本机浏览器提供演示数据，可加 `?empty=1` 或 `?tray=1` 检查空状态和托盘样式。运行 `npm run demo` 可生成独立的 `release/QuotaPilot-Demo.html`。桌面端读取真实的本机账号。普通测试使用模拟数据，不登录真实账号。可在已安装对应客户端的开发机单独检查空配置隔离，或对已登录的 Codex、Antigravity 执行额外的只读联调。

```sh
cargo test --manifest-path src-tauri/Cargo.toml isolated_cli_starts_signed_out -- --ignored
cargo test --manifest-path src-tauri/Cargo.toml agy_empty_profile -- --ignored
# macOS 专用，会编译并重启一个一次性 AppKit 测试程序
cargo test --manifest-path src-tauri/Cargo.toml mac_lifecycle_fixture -- --ignored
cargo test --manifest-path src-tauri/Cargo.toml read_live_codex -- --ignored
cargo test --manifest-path src-tauri/Cargo.toml read_live_agy -- --ignored --nocapture
```

### 打包

```sh
# 当前 Mac 芯片
bash scripts/macos.sh

# 通用 Mac 版
rustup target add x86_64-apple-darwin aarch64-apple-darwin
bash scripts/macos.sh --universal

# 在 Windows x64 上构建 NSIS 安装程序
npm run tauri build -- --bundles nsis
```

Mac 产物位于 `release/`，Windows 安装程序位于 `src-tauri/target/release/bundle/nsis/`。Windows 交叉编译便携版需要 LLVM-MinGW 和 `x86_64-pc-windows-gnullvm`，使用 `bash scripts/windows-portable.sh`。请保留 Microsoft WebView2 加载器。

运行可执行文件并传入 `--self-check` 可用临时目录检查主窗口、设置页、托盘、星标同步、重置日程、快速切号面板和数据更新。Mac 上需要先退出已运行的 QuotaPilot 再额外传入 `--check-import`，此时检查会改为从旧版启用监测的会话中选择一个，只读访问 Google 用量页。常规自检不访问账号。

GitHub Actions 会构建两个平台，只有推送 `v*` 标签才会创建发布。发布前请补齐开发者签名、公证和真机回归。

## 验收重点

1. 在目标系统首次安装后检查 CLI 发现、托盘和空状态，确认关闭再打开仍保留设置。
2. 两个 Gemini 账号分别完成登录并核对邮箱及用量页。反复切号后保持各自会话，身份不符时保留原选中状态。
3. 核对反重力本机默认与独立账号的用量和邮箱。在 Mac 和 Windows 上分别执行 A → B → A，核对桌面身份、配置和历史，重启一小时后再次核对。
4. 用两个 Codex 账号执行同样测试。若出现保存提示、进程未退出、存在多个实例或登录不符，确认程序不会继续启动第二个实例。
5. 验证无网络、限频、额度为零、只有周额度等情形。临时启用隐私模式检查主窗口、托盘和小组件。
