<img src="docs/images/banner.svg" alt="QuotaPilot · Gemini, Antigravity and Codex · macOS and Windows" width="100%">

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a></p>

<p align="center"><a href="https://github.com/ClearJan/QuotaPilot/releases"><b>下载测试版</b></a> · <a href="docs/guide.zh-CN.md">使用指南</a> · <a href="SECURITY.md">隐私与安全</a> · <a href="CONTRIBUTING.md">参与贡献</a> · <a href="LICENSE">MIT 许可</a></p>

# QuotaPilot

**哪个账号还有额度？下一次什么时候重置？** 在一个桌面窗口查看 Gemini、Antigravity（反重力）和 Codex 的剩余额度，按模型组和周期比较自己的账号，也可以从菜单栏或系统托盘操作。

按 **⌘ K**（Mac）或 **Ctrl K**（Windows），输入账号别名、邮箱或平台名。每行右侧会显示按下回车后执行的操作。

<p align="center">
  <img width="100%" alt="总览展示六个演示账号的剩余额度" src="docs/images/overview-zh.png">
</p>
<p align="center">
  <img width="49%" alt="用快速切号查找账号" src="docs/images/quick-zh.png">
  <img width="49%" alt="按本地日期排列的重置日程" src="docs/images/schedule-zh.png">
</p>

*截图均使用虚构账号。百分比代表剩余额度，实际可用周期和重置时间由服务及套餐决定。*

## 三步开始

1. 从[发布页](https://github.com/ClearJan/QuotaPilot/releases)选择适合的版本。**macOS 14 及以上**打开通用 DMG，把应用拖到“应用程序”。**Windows x64** 使用安装程序或完整解压便携包，需要 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)。
2. 点击「添加账号」。反重力和 Codex 建议先核对「本机默认」，再按需添加桌面账号，按官方流程登录。
3. 点击额度圆环查看各个周期，点亮账号详情右上角的星标可将其排到前面。点击「下次重置」查看全部模型组的日程。关闭窗口后仍可在托盘查看。

> [!IMPORTANT]
> 目前为测试版。Mac 版使用临时签名，未经 Apple 公证。Windows 版未签名。请核对发布页中的 SHA-256 校验值，也可以从源码构建。

## 三个平台的区别

| 平台 | 额度来源 | 切换方式 |
| --- | --- | --- |
| Gemini | [Google 用量页](https://gemini.google.com/usage) | 打开独立网页会话，保留系统浏览器的默认账号。 |
| Antigravity | 官方 `agy` 或独立网页会话 | 桌面账号重启已安装的客户端，网页账号只切换网页会话。 |
| Codex | 官方 Codex CLI 和 App Server | 重启检测到的 ChatGPT 或 Codex 桌面应用。也可在设置中选择 CLI 模式，在终端打开。 |

> [!WARNING]
> **桌面切号属于实验功能。** 重启会中断任务，请先保存工作。QuotaPilot 能核对 CLI 配置和应用进程，桌面客户端仍可能沿用先前的会话。「已选」代表工具内的选择，切换后请在客户端核对邮箱及工作区。

## 常用操作

- **快速切号**　↑ ↓ 选择，回车执行，Shift + 回车查看详情，Esc 关闭。
- **筛选刷新**　点击星标、低额度或待更新，再按 ⌘ / Ctrl + R，只刷新匹配账号。自动监测范围保持不变。
- **菜单栏与托盘**　可固定快捷面板、开启低额度提醒。Mac 版还可添加桌面小组件。
- **隐私模式**　屏幕共享前隐藏别名和邮箱。本机账号元数据仍以明文保存，部分 CLI 登录文件也可能是明文，请保护好数据目录。
- **语言**　主窗口和托盘面板支持简体中文和英文，默认跟随系统，可在设置中手动切换。

## 不登录也能体验

安装 Node.js 24，执行以下命令后打开[中文演示](http://127.0.0.1:1420/?lang=zh)。演示只操作虚构账号，刷新页面即可恢复初始数据。

```sh
git clone https://github.com/ClearJan/QuotaPilot.git
cd QuotaPilot
npm ci
npm run dev
```

桌面开发还需安装 Rust 稳定版及 [Tauri 构建环境](https://v2.tauri.app/start/prerequisites/)。具体步骤见[使用与构建指南](docs/guide.zh-CN.md)。

## 项目与许可

[更新记录](CHANGELOG.md) · [反馈问题](https://github.com/ClearJan/QuotaPilot/issues/new/choose) · [私下报告安全问题](https://github.com/ClearJan/QuotaPilot/security/advisories/new)

项目在 [GeminiQuota](https://github.com/ClearJan/GeminiQuota) 基础上开发，遵循 [MIT 许可证](LICENSE)。依赖详见[第三方声明](THIRD_PARTY_NOTICES.txt)。公开版的服务图标为 QuotaPilot 原创设计。产品名称归各自权利人所有，本项目与 Google、OpenAI 无官方关联。
