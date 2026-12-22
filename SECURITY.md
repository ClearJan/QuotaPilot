# Security and privacy / 安全与隐私

## Report privately / 私下报告

[Open a private vulnerability report](https://github.com/ClearJan/QuotaPilot/security/advisories/new) in English or Chinese. Include the QuotaPilot version, OS, provider, a minimal reproduction using invented data, expected behavior and impact. The current beta is the active development line.

Never include credentials, browser cookies, sign-in links, account files, personal email addresses or unredacted logs. If you exposed a credential, revoke it through the provider. Avoid posting sensitive details in public issues or pull requests.

请通过 [GitHub 私密报告入口](https://github.com/ClearJan/QuotaPilot/security/advisories/new) 提交问题。可使用中文，建议提供版本、系统、受影响平台、使用模拟数据的复现步骤及影响范围。当前维护版本为最新 Beta。请勿公开凭据、Cookie、登录链接、账号文件、真实邮箱和原始日志。如果凭据已暴露，请通过对应服务撤销。

## What stays on this device

QuotaPilot has no account server. The desktop app contacts provider pages and invokes local provider tools to obtain account and usage information. Their authentication flows, network traffic and storage are controlled by those providers. Only use profiles you own or are authorized to access.

| Location | Contents |
| --- | --- |
| macOS `~/Library/Application Support/com.opensource.geminiquota/QuotaPilot/` | App data. The legacy identifier preserves existing profiles. |
| Windows `%APPDATA%\com.opensource.geminiquota\QuotaPilot\` | App data for the current Windows user. |
| `pilot-v2.json` | Unencrypted aliases, emails, quota snapshots, settings, IDs and last errors. |
| `profiles/` | Independent CLI homes. **These can contain credentials and session history.** Antigravity uses file-based authentication for managed profiles. |
| `widget/limits.json` | On macOS, reduced snapshots for the widget. |
| OS WebView storage | Web sign-in sessions, cookies and the UI language preference. |

- **Privacy mode** hides names and email addresses in the dashboard, suppresses menu bar percentages and omits quota values and expiry times from subsequent widget snapshots. It does not encrypt data, clear existing OS notifications or control provider windows, web page titles, terminal output, backups or screen recordings.
- **Account removal** has different effects by provider. A shared web session is kept until its last account is removed. A managed Codex account invokes logout for its profile. Removing an Antigravity profile from the list preserves its files. Sign out through the provider before retiring a profile. Removing the system default entry only removes its list record.
- **Restarting a desktop client** interrupts active work. Verify the account and workspace in the actual client after a switch. Keep the confirmation enabled until you have verified your exact setup. Your default profile and additional profiles may have different histories.
- Keep account directories out of source control, public cloud shares and bug reports. For screenshots use `npm run dev`, which loads fictional data. The desktop command `npm run tauri dev` uses real local settings.

## 本机数据与边界

QuotaPilot 没有自建账号服务器。桌面版会打开服务商页面或调用本机官方工具读取身份和用量。登录、网络通信和部分存储由服务商控制。请只使用属于你或已获授权的账号。

- 上表列出了数据目录。本机 `pilot-v2.json` 含明文邮箱、别名、额度、设置及最近错误。`profiles/` 可能含登录凭据和历史。独立反重力账号使用文件登录模式。网页会话由系统 WebView 保存。
- 隐私模式用于遮盖显示内容，不加密磁盘文件。第三方网页、终端、已生成的通知和旧的小组件快照可能仍有信息。
- 共用网页会话保留到最后一个关联项移除。移除独立 Codex 账号会尝试注销该配置。移除反重力账号保留登录文件。移除本机默认项只移除列表记录。停用账号时请先在对应服务注销。
- 重启客户端会中断工作。请先保存，再核对实际客户端中的邮箱和工作区。请勿将数据目录放入公开仓库或共享盘。截图可用 `npm run dev` 的演示数据。
