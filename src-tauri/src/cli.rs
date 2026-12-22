use crate::model::*;
use serde_json::{json, Value as V};
use std::{
    env,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    time::timeout,
};
pub fn find(service: Service) -> Res<PathBuf> {
    let codex = service == Service::Codex;
    if !codex && service != Service::Antigravity {
        return Err("无对应客户端".into());
    }
    let name = if codex { "codex" } else { "agy" };
    let mut paths = vec![];
    let home = env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
    #[cfg(target_os = "macos")]
    {
        if codex {
            if let Some(contents) = crate::clients::find(Service::Codex)
                .and_then(Path::parent)
                .and_then(Path::parent)
            {
                paths.push(contents.join("Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"));
                paths.push(contents.join("Resources/codex"));
            }
        }
        for p in ["/opt/homebrew/bin", "/usr/local/bin"] {
            paths.push(Path::new(p).join(name));
        }
    }
    if let Some(home) = &home {
        for sub in [
            ".local/bin",
            ".cargo/bin",
            ".npm-global/bin",
            ".antigravity/bin",
        ] {
            paths.push(
                home.join(sub)
                    .join(format!("{name}{}", env::consts::EXE_SUFFIX)),
            )
        }
    }
    if let Ok(p) = which::which(format!("{name}{}", env::consts::EXE_SUFFIX)) {
        paths.insert(0, p)
    }
    #[cfg(target_os = "macos")]
    if !codex {
        paths.push("/Applications/Gemini.app/Contents/Helpers/agy".into());
    }
    #[cfg(windows)]
    {
        if let Some(local) = env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            for sub in [
                "Programs/Antigravity CLI",
                "Programs/Antigravity/resources/bin",
                "Programs/Gemini/resources/bin",
                "Programs/Gemini/resources/helpers",
                "Microsoft/WindowsApps",
                "Programs/Codex/resources",
                "Programs/OpenAI/Codex",
                "Programs/agy",
                "Programs/Antigravity CLI/bin",
            ] {
                paths.push(local.join(sub).join(format!("{name}.exe")));
            }
        }
        if codex {
            if let Some(exe) = crate::clients::find(Service::Codex)
                .and_then(Path::parent)
                .and_then(crate::clients::codex_cli)
            {
                paths.push(exe)
            }
            let mut dirs = vec![];
            if let Some(dir) = env::var_os("APPDATA") {
                dirs.push(PathBuf::from(dir).join("npm"));
            }
            if let Ok(shim) = which::which("codex.cmd") {
                if let Some(dir) = shim.parent() {
                    dirs.push(dir.to_path_buf())
                }
            }
            for dir in dirs {
                for pkg in [
                    "@openai/codex/node_modules/@openai/codex-win32-x64",
                    "@openai/codex-win32-x64",
                    "@openai/codex",
                ] {
                    paths.push(
                        dir.join("node_modules")
                            .join(pkg)
                            .join("vendor/x86_64-pc-windows-msvc/codex/codex.exe"),
                    );
                }
            }
        }
    }
    paths
        .into_iter()
        .find(|p| p.is_absolute() && p.is_file())
        .ok_or_else(|| format!("未找到 {name}，请安装官方 CLI 后重新打开 QuotaPilot"))
}
fn shell(service: Service, scope: Option<&Path>) -> Res<Command> {
    let mut cmd = Command::new(find(service)?);
    if let Some(home) = scope {
        if service == Service::Antigravity {
            crate::clients::require_agy_mode(cmd.as_std().get_program().as_ref())?;
        }
        crate::clients::profile_directory(home)?;
        crate::clients::profile_env(cmd.as_std_mut(), service, home)?;
    }
    if let Some(home) = env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) {
        cmd.current_dir(home);
    }
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    cmd.kill_on_drop(true);
    Ok(cmd)
}
pub async fn logout(home: &Path) -> Res<()> {
    let output = timeout(
        Duration::from_secs(15),
        shell(Service::Codex, Some(home))?
            .arg("logout")
            .stdin(Stdio::null())
            .output(),
    )
    .await
    .map_err(|_| "注销超时，请重试")?
    .map_err(|_| "无法注销此独立 CLI 登录")?;
    if !output.status.success() {
        return Err("未能注销独立登录，已保留该记录".into());
    }
    Ok(())
}
// Use only the CLI's public login/status output. Never read authentication files.
fn status_email(output: &str) -> Res<String> {
    let mut names = output
        .split_whitespace()
        .map(|s| s.trim_matches(|c: char| !c.is_alphanumeric() && !matches!(c, '+' | '_' | '-')))
        .filter(|s| {
            let Some((user, domain)) = s.split_once('@') else {
                return false;
            };
            !user.is_empty()
                && s.len() <= 254
                && domain.contains('.')
                && domain
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.'))
                && user
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.' | '_'))
        });
    let email = names
        .next()
        .ok_or("未能从 agy 登录状态确认邮箱，请检查官方 CLI 版本")?;
    if names.any(|s| !s.eq_ignore_ascii_case(email)) {
        return Err("agy 返回了多个账号，已停止核对".into());
    }
    Ok(email.to_owned())
}
pub async fn agy_identity(home: Option<&Path>) -> Res<String> {
    let mut cmd = shell(Service::Antigravity, home)?;
    let res = timeout(
        Duration::from_secs(12),
        cmd.args(["login", "--status"])
            .env("NO_COLOR", "1")
            .stdin(Stdio::null())
            .output(),
    )
    .await
    .map_err(|_| "反重力账号核对超时")?
    .map_err(|_| "无法启动 agy")?;
    if !res.status.success() {
        return Err("请先登录反重力，或升级支持 login --status 的 agy".into());
    }
    status_email(&String::from_utf8_lossy(&res.stdout))
}
pub async fn identity(s: Service, home: Option<&Path>) -> Res<String> {
    match s {
        Service::Antigravity => agy_identity(home).await,
        Service::Codex => codex_identity(home)
            .await?
            .ok_or("请先登录 Codex 订阅账号".into()),
        _ => Err("不支持的桌面账号".into()),
    }
}

pub fn start_login(s: Service, home: Option<&Path>) -> Res<tokio::process::Child> {
    shell(s, home)?
        .arg("login")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "无法启动官方登录，请检查对应的 CLI".into())
}
pub async fn agy(home: Option<&Path>) -> Res<Reading> {
    let before = agy_identity(home).await;
    if home.is_some() {
        before.as_ref().map_err(Clone::clone)?;
    }
    let out = timeout(
        Duration::from_secs(30),
        shell(Service::Antigravity, home)?
            .args(["usage", "--json"])
            .stdin(Stdio::null())
            .output(),
    )
    .await
    .map_err(|_| "反重力查询超时")?
    .map_err(|_| "无法启动 agy")?;
    if !out.status.success() {
        let msg = format!(
            "{} {}",
            String::from_utf8_lossy(&out.stderr),
            String::from_utf8_lossy(&out.stdout)
        )
        .to_lowercase();
        if msg.contains("429") {
            return Err("请求限频 (429)，15 分钟后重试".into());
        }
        if [
            "not logged in",
            "please log in",
            "not signed in",
            "run 'agy login'",
            "sign in required",
            "unauthenticated",
            "invalid_grant",
        ]
        .iter()
        .any(|s| msg.contains(s))
        {
            return Err("请先在 Antigravity 或 agy 中登录".into());
        }
        return Err("agy 查询失败，请检查网络，确认版本 ≥ 1.5.22 且使用 Google 登录".into());
    }
    let mut reading = crate::parse::agy(
        &serde_json::from_slice(&out.stdout).map_err(|_| "agy 返回格式异常，请升级 CLI")?,
    )?;
    if let Ok(email) = before {
        let after = agy_identity(home).await?;
        if !email.eq_ignore_ascii_case(&after)
            || reading
                .email
                .as_deref()
                .is_some_and(|v| !v.eq_ignore_ascii_case(&email))
        {
            return Err("反重力账号在读取期间发生变化，请刷新".into());
        }
        reading.email = Some(email);
    }
    Ok(reading)
}
pub async fn codex(home: Option<&Path>) -> Res<Reading> {
    timeout(Duration::from_secs(45), rpc(home, false))
        .await
        .map_err(|_| "Codex 查询超时".to_string())?
}
pub async fn codex_identity(home: Option<&Path>) -> Res<Option<String>> {
    timeout(Duration::from_secs(32), rpc(home, true))
        .await
        .map_err(|_| "核对 Codex 登录身份超时".to_owned())?
        .map(|v| v.email)
}
async fn rpc(home: Option<&Path>, identity_only: bool) -> Res<Reading> {
    let mut child = shell(Service::Codex, home)?
        .arg("app-server")
        .args(["--listen", "stdio://"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "无法启动 Codex App Server")?;
    let mut input = child.stdin.take().ok_or("Codex 标准输入不可用")?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("Codex 标准输出不可用")?).lines();
    let mut acct = V::Null;
    for (id, method, params) in [
        (
            1,
            "initialize",
            json!({"clientInfo":{"name":"quotapilot","title":"QuotaPilot","version":env!("CARGO_PKG_VERSION")}}),
        ),
        (2, "account/read", json!({"refreshToken":false})),
        (3, "account/rateLimits/read", V::Null),
        (4, "account/read", json!({"refreshToken":false})),
    ] {
        if id == 2 {
            input
                .write_all(b"{\"method\":\"initialized\"}\n")
                .await
                .map_err(|_| "无法初始化 Codex")?;
        }
        let mut msg = json!({"method":method,"id":id});
        if !params.is_null() {
            msg["params"] = params;
        }
        input
            .write_all(format!("{msg}\n").as_bytes())
            .await
            .map_err(|_| "Codex 连接已关闭")?;
        let payload = loop {
            let line = lines
                .next_line()
                .await
                .map_err(|_| "Codex 通信失败")?
                .ok_or("Codex 已退出，请检查 CLI 版本")?;
            let Ok(v) = serde_json::from_str::<V>(&line) else {
                continue;
            };
            if v["id"] != id || v.get("method").is_some() {
                continue;
            }
            if !v["error"].is_null() {
                let err = v["error"].to_string().to_lowercase();
                if err.contains("429") {
                    return Err("请求限频 (429)，15 分钟后重试".into());
                }
                if err.contains("401") || err.contains("login") || err.contains("auth") {
                    return Err("请重新登录 Codex".into());
                }
                return Err("Codex 查询失败，请检查网络和 CLI 版本".into());
            }
            break v["result"].clone();
        };
        match id {
            2 => {
                if payload["account"].is_null() {
                    return Err("请先登录 Codex".into());
                }
                if payload["account"]["type"] == "apiKey" {
                    return Err("API Key 单独计费，无订阅额度".into());
                }
                if identity_only {
                    let email = crate::parse::text(&payload["account"], &["email"]);
                    drop(input);
                    let _ = child.start_kill();
                    let _ = child.wait().await;
                    return Ok(Reading {
                        email,
                        ..Reading::default()
                    });
                }
                acct = payload;
            }
            3 => {
                acct["quota"] = payload;
            }
            4 => {
                if payload["account"] != acct["account"] || payload["userId"] != acct["userId"] {
                    return Err("Codex 账号已变化，请刷新".into());
                }
                drop(input);
                let _ = child.start_kill();
                let _ = child.wait().await;
                return crate::parse::codex(&acct["account"], &acct["quota"]);
            }
            _ => (),
        }
    }
    Err("未收到额度".into())
}
#[cfg(target_os = "macos")]
fn quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}
pub fn terminal(a: &Account, scope: Option<&Path>, login: bool, dir: &Path) -> Res<()> {
    let exe = find(a.service)?;
    let args = match (a.service, login) {
        (Service::Codex, true) => vec!["login"],
        (Service::Codex, false) => vec!["--no-daemon"],
        (Service::Antigravity, true) => vec!["login"],
        (Service::Antigravity, false) => vec![],
        _ => return Err("不支持的终端".into()),
    };
    #[cfg(target_os = "macos")]
    {
        use std::fs;
        use std::os::unix::fs::PermissionsExt;
        let line = if let Some(home) = scope {
            crate::clients::profile_directory(home)?;
            format!("unset OPENAI_API_KEY CODEX_API_KEY CODEX_ACCESS_TOKEN CODEX_AGENT_IDENTITY CODEX_REMOTE_TOKEN CODEX_ELECTRON_USER_DATA_PATH\nexport CODEX_HOME={}\n",quote(&home.to_string_lossy()))
        } else {
            String::new()
        };
        // Each handoff has its own private file. Terminal unlinks the script
        // once opened; an unsuccessful handoff is cleaned up by TempPath.
        let mut tmp = tempfile::Builder::new()
            .prefix("session-")
            .suffix(".command")
            .tempfile_in(dir)
            .map_err(|_| "创建终端启动文件失败")?;
        use std::io::Write;
        writeln!(
            tmp,
            "#!/bin/zsh\n/bin/rm -f -- \"$0\"\ncd \"$HOME\" || exit 1\n{}exec {} {}",
            line,
            quote(&exe.to_string_lossy()),
            args.join(" ")
        )
        .map_err(|_| "写入启动文件失败")?;
        tmp.as_file()
            .set_permissions(fs::Permissions::from_mode(0o700))
            .map_err(|_| "设置启动权限失败")?;
        let file = tmp.into_temp_path();
        let st = std::process::Command::new("/usr/bin/open")
            .args(["-a", "Terminal"])
            .arg(&file)
            .status()
            .map_err(|_| "无法打开终端")?;
        if !st.success() {
            return Err("终端启动失败".into());
        }
        let _ = file.keep();
    }
    #[cfg(windows)]
    {
        let _ = dir;
        let mut cmd = shell(a.service, scope)?;
        let _ = exe;
        cmd.creation_flags(0x10)
            .args(args)
            .kill_on_drop(false)
            .spawn()
            .map_err(|_| "无法打开终端")?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[tokio::test]
    #[ignore = "Checks a clean temporary profile with the official agy CLI"]
    async fn agy_empty_profile() {
        let temp = tempfile::tempdir().unwrap();
        let r = super::agy_identity(Some(temp.path())).await;
        assert!(matches!(r,Err(msg) if msg.starts_with("请先登录反重力")));
    }
    #[test]
    fn agy_status_must_be_unambiguous() {
        assert_eq!(
            super::status_email("Logged in as (test+dev@example.com)").unwrap(),
            "test+dev@example.com"
        );
        assert!(super::status_email("user@one.org user@two.org").is_err());
        assert!(super::status_email("Not signed in").is_err());
    }
    #[tokio::test]
    #[ignore = "Read-only integration with the local Antigravity CLI. No account values are logged."]
    async fn read_live_agy() {
        let r = super::agy(None).await.expect("Antigravity CLI probe");
        assert!(r.email.is_some());
        assert!(!r.pools.is_empty());
        let limits = r.pools.iter().flat_map(|p| &p.limits).collect::<Vec<_>>();
        assert!(!limits.is_empty());
        assert!(limits
            .iter()
            .all(|l| l.remaining >= 0. && (l.unit != "%" || l.remaining <= 100.)));
        eprintln!(
            "Antigravity CLI parsed {} groups, {} limits, {} reset times",
            r.pools.len(),
            limits.len(),
            limits.iter().filter(|l| l.reset.is_some()).count()
        );
    }
    #[tokio::test]
    #[ignore = "Read-only integration with local Codex CLI. No account values are logged."]
    async fn read_live_codex() {
        let r = super::codex(None).await.expect("CLI probe");
        assert!(!r.pools.is_empty());
        assert!(super::codex_identity(None).await.expect("Identity probe") == r.email);
    }
    #[tokio::test]
    #[ignore = "Starts the official Codex CLI in an empty temporary profile."]
    async fn isolated_cli_starts_signed_out() {
        let scope = tempfile::tempdir().unwrap();
        let status = super::codex_identity(Some(scope.path())).await;
        assert!(
            matches!(status,Err(ref msg) if msg=="请先登录 Codex"),
            "新配置未能证明登录隔离"
        );
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn paths_are_shell_quoted() {
        assert_eq!(super::quote("a'b $x"), "'a'\\''b $x'");
    }
}
