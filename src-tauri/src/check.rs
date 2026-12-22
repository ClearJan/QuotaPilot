use crate::model::*;
use tauri::{AppHandle, Manager};
use tokio::time::{sleep, timeout, Duration};

/// Exercise the bundled WebView, Tauri IPC and both renderers with isolated test storage.
async fn rendered(app: &AppHandle, label: &str, script: &str) -> bool {
    let Some(w) = app.get_webview_window(label) else {
        return false;
    };
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    if w.eval_with_callback(script, move |r| {
        let _ = tx.try_send(r);
    })
    .is_err()
    {
        return false;
    }
    matches!(timeout(Duration::from_secs(2),rx.recv()).await,Ok(Some(body)) if body=="true")
}
async fn wait_for(app: &AppHandle, label: &str, script: &str) -> Res<()> {
    for _ in 0..40 {
        sleep(Duration::from_millis(250)).await;
        if rendered(app, label, script).await {
            return Ok(());
        }
    }
    Err(format!("Bundled webview failed check: {label}"))
}
async fn click_main(app: &AppHandle, selector: &str) -> Res<()> {
    let script = format!("(()=>{{const b=document.querySelector('{selector}');if(!b||b.disabled)return false;b.click();return true}})()");
    if !rendered(app, "main", &script).await {
        return Err(format!("无法操作自检控件 {selector}"));
    }
    Ok(())
}

async fn run(app: &AppHandle) -> Res<()> {
    wait_for(
        app,
        "main",
        "document.querySelectorAll('.card').length===3 && !document.querySelector('.demo') && ['gemini','antigravity','codex'].every(n=>[...document.querySelectorAll('.mark img')].some(img=>img.src.endsWith('/'+n+'.svg') && img.naturalWidth>0))",
    )
    .await?;
    wait_for(app, "tray", "!!document.querySelector('.tray .trayRows')").await?;
    let mut a = Account::new(Service::Gemini, Source::Web, "self-check");
    a.apply(&Ok(Reading {
        email: None,
        plan: None,
        pools: vec![Pool {
            name: "Gemini".into(),
            limits: vec![Limit::percent("5h", 73., Some(now() + 3600))],
        }],
    }));
    app.state::<Core>().edit(app, |db| {
        db.push(a);
        Ok(())
    })?;
    for label in ["main", "tray"] {
        wait_for(app,label,"document.body.textContent.includes('73%') && document.body.textContent.includes('self-check')").await?;
    }
    click_main(app, ".nextReset").await?;
    wait_for(
        app,
        "main",
        "document.querySelector('.scheduleRow')?.textContent.includes('73%') === true",
    )
    .await?;
    click_main(app, ".scheduleRow").await?;
    wait_for(app, "main", "!!document.querySelector('dialog .favorite')").await?;
    click_main(app, "dialog .favorite").await?;
    wait_for(app, "main", "!!document.querySelector('.scope-favorite')").await?;
    wait_for(app, "tray", "!!document.querySelector('.trayRow .gold')").await?;
    click_main(app, "dialog header .icon").await?;
    wait_for(app, "main", "!document.querySelector('dialog[open]')").await?;
    if !rendered(app, "main", "(()=>{window.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true}));return true})()").await {
        return Err("快速切号快捷键自检失败".into());
    }
    wait_for(
        app,
        "main",
        "!!document.querySelector('dialog .quickRow .gold')",
    )
    .await?;
    click_main(app, "dialog header .icon").await?;
    wait_for(app, "main", "!document.querySelector('dialog[open]')").await?;
    // Validate the save-confirmation path on both renderers with an invented
    // account only. In self-check mode the native restart endpoint is disabled.
    for service in [Service::Codex, Service::Antigravity] {
        if crate::clients::find(service).is_none() || crate::cli::find(service).is_err() {
            continue;
        }
        let mut account = Account::new(service, Source::Managed, "test-restart");
        account.email = Some("test-restart@example.org".into());
        account.synced = Some(now());
        let id = account.id;
        app.state::<Core>().edit(app, |db| {
            db.push(account);
            Ok(())
        })?;
        for label in ["main", "tray"] {
            wait_for(app,label,"Array.from(document.querySelectorAll('button')).some(el=>el.textContent.trim()==='重启切号' && !el.disabled)").await?;
            if !rendered(app,label,"(()=>{const b=Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()==='重启切号'); b.click(); return true})()").await{return Err("无法打开确认框".into())}
            wait_for(app,label,"!!document.querySelector('dialog[open]') && document.querySelector('dialog').textContent.includes('请先保存') && document.querySelector('dialog').textContent.includes('test-restart@example.org')").await?;
            if !rendered(app,label,"(()=>{const b=Array.from(document.querySelectorAll('dialog button')).find(el=>el.textContent.trim()==='取消'); b.click(); return true})()").await{return Err("无法取消重启".into())}
            wait_for(app, label, "!document.querySelector('dialog[open]')").await?;
        }
        app.state::<Core>().edit(app, |db| {
            db.remove(id);
            Ok(())
        })?;
        wait_for(
            app,
            "main",
            "!document.body.textContent.includes('test-restart')",
        )
        .await?;
    }
    if !rendered(
        app,
        "main",
        "(()=>{const b=[...document.querySelectorAll('button.nav')].find(el=>el.textContent.trim()==='设置'); b.click(); return true})()",
    )
    .await
    {
        return Err("无法打开设置".into());
    }
    wait_for(
        app,
        "main",
        "document.querySelector('.prefs > section.surface:has(+ .caption)')?.textContent.includes('一键重启') === true",
    )
    .await?;
    Ok(())
}
#[cfg(target_os = "macos")]
async fn check_import(app: &AppHandle) -> Res<()> {
    let file = app
        .path()
        .data_dir()
        .map_err(|_| "找不到本机数据目录")?
        .join("GeminiQuota/accounts.json");
    let db = Db::load(&app.state::<Core>().folder.join("check-import.json"), &file)?;
    let a = db
        .accounts
        .iter()
        .filter(|a| a.source == Source::Web && a.monitor)
        .max_by_key(|a| a.active)
        .ok_or("没有可检查的旧账号")?;
    let reading = crate::gemini::probe(app, a, false).await?;
    if reading.pools.is_empty() {
        return Err("用量页没有返回额度".into());
    }
    eprintln!(
        "Gemini legacy read-only check passed. Identity confirmed: {}",
        reading.email.is_some() && a.email.is_some()
    );
    Ok(())
}
pub async fn start(app: AppHandle) {
    #[cfg(target_os = "macos")]
    if std::env::args_os().any(|v| v == "--check-import") {
        sleep(Duration::from_secs(1)).await;
        match check_import(&app).await {
            Ok(()) => app.exit(0),
            Err(e) => {
                eprintln!("Gemini check: {e}");
                app.exit(1)
            }
        }
        return;
    }
    match run(&app).await {
        Ok(()) => {
            eprintln!(
                "QuotaPilot self-check passed: native state, main, service icons, tray, live update, favorites, schedule, quick switch, settings"
            );
            app.exit(0)
        }
        Err(e) => {
            eprintln!("{e}");
            app.exit(1)
        }
    }
}
