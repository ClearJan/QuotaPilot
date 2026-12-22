use crate::model::*;
use serde::Deserialize;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::time::{sleep, timeout, Duration};
use uuid::Uuid;

#[derive(Deserialize)]
struct Snapshot {
    email: Option<String>,
    limits: Vec<Limit>,
    usage: bool,
    plan: Option<String>,
}
const READER: &str = include_str!("gemini-reader.js");
fn allowed(u: &Url) -> bool {
    u.scheme() == "https"
        && u.port().is_none()
        && matches!(
            u.host_str(),
            Some(
                "gemini.google.com"
                    | "antigravity.google.com"
                    | "antigravity.google"
                    | "accounts.google.com"
                    | "consent.google.com"
                    | "myaccount.google.com"
                    | "www.google.com"
                    | "accounts.youtube.com"
            )
        )
}
pub(crate) fn open(app: &AppHandle, a: &Account, kind: &str) -> Res<WebviewWindow> {
    let label = format!("g-{kind}-{}", a.id);
    let hidden = matches!(kind, "probe" | "identity");
    if let Some(w) = app.get_webview_window(&label) {
        if !hidden {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        return Ok(w);
    }
    let antigravity = a.service == Service::Antigravity;
    let name = if antigravity { "Antigravity" } else { "Gemini" };
    let url = if antigravity {
        "https://antigravity.google.com/"
    } else if kind == "chat" {
        "https://gemini.google.com/app"
    } else {
        "https://gemini.google.com/usage"
    };
    WebviewWindowBuilder::new(app, &label, WebviewUrl::External(Url::parse(url).unwrap()))
        .title(if app.state::<Core>().snapshot().settings.privacy {
            name.into()
        } else {
            format!("{name} · {}", a.alias)
        })
        .inner_size(1060., 760.)
        .center()
        .profile_identifier(*a.profile.as_bytes())
        .visible(!hidden)
        .focused(!hidden)
        .on_navigation(allowed)
        .initialization_script(if antigravity {
            include_str!("antigravity-reader.js")
        } else {
            READER
        })
        .build()
        .map_err(|_| "无法创建独立窗口，请确认 WebView2 或 macOS 版本".into())
}
async fn snapshot(w: &WebviewWindow) -> Option<Snapshot> {
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    w.eval_with_callback("location.origin==='https://gemini.google.com' && window.__quotaPilotSummary ? window.__quotaPilotSummary() : null",move|raw|{let _=tx.try_send(raw);}).ok()?;
    let txt = timeout(Duration::from_secs(3), rx.recv()).await.ok()??;
    serde_json::from_str(&txt).ok()
}
fn validate(a: &Account, s: &Snapshot) -> Res<()> {
    if s.email.as_deref().is_some_and(|value| {
        value.len() > 254 || !value.contains('@') || value.chars().any(char::is_whitespace)
    }) {
        return Err("无效的 Google 身份".into());
    }
    if let (Some(old), Some(new)) = (&a.email, &s.email) {
        if !old.eq_ignore_ascii_case(new) {
            return Err("Google 身份与该账号不符，请重新登录原账号或新增账号".into());
        }
    }
    Ok(())
}
pub fn show_login(app: &AppHandle, a: &Account) -> Res<()> {
    if let Some(w) = app.get_webview_window(&format!("g-probe-{}", a.id)) {
        let _ = w.show();
        let _ = w.set_focus();
    } else {
        open(app, a, "login")?;
    }
    Ok(())
}
pub async fn probe(app: &AppHandle, a: &Account, login: bool) -> Res<Reading> {
    let w = open(app, a, if login { "login" } else { "probe" })?;
    let mut err = "未读到额度，请打开用量页核对或重新登录";
    let mut visible = login;
    for i in 0..300 {
        sleep(Duration::from_secs(1)).await;
        let Some(w) = app.get_webview_window(w.label()) else {
            return Err("已关闭登录窗口".into());
        };
        visible |= w.is_visible().unwrap_or(false);
        if !visible && i >= 26 {
            break;
        }
        let Ok(url) = w.url() else { continue };
        if url.host_str() == Some("accounts.google.com") || url.path().contains("/sorry/") {
            err = "请登录 Google 或完成验证";
            if !visible && i > 1 {
                break;
            }
            continue;
        }
        if url.host_str() != Some("gemini.google.com") {
            continue;
        }
        let Some(mut s) = snapshot(&w).await else {
            continue;
        };
        if !s.usage {
            continue;
        }
        if validate(a, &s).is_err() {
            err = "Google 身份不匹配，请重新登录原账号";
            break;
        }
        s.limits.retain(|l| {
            matches!(l.label.as_str(), "5h" | "周")
                && l.unit == "%"
                && (0.0..=100.).contains(&l.remaining)
        });
        if s.limits.is_empty() || s.limits.len() > 2 || (s.email.is_none() && i < 5) {
            continue;
        }
        let _ = w.destroy();
        return Ok(Reading {
            email: s.email,
            plan: s
                .plan
                .filter(|t| matches!(t.as_str(), "AI Ultra" | "AI Pro" | "AI Plus")),
            pools: vec![Pool {
                name: "Gemini".into(),
                limits: s.limits,
            }],
        });
    }
    if !visible {
        let _ = w.destroy();
    }
    Err(err.into())
}
pub async fn activate(app: &AppHandle, a: &Account) -> Res<()> {
    let w = open(app, a, "chat")?;
    for _ in 0..14 {
        sleep(Duration::from_millis(550)).await;
        let u = w.url().map_err(|_| "窗口已关闭")?;
        if u.host_str() == Some("accounts.google.com") {
            return Err("请在窗口中登录后重试".into());
        }
        if let Some(s) = snapshot(&w).await {
            validate(a, &s)?;
            if s.email.is_some() {
                return Ok(());
            }
        }
    }
    Err("已打开独立窗口，暂未确认 Google 身份，请在网页中核实".into())
}
pub fn close_views(app: &AppHandle, id: Uuid) {
    for kind in ["chat", "login", "probe", "identity"] {
        if let Some(w) = app.get_webview_window(&format!("g-{kind}-{id}")) {
            let _ = w.destroy();
        }
    }
}
pub async fn clear(app: &AppHandle, a: &Account) -> Res<()> {
    close_views(app, a.id);
    for _ in 0..4 {
        sleep(Duration::from_millis(500)).await;
        if app.remove_profile(*a.profile.as_bytes()).await.is_ok() {
            return Ok(());
        }
    }
    Err("独立会话仍被使用，请关闭窗口再重试".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_google_hosts() {
        for bad in [
            "https://evilgoogle.com",
            "http://gemini.google.com",
            "https://antigravity.google.com.evil.example",
            "https://antigravity.google.com:123",
            "https://example.com/?x=accounts.google.com",
        ] {
            assert!(!allowed(&Url::parse(bad).unwrap()))
        }
        assert!(allowed(
            &Url::parse("https://antigravity.google.com/").unwrap()
        ));
        assert!(allowed(
            &Url::parse("https://gemini.google.com/usage").unwrap()
        ));
    }
}
#[cfg(test)]
mod identity_tests {
    use super::*;
    #[test]
    fn account_mismatch_blocks_activation() {
        let mut a = Account::new(Service::Gemini, Source::Web, "demo");
        a.email = Some("me@example.com".to_owned());
        let mut s = Snapshot {
            email: Some("other@example.com".into()),
            limits: vec![],
            usage: false,
            plan: None,
        };
        assert!(validate(&a, &s).is_err());
        s.email = Some("ME@EXAMPLE.COM".into());
        assert!(validate(&a, &s).is_ok());
    }
}
