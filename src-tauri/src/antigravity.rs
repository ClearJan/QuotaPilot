use crate::{gemini, model::*};
use serde::Deserialize;
use tauri::{AppHandle, Manager, WebviewWindow};
use tokio::time::{sleep, timeout, Duration};

#[derive(Deserialize)]
struct Snapshot {
    email: Option<String>,
    #[serde(default)]
    ambiguous: bool,
    pools: Vec<Pool>,
}

async fn snapshot(w: &WebviewWindow, settings: bool) -> Option<Snapshot> {
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    let script=format!("location.origin==='https://antigravity.google.com' && window.__quotaPilotAG ? window.__quotaPilotAG({settings}) : null");
    w.eval_with_callback(script, move |text| {
        let _ = tx.try_send(text);
    })
    .ok()?;
    let text = timeout(Duration::from_secs(2), rx.recv()).await.ok()??;
    if text.len() > 32768 {
        return None;
    }
    serde_json::from_str(&text).ok()
}

fn confirmed(a: &Account, s: &Snapshot) -> Res<bool> {
    if s.ambiguous {
        return Err("检测到多个可能的反重力账号，请在网页中核对登录身份".into());
    }
    let Some(email) = s.email.as_deref() else {
        return Ok(false);
    };
    if email.len() > 254
        || email.chars().any(char::is_whitespace)
        || !email.contains('@')
        || a.email
            .as_deref()
            .is_some_and(|old| !old.eq_ignore_ascii_case(email))
    {
        return Err("反重力账号不匹配，请登录原 Google 账号或另行添加".into());
    }
    Ok(true)
}

fn valid(pools: &[Pool]) -> bool {
    !pools.is_empty()
        && pools.len() <= 32
        && pools.iter().all(|p| {
            !p.name.is_empty()
                && p.name.len() <= 120
                && !p.name.chars().any(char::is_control)
                && (1..=2).contains(&p.limits.len())
                && p.limits.iter().all(|l| {
                    matches!(l.label.as_str(), "5h" | "周")
                        && (0.0..=100.).contains(&l.remaining)
                        && l.unit == "%"
                        && l.reset.is_none_or(|t| t > 0 && t <= now() + 86400 * 31)
                })
        })
}

pub async fn probe(app: &AppHandle, a: &Account, login: bool) -> Res<Reading> {
    let w = gemini::open(app, a, if login { "login" } else { "probe" })?;
    let mut visible = login;
    let mut identified_at = None;
    let mut err = String::from("未能确认反重力账号，请登录并打开设置 → 账号");
    for i in 0..180 {
        sleep(Duration::from_secs(1)).await;
        let Some(w) = app.get_webview_window(w.label()) else {
            return Err("已关闭反重力登录窗口".into());
        };
        visible |= w.is_visible().unwrap_or(false);
        if !visible && i >= 26 {
            break;
        }
        let Ok(url) = w.url() else { continue };
        if url.host_str() == Some("accounts.google.com") {
            if !visible && i > 2 {
                break;
            }
            continue;
        }
        if url.host_str() != Some("antigravity.google.com") {
            continue;
        }
        let Some(s) = snapshot(&w, true).await else {
            continue;
        };
        match confirmed(a, &s) {
            Ok(false) => continue,
            Err(e) => {
                err = e;
                break;
            }
            Ok(true) => {}
        }
        if identified_at.is_none() {
            identified_at = Some(i);
            // Keep the confirmed identity even when the plan has no visible usage.
            if a.email.is_none() && !valid(&s.pools) {
                let result = app.state::<Core>().edit(app, |db| {
                    let row = db
                        .accounts
                        .iter_mut()
                        .find(|r| r.id == a.id && r.profile == a.profile)
                        .ok_or("账号已变化")?;
                    row.email = s.email.clone();
                    Ok(())
                });
                if let Err(e) = result {
                    err = e;
                    break;
                }
            }
        }
        err = "未读到可信额度，请在反重力网页的设置中查看用量或模型".into();
        if valid(&s.pools) {
            let _ = w.destroy();
            return Ok(Reading {
                email: s.email,
                pools: s.pools,
                plan: None,
            });
        }
        if identified_at.is_some_and(|first| i >= first + 15) {
            break;
        }
    }
    if !visible {
        let _ = w.destroy();
    }
    Err(err)
}

pub async fn activate(app: &AppHandle, a: &Account) -> Res<&'static str> {
    let w = gemini::open(app, a, "chat")?;
    // Never navigate an existing workspace or click any controls there.
    for _ in 0..8 {
        sleep(Duration::from_millis(550)).await;
        let u = w.url().map_err(|_| "窗口已关闭")?;
        if u.host_str() == Some("accounts.google.com") {
            return Err("请在独立窗口登录后重试".into());
        }
        if let Some(s) = snapshot(&w, false).await {
            if confirmed(a, &s)? && a.email.is_some() {
                return Ok("已核对账号并打开 Antigravity 网页");
            }
        }
    }
    // Some layouts hide the avatar email. Check settings in another view of
    // this profile. Never take a session from a different browser or profile.
    if a.email.is_some()
        && w.url()
            .ok()
            .is_some_and(|u| u.host_str() == Some("antigravity.google.com"))
    {
        let check = gemini::open(app, a, "identity")?;
        let mut result = Ok(false);
        for _ in 0..12 {
            sleep(Duration::from_millis(700)).await;
            if let Some(s) = snapshot(&check, true).await {
                result = confirmed(a, &s);
                if !matches!(result, Ok(false)) {
                    break;
                }
            }
        }
        let _ = check.destroy();
        if result?
            && w.url()
                .ok()
                .is_some_and(|u| u.host_str() == Some("antigravity.google.com"))
        {
            return Ok("已核对独立网页会话，请在工作窗口确认当前账号");
        }
    }
    Err("已打开反重力网页，未能核实身份。请打开设置 → 账号，再试一次".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unverified_accounts_and_invalid_values_never_count() {
        let mut a = Account::new(Service::Antigravity, Source::Web, "one");
        a.email = Some("one@example.org".into());
        let mut s = Snapshot {
            email: None,
            pools: vec![],
            ambiguous: false,
        };
        assert!(!confirmed(&a, &s).unwrap());
        assert!(!valid(&s.pools));
        s.email = Some("two@example.org".into());
        assert!(confirmed(&a, &s).is_err());
        s.email = Some("ONE@example.org".into());
        assert!(confirmed(&a, &s).unwrap());
        s.pools.push(Pool {
            name: "Gemini".into(),
            limits: vec![Limit::percent("周", 0., None)],
        });
        assert!(valid(&s.pools));
        s.pools[0].limits[0].remaining = 105.;
        assert!(!valid(&s.pools));
        s.pools[0].limits[0] = Limit::percent("unknown", 50., None);
        assert!(!valid(&s.pools));
    }
}
