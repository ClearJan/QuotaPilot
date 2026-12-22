<img src="docs/images/banner.svg" alt="QuotaPilot · Gemini, Antigravity and Codex · macOS and Windows" width="100%">

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a></p>

# QuotaPilot 日本語ガイド

Gemini、Antigravity、Codex の残りの利用枠と次のリセット時刻を、ひとつの画面で確認できるデスクトップアプリです。自分のアカウントを切り替えたり、よく使うアカウントを上部に固定したりできます。表示される割合は**残量**です。

[ベータ版をダウンロード](https://github.com/ClearJan/QuotaPilot/releases) · [英語の利用ガイド](docs/guide.md) · [セキュリティ](SECURITY.md)

![架空のアカウントによるダッシュボードの表示例](docs/images/overview-en.png)

## 使い方

1. macOS 14 以降ではユニバーサル DMG を開き、アプリを「アプリケーション」にドラッグします。Windows x64 ではインストーラーを実行します。WebView2 が必要です。
2. **Add account** からサービスを選び、公式のログイン手順に従います。Gemini では独立したウェブセッションを使います。Antigravity と Codex のデスクトップ版には、対応するアプリと公式 CLI が必要です。
3. **⌘ K / Ctrl K** でアカウントを検索し、上下キーで選択します。Enter で右側に表示された操作を実行し、Shift + Enter で詳細を開きます。**Next reset** をクリックすると、現地時間でリセット予定を確認できます。

> [!WARNING]
> デスクトップ版の切り替えは実験的な機能です。アプリの再起動で実行中の作業が中断されるため、先に保存してください。切り替え後はアプリ内のメールアドレスとワークスペースを確認してください。

メイン画面とトレイは英語と簡体字中国語に対応しています。日本語はこの紹介ページのみです。アカウント情報は端末に保存され、一部の認証ファイルは平文の場合があります。公開の場に貼り付けないでください。macOS 版は未公証、Windows 版は未署名です。

[MIT ライセンス](LICENSE) · [開発への参加](CONTRIBUTING.md) · [非公開での脆弱性報告](https://github.com/ClearJan/QuotaPilot/security/advisories/new)
