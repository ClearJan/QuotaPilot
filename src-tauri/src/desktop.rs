use crate::model::*;
use std::sync::atomic::{AtomicBool, Ordering};
pub static PINNED: AtomicBool = AtomicBool::new(false);
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_notification::NotificationExt;

pub fn main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    if !PINNED.load(Ordering::Relaxed) {
        if let Some(w) = app.get_webview_window("tray") {
            let _ = w.hide();
        }
    }
}

// A chat or login may already be open when privacy mode changes. Update
// QuotaPilot's window titles without touching the remote page or session.
pub fn sync_web_titles(app: &AppHandle) {
    let db = app.state::<Core>().snapshot();
    for a in db.accounts.iter().filter(|a| a.source == Source::Web) {
        let title = if db.settings.privacy {
            format!("{:?}", a.service)
        } else {
            format!("{:?} · {}", a.service, a.alias)
        };
        for kind in ["chat", "login", "probe", "identity"] {
            if let Some(w) = app.get_webview_window(&format!("g-{kind}-{}", a.id)) {
                let _ = w.set_title(&title);
            }
        }
    }
}

fn toggle(app: &AppHandle, x: f64, y: f64) {
    let Some(w) = app.get_webview_window("tray") else {
        main_window(app);
        return;
    };
    if w.is_visible().unwrap_or(false) {
        let _ = w.hide();
        return;
    }
    if let Ok(Some(mon)) = app.monitor_from_point(x, y) {
        let area = mon.work_area();
        let scale = mon.scale_factor();
        let left = area.position.x as f64;
        let top = area.position.y as f64;
        let bottom = top + area.size.height as f64;
        let right = left + area.size.width as f64;
        let h = 466. * scale;
        let width = 356. * scale;
        let xpos = (x - width / 2.).clamp(left, (right - width).max(left));
        let ypos = if y < (top + bottom) / 2. {
            top + 6. * scale
        } else {
            (bottom - h - 6. * scale).max(top)
        };
        let _ = w.set_position(PhysicalPosition::new(xpos as i32, ypos as i32));
    }
    let _ = w.show();
    let _ = w.set_focus();
}
pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "show", "打开 QuotaPilot", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "exit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let tray = WebviewWindowBuilder::new(app, "tray", WebviewUrl::App("index.html?tray=1".into()))
        .title("QuotaPilot")
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .inner_size(356., 466.)
        .skip_taskbar(true)
        .visible(false)
        .focused(false)
        .build()?;
    let popup = tray.clone();
    tray.on_window_event(move |event| match event {
        tauri::WindowEvent::Focused(false) if !PINNED.load(Ordering::Relaxed) => {
            let _ = popup.hide();
        }
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = popup.hide();
        }
        _ => (),
    });
    TrayIconBuilder::with_id("pilot")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("QuotaPilot")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => main_window(app),
            "exit" => app.exit(0),
            _ => (),
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                position,
                ..
            } = event
            {
                toggle(tray.app_handle(), position.x, position.y)
            }
        })
        .build(app)?;
    update_tray(app);
    Ok(())
}
pub fn update_tray(app: &AppHandle) {
    let Some(tray) = app.tray_by_id("pilot") else {
        return;
    };
    let db = app.state::<Core>().snapshot();
    #[cfg(target_os = "macos")]
    if let Err(_e) = crate::widget::write(&app.state::<Core>().folder, &db) {
        eprintln!("QuotaPilot 小组件快照更新失败");
    }
    let mut lines = vec![];
    for a in db.accounts.iter().filter(|a| a.active) {
        let name = match a.service {
            Service::Gemini => "G",
            Service::Antigravity => "A",
            Service::Codex => "C",
        };
        let limits = a
            .display()
            .map(|p| {
                p.limits
                    .iter()
                    .map(|l| format!("{} {:.0}{}", l.label, l.remaining, l.unit))
                    .collect::<Vec<_>>()
                    .join(" / ")
            })
            .unwrap_or_default();
        let stale = !a.fresh(db.settings.interval);
        let line = if a.error.is_some() {
            "需检查"
        } else if stale {
            "待同步"
        } else {
            limits.as_str()
        };
        lines.push(format!("{name} · {line}"));
    }
    let _ = tray.set_tooltip(Some(if lines.is_empty() || db.settings.privacy {
        "QuotaPilot".into()
    } else {
        lines.join("\n")
    }));
    #[cfg(target_os = "macos")]
    {
        let title = if db.settings.tray && !db.settings.privacy {
            db.accounts
                .iter()
                .filter(|a| a.active && a.fresh(db.settings.interval))
                .filter_map(|a| {
                    let name = match a.service {
                        Service::Gemini => "G",
                        Service::Antigravity => "A",
                        Service::Codex => "C",
                    };
                    let val = a
                        .display()?
                        .limits
                        .iter()
                        .filter(|l| l.unit == "%")
                        .map(|l| l.remaining)
                        .reduce(f64::min)?;
                    Some(format!("{name} {:.0}%", val))
                })
                .collect::<Vec<_>>()
                .join("  ")
        } else {
            String::new()
        };
        let _ = tray.set_title(Some(title));
    }
}
pub fn notify(app: &AppHandle, old: &Account, new: &Reading, settings: &Settings) {
    if !settings.alerts || !old.monitor || old.synced.is_none() || old.email != new.email {
        return;
    }
    let threshold = settings.threshold as f64;
    for pool in &new.pools {
        let Some(previous) = old.pools.iter().find(|x| x.name == pool.name) else {
            continue;
        };
        let pct = |p: &Pool| {
            p.limits
                .iter()
                .filter(|l| l.unit == "%")
                .map(|l| l.remaining)
                .reduce(f64::min)
        };
        let (Some(before), Some(after)) = (pct(previous), pct(pool)) else {
            continue;
        };
        let text = if before > threshold && after <= threshold {
            if settings.privacy {
                "额度偏低".into()
            } else {
                format!("额度仅剩 {after:.0}%")
            }
        } else if before == 0. && after > 0. {
            "额度已恢复".into()
        } else {
            continue;
        };
        let title = if settings.privacy {
            "QuotaPilot".into()
        } else {
            format!("{} · {}", old.alias, pool.name)
        };
        let _ = app.notification().builder().title(title).body(text).show();
        break;
    }
}
