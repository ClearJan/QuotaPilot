#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod antigravity;
mod check;
mod cli;
mod clients;
mod desktop;
mod desktop_process;
mod gemini;
mod model;
mod parse;
#[cfg(target_os = "macos")]
mod widget;
use model::*;
use serde_json::{json, Value};
use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Manager, WebviewWindow};
use tokio::time::sleep;
use uuid::Uuid;

fn local(w: &WebviewWindow) -> Res<()> {
    if !matches!(w.label(), "main" | "tray") {
        return Err("无访问权限".into());
    }
    let u = w.url().map_err(|_| "页面不可用")?;
    if (u.scheme() == "tauri" && u.host_str() == Some("localhost"))
        || (matches!(u.scheme(), "http" | "https") && u.host_str() == Some("tauri.localhost"))
        || (cfg!(debug_assertions) && u.host_str() == Some("127.0.0.1") && u.port() == Some(1420))
    {
        Ok(())
    } else {
        Err("仅限本地界面".into())
    }
}
#[tauri::command]
async fn state(app: AppHandle, window: WebviewWindow) -> Res<Value> {
    local(&window)?;
    let core = app.state::<Core>();
    let db = core.snapshot();
    let busy = core.busy.lock().unwrap().clone();
    Ok(
        json!({"selfCheck":app.try_state::<tempfile::TempDir>().is_some(),"accounts":db.accounts,"settings":db.settings,"busy":busy,
        "desktop":{"codex":clients::find(Service::Codex).is_some(),"antigravity":clients::find(Service::Antigravity).is_some()},
        "installed":{"codex":cli::find(Service::Codex).is_ok(),"antigravity":cli::find(Service::Antigravity).is_ok(),"gemini":true}}),
    )
}
async fn refresh_one(app: &AppHandle, id: Uuid, login: bool) -> Res<()> {
    let _busy = Busy::lock(app, id)?;
    let core = app.state::<Core>();
    let a = core.get(id)?;
    if !login && a.retry_after > now() && a.error.as_deref().is_some_and(|e| e.contains("429")) {
        return Err("限频冷却中，请稍后重试".into());
    }
    let reading = match (a.service, a.source) {
        (Service::Gemini, Source::Web) => gemini::probe(app, &a, login).await,
        (Service::Antigravity, Source::Web) => antigravity::probe(app, &a, login).await,
        (Service::Antigravity, _) => cli::agy(core.home(&a).as_deref()).await.and_then(|r| {
            if a.source == Source::Managed || r.email.is_some() {
                a.check_identity(r.email.as_deref(), false)?;
            }
            Ok(r)
        }),
        (Service::Codex, _) => cli::codex(core.home(&a).as_deref())
            .await
            .and_then(|reading| {
                a.check_identity(reading.email.as_deref(), false)?;
                Ok(reading)
            }),
        _ => Err("来源不支持".into()),
    };
    core.edit(app, |db| {
        let row = db
            .accounts
            .iter_mut()
            .find(|v| v.id == id && v.profile == a.profile)
            .ok_or("账号已变化，忽略旧结果")?;
        row.apply(&reading);
        Ok(())
    })?;
    match reading {
        Ok(r) => {
            desktop::notify(app, &a, &r, &core.snapshot().settings);
            Ok(())
        }
        Err(e) => Err(e),
    }
}
async fn monitor_service(app: &AppHandle, service: Service) {
    loop {
        let core = app.state::<Core>();
        let ids: Vec<_> = core
            .snapshot()
            .accounts
            .iter()
            .filter(|a| a.service == service)
            .map(|a| a.id)
            .collect();
        for id in ids {
            let Ok(a) = core.get(id) else { continue };
            if !a.monitor || a.retry_after > now() {
                continue;
            }
            let interval = core.db.lock().unwrap().settings.interval;
            let since = now() - a.synced.unwrap_or_default();
            let reset = a
                .pools
                .iter()
                .flat_map(|p| &p.limits)
                .filter_map(|v| v.reset)
                .any(|t| t <= now() && t > a.synced.unwrap_or_default());
            if a.error.is_some() || since >= interval as i64 * 60 || reset {
                let _ = refresh_one(app, id, false).await;
                sleep(Duration::from_secs(3)).await;
            }
        }
        sleep(Duration::from_secs(30)).await;
    }
}
async fn background(app: AppHandle) {
    sleep(Duration::from_secs(3)).await;
    tokio::join!(
        monitor_service(&app, Service::Gemini),
        monitor_service(&app, Service::Antigravity),
        monitor_service(&app, Service::Codex),
        async {
            loop {
                desktop::update_tray(&app);
                sleep(Duration::from_secs(30)).await;
            }
        }
    );
}
fn begin_login(app: &AppHandle, a: &Account) -> Res<()> {
    let busy = Busy::lock(app, a.id)?;
    let core = app.state::<Core>();
    let home = core.home(a);
    if a.service == Service::Antigravity && home.is_some() {
        clients::preflight_agy()?;
    }
    let mut child = cli::start_login(a.service, home.as_deref())?;
    let app = app.clone();
    let id = a.id;
    tauri::async_runtime::spawn(async move {
        let ok = matches!(tokio::time::timeout(Duration::from_secs(300),child.wait()).await,Ok(Ok(status)) if status.success());
        if !ok {
            let _ = app.state::<Core>().edit(&app, |db| {
                let row = db
                    .accounts
                    .iter_mut()
                    .find(|r| r.id == id)
                    .ok_or("账号已移除")?;
                row.apply(&Err("登录未完成或已超时，请重新登录".into()));
                Ok(())
            });
        }
        drop(child);
        drop(busy);
        if ok {
            let _ = refresh_one(&app, id, false).await;
        }
    });
    Ok(())
}
#[tauri::command]
async fn add_account(
    app: AppHandle,
    window: WebviewWindow,
    service: Service,
    alias: String,
    managed: bool,
    reuse: Option<Uuid>,
    desktop_profile: Option<bool>,
) -> Res<Uuid> {
    local(&window)?;
    let core = app.state::<Core>();
    let source = match service {
        Service::Gemini => Source::Web,
        Service::Antigravity if managed && desktop_profile.unwrap_or(false) => Source::Managed,
        Service::Antigravity if managed => Source::Web,
        Service::Codex if managed => Source::Managed,
        _ => Source::System,
    };
    if source != Source::Web {
        cli::find(service)?;
    }
    let name = if alias.trim().is_empty() {
        format!(
            "{service:?} {}",
            core.snapshot()
                .accounts
                .iter()
                .filter(|v| v.service == service)
                .count()
                + 1
        )
    } else {
        alias.trim().chars().take(32).collect()
    };
    let mut a = Account::new(service, source, &name);
    let lock = core.switch.lock().await;
    let id = a.id;
    core.edit(&app, |db| {
        if source == Source::System
            && db
                .accounts
                .iter()
                .any(|v| v.service == service && v.source == source)
        {
            return Err("已连接本机账号".into());
        }
        if let Some(other) = reuse {
            db.link_google(&mut a, other)?;
        }
        db.push(a.clone());
        Ok(())
    })?;
    drop(lock);
    if source == Source::Managed {
        if let Err(e) = begin_login(&app, &a) {
            core.edit(&app, |db| {
                db.remove(id);
                Ok(())
            })?;
            return Err(e);
        }
    } else {
        tauri::async_runtime::spawn(async move {
            let _ = refresh_one(&app, id, source == Source::Web).await;
        });
    }
    Ok(id)
}
#[tauri::command]
async fn action(
    app: AppHandle,
    window: WebviewWindow,
    id: Uuid,
    op: String,
    confirmed: Option<bool>,
) -> Res<String> {
    local(&window)?;
    let core = app.state::<Core>();
    let a = core.get(id)?;
    match op.as_str() {
        "refresh" => {
            refresh_one(&app, id, false).await?;
            Ok("额度已更新".into())
        }
        "login" => {
            if a.source == Source::Web {
                if core.busy.lock().unwrap().contains(&id) {
                    gemini::show_login(&app, &a)?
                } else {
                    tauri::async_runtime::spawn(async move {
                        let _ = refresh_one(&app, id, true).await;
                    });
                }
                Ok("完成登录后自动读取用量".into())
            } else {
                begin_login(&app, &a)?;
                Ok("请在官方授权页完成登录，随后将自动刷新额度".into())
            }
        }
        "restart" => {
            if app.try_state::<tempfile::TempDir>().is_some() {
                return Err("自检模式不能操作外部客户端".into());
            }
            let busy = Busy::lock(&app, id)?;
            let lock = core
                .switch
                .try_lock()
                .map_err(|_| "其他账号正在切换或核对，请稍后重试")?;
            let a = core.get(id)?;
            clients::restart(&core, &a, confirmed.unwrap_or(false)).await?;
            core.edit(&app, |db| db.select(id))?;
            drop(lock);
            drop(busy);
            tauri::async_runtime::spawn(async move {
                let _ = refresh_one(&app, id, false).await;
            });
            Ok("客户端已启动，已核对登录配置。请在桌面端确认邮箱".into())
        }
        "switch" => {
            let _busy = Busy::lock(&app, id)?;
            let a = core.get(id)?;
            let mut sync_after = false;
            let msg = match (a.service, a.source) {
                (Service::Gemini, _) => {
                    gemini::activate(&app, &a).await?;
                    "已打开该账号的 Gemini 窗口"
                }
                (Service::Codex, Source::System | Source::Managed)
                    if !core.snapshot().settings.codex_desktop =>
                {
                    let home = core.home(&a);
                    let email = cli::codex_identity(home.as_deref()).await?;
                    a.check_identity(email.as_deref(), true)?;
                    sync_after = true;
                    cli::terminal(&a, home.as_deref(), false, &core.folder)?;
                    "已请求启动 Codex CLI"
                }
                (Service::Antigravity, Source::Web) => antigravity::activate(&app, &a).await?,
                _ => return Err("桌面账号请使用重启切号，已取消其他启动方式".into()),
            };
            core.edit(&app, |db| db.select(id))?;
            drop(_busy);
            if sync_after {
                tauri::async_runtime::spawn(async move {
                    let _ = refresh_one(&app, id, false).await;
                });
            }
            Ok(msg.into())
        }
        "remove" => {
            let _busy = Busy::lock(&app, id)?;
            let _lock = core.switch.lock().await;
            if a.source == Source::Web {
                if core.snapshot().shares_web(&a) {
                    gemini::close_views(&app, id);
                } else {
                    gemini::clear(&app, &a).await?;
                }
            }
            if let Some(home) = core.home(&a) {
                if clients::running(id) {
                    return Err("请先退出使用此配置的桌面应用，再移除账号".into());
                }
                if a.service == Service::Codex && home.is_dir() {
                    cli::logout(&home).await?;
                }
            }
            core.edit(&app, |db| {
                db.remove(id);
                Ok(())
            })?;
            Ok("账号已从 QuotaPilot 移除".into())
        }
        _ => Err("无效操作".into()),
    }
}
#[tauri::command]
async fn edit_account(
    app: AppHandle,
    window: WebviewWindow,
    id: Uuid,
    alias: String,
    monitor: bool,
) -> Res<()> {
    local(&window)?;
    if alias.trim().is_empty() {
        return Err("别名不能为空".into());
    }
    app.state::<Core>().edit(&app, |db| {
        let a = db
            .accounts
            .iter_mut()
            .find(|v| v.id == id)
            .ok_or("账号已移除")?;
        a.alias = alias.trim().chars().take(32).collect();
        a.monitor = monitor;
        Ok(())
    })
}
#[tauri::command]
async fn set_favorite(app: AppHandle, window: WebviewWindow, id: Uuid, favorite: bool) -> Res<()> {
    local(&window)?;
    app.state::<Core>().edit(&app, |db| {
        let row = db
            .accounts
            .iter_mut()
            .find(|r| r.id == id)
            .ok_or("账号已移除")?;
        row.favorite = favorite;
        Ok(())
    })
}
#[tauri::command]
async fn select_group(app: AppHandle, window: WebviewWindow, id: Uuid, name: String) -> Res<()> {
    local(&window)?;
    app.state::<Core>().edit(&app, |db| {
        let row = db
            .accounts
            .iter_mut()
            .find(|a| a.id == id)
            .ok_or("账号已移除")?;
        if !row.pools.iter().any(|p| p.name == name) {
            return Err("额度组已变更，请重试".into());
        }
        row.display_pool = Some(name);
        Ok(())
    })
}
#[tauri::command]
async fn settings(app: AppHandle, window: WebviewWindow, mut value: Settings) -> Res<()> {
    local(&window)?;
    value.interval = value.interval.clamp(3, 60);
    value.threshold = value.threshold.clamp(1, 50);
    app.state::<Core>().edit(&app, |db| {
        db.settings = value;
        Ok(())
    })
}
#[tauri::command]
async fn window_action(app: AppHandle, window: WebviewWindow, op: String) -> Res<()> {
    local(&window)?;
    match op.as_str() {
        "show" => desktop::main_window(&app),
        "pin" | "unpin" if window.label() == "tray" => {
            desktop::PINNED.store(op == "pin", std::sync::atomic::Ordering::Relaxed)
        }
        "quit" => app.exit(0),
        _ => return Err("未知窗口操作".into()),
    }
    Ok(())
}

fn main() {
    let self_check = std::env::args_os().any(|a| a == "--self-check");
    let mut builder = tauri::Builder::default();
    // A regular instance would acknowledge the check and exit before running it.
    // Only the temporary, account-free check can run alongside the user's app.
    if !self_check || std::env::args_os().any(|a| a == "--check-import") {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            desktop::main_window(app)
        }));
    }
    let app = builder
        .plugin(tauri_plugin_notification::init())
        .setup(move |app| {
            let (folder, db) = if self_check {
                let temp = tempfile::tempdir()?;
                let location = temp.path().to_path_buf();
                app.manage(temp);
                (location, Db::default())
            } else {
                let folder = app.path().app_data_dir()?.join("QuotaPilot");
                clients::directory(&folder)?;
                let legacy = app.path().data_dir()?.join("GeminiQuota/accounts.json");
                let db = Db::load(&folder.join("pilot-v2.json"), &legacy)?;
                (folder, db)
            };
            app.manage(Core {
                folder,
                db: Mutex::new(db),
                busy: Mutex::default(),
                switch: tokio::sync::Mutex::new(()),
            });
            desktop::setup(app.handle())?;
            if self_check {
                let _ = app.get_webview_window("main").unwrap().hide();
                tauri::async_runtime::spawn(check::start(app.handle().clone()));
            } else {
                tauri::async_runtime::spawn(background(app.handle().clone()));
            }
            Ok(())
        })
        .on_window_event(|w, event| {
            if w.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = w.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            state,
            settings,
            action,
            add_account,
            edit_account,
            select_group,
            set_favorite,
            window_action
        ])
        .build(tauri::generate_context!())
        .expect("QuotaPilot 初始化失败");
    app.run(|_app, _event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = _event {
            desktop::main_window(_app)
        }
    })
}
