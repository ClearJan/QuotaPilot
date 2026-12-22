use crate::cli;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

pub type Res<T> = Result<T, String>;
pub fn now() -> i64 {
    chrono::Utc::now().timestamp()
}
#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Service {
    Gemini,
    Antigravity,
    Codex,
}

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Web,
    System,
    Managed,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Limit {
    pub label: String,
    pub remaining: f64,
    pub unit: String,
    pub reset: Option<i64>,
}
impl Limit {
    pub fn percent(label: &str, val: f64, reset: Option<i64>) -> Self {
        Self {
            label: label.into(),
            remaining: (val.clamp(0., 100.) * 100.).round() / 100.,
            unit: "%".into(),
            reset: reset.filter(|n| *n > 0),
        }
    }
}
#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Pool {
    pub name: String,
    pub limits: Vec<Limit>,
}
#[derive(Default, Debug)]
pub struct Reading {
    pub email: Option<String>,
    pub plan: Option<String>,
    pub pools: Vec<Pool>,
}
#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: Uuid,
    pub service: Service,
    pub source: Source,
    pub alias: String,
    pub email: Option<String>,
    pub plan: Option<String>,
    pub active: bool,
    pub monitor: bool,
    #[serde(default)]
    pub favorite: bool,
    pub pools: Vec<Pool>,
    pub synced: Option<i64>,
    pub error: Option<String>,
    pub profile: Uuid,
    #[serde(default)]
    pub display_pool: Option<String>,
    #[serde(default)]
    pub retry_after: i64,
}
impl Account {
    pub fn new(service: Service, source: Source, alias: &str) -> Self {
        Self {
            id: Uuid::new_v4(),
            service,
            source,
            alias: alias.into(),
            email: None,
            plan: None,
            active: false,
            monitor: true,
            pools: vec![],
            synced: None,
            error: None,
            profile: Uuid::new_v4(),
            favorite: false,
            display_pool: None,
            retry_after: 0,
        }
    }
    pub fn check_identity(&self, email: Option<&str>, switching: bool) -> Res<()> {
        let current = email
            .filter(|s| !s.trim().is_empty())
            .ok_or("未确认登录身份，请核对账号")?;
        match self.email.as_deref() {
            Some(old) if old.eq_ignore_ascii_case(current) => Ok(()),
            Some(_) if self.source == Source::Managed => {
                Err("独立账号身份不符，请登录原账号或另行添加".into())
            }
            _ if switching => Err("本机登录身份未确认，请刷新额度后再试".into()),
            _ => Ok(()),
        }
    }
    pub fn display(&self) -> Option<&Pool> {
        self.pools
            .iter()
            .find(|p| Some(&p.name) == self.display_pool.as_ref())
            .or_else(|| self.pools.first())
    }
    pub fn fresh(&self, interval: u32) -> bool {
        self.error.is_none()
            && self.synced.is_some_and(|s| {
                now() - s <= (interval as i64 * 180).max(900)
                    && !self
                        .pools
                        .iter()
                        .flat_map(|p| &p.limits)
                        .filter_map(|l| l.reset)
                        .any(|r| r > s && r <= now())
            })
    }
    pub fn apply(&mut self, result: &Res<Reading>) {
        match result {
            Ok(data) => {
                if let Some(identity) = &data.email {
                    self.email = Some(identity.clone())
                }
                self.plan = if self.source == Source::System {
                    data.plan.clone()
                } else {
                    data.plan.clone().or_else(|| self.plan.clone())
                };
                self.pools = data.pools.clone();
                self.synced = Some(now());
                self.error = None;
                self.retry_after = 0;
            }
            Err(err) => {
                self.error = Some(err.clone());
                if err.contains("429") {
                    self.retry_after = now() + 900;
                } else if err.contains("登录") || err.contains("验证") || err.contains("未连接")
                {
                    self.retry_after = now() + 1800;
                } else {
                    self.retry_after = now() + 120;
                }
            }
        }
    }
}
#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub interval: u32,
    pub privacy: bool,
    pub theme: String,
    pub alerts: bool,
    pub threshold: u8,
    pub tray: bool,
    pub codex_desktop: bool,
    pub quick_restart: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            interval: 5,
            privacy: false,
            theme: "system".into(),
            alerts: false,
            threshold: 15,
            tray: true,
            codex_desktop: true,
            quick_restart: false,
        }
    }
}
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Db {
    pub accounts: Vec<Account>,
    pub settings: Settings,
}
impl Db {
    pub fn shares_web(&self, a: &Account) -> bool {
        a.source == Source::Web
            && self
                .accounts
                .iter()
                .any(|b| b.source == Source::Web && b.id != a.id && b.profile == a.profile)
    }
    pub fn link_google(&self, a: &mut Account, other: Uuid) -> Res<()> {
        if (a.service, a.source) != (Service::Antigravity, Source::Web) {
            return Err("仅反重力网页支持关联".into());
        }
        let g = self
            .accounts
            .iter()
            .find(|b| {
                b.id == other
                    && b.service == Service::Gemini
                    && b.source == Source::Web
                    && b.email.is_some()
            })
            .ok_or("请先验证 Gemini 账号")?;
        if self.shares_web(g) {
            return Err("这个 Gemini 账号已关联反重力".into());
        }
        a.profile = g.profile;
        a.email = g.email.clone();
        Ok(())
    }
    pub fn remove(&mut self, id: Uuid) {
        let selected = self
            .accounts
            .iter()
            .find(|a| a.id == id && a.active)
            .map(|a| a.service);
        self.accounts.retain(|a| a.id != id);
        if let Some(service) = selected {
            if let Some(row) = self.accounts.iter_mut().find(|a| a.service == service) {
                row.active = true;
            }
        }
    }
    pub fn select(&mut self, id: Uuid) -> Res<()> {
        let svc = self
            .accounts
            .iter()
            .find(|x| x.id == id)
            .ok_or("账号已移除")?
            .service;
        for a in &mut self.accounts {
            if a.service == svc {
                a.active = a.id == id;
            }
        }
        Ok(())
    }
    pub fn push(&mut self, mut a: Account) {
        if !self
            .accounts
            .iter()
            .any(|old| old.service == a.service && old.active)
        {
            a.active = true;
        }
        self.accounts.push(a);
    }
    pub fn load(file: &Path, legacy: &Path) -> Res<Self> {
        let existing = match file.symlink_metadata() {
            Ok(info) if info.is_file() => true,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
            _ => return Err("账号文件异常，已停止写入以保留原数据".into()),
        };
        if existing {
            let bytes = fs::read(file).map_err(|_| "无法读取账号列表")?;
            let bad = "账号文件损坏，已停止写入以保留原数据";
            // Discard only cached remote rows from previous releases. Unknown
            // sources must still fail validation rather than disappear on save.
            let mut raw: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| bad)?;
            let accounts = raw
                .get_mut("accounts")
                .and_then(serde_json::Value::as_array_mut)
                .ok_or(bad)?;
            let count = accounts.len();
            accounts.retain(|row| !(row["service"] == "antigravity" && row["source"] == "tools"));
            let removed = accounts.len() != count;
            let mut db: Db = serde_json::from_value(raw).map_err(|_| bad)?;
            if removed
                && !db
                    .accounts
                    .iter()
                    .any(|r| r.service == Service::Antigravity && r.active)
            {
                if let Some(first) = db
                    .accounts
                    .iter_mut()
                    .find(|r| r.service == Service::Antigravity)
                {
                    first.active = true;
                }
            }
            return Ok(db);
        }
        let mut db = Self::default();
        if legacy.exists() {
            db.accounts =
                import_legacy(&fs::read(legacy).map_err(|_| "无法读取旧版 accounts.json")?)?;
        }
        if let Ok(raw) = fs::read(legacy.with_file_name("settings.json")) {
            if let Ok(old) = serde_json::from_slice::<serde_json::Value>(&raw) {
                if let Some(value) = old["pollIntervalMinutes"].as_u64() {
                    db.settings.interval = value.clamp(3, 60) as u32;
                }
            }
        }
        for (s, name) in [
            (Service::Antigravity, "本机 Antigravity"),
            (Service::Codex, "本机 Codex"),
        ] {
            if cli::find(s).is_ok() {
                db.push(Account::new(s, Source::System, name));
            }
        }
        db.write(file)?;
        Ok(db)
    }
    pub fn write(&self, path: &Path) -> Res<()> {
        let mut tmp = tempfile::NamedTempFile::new_in(path.parent().ok_or("无数据目录")?)
            .map_err(|_| "无法创建账号文件")?;
        serde_json::to_writer(&mut tmp, self).map_err(|_| "账号写入失败")?;
        tmp.flush()
            .and_then(|_| tmp.as_file().sync_all())
            .map_err(|_| "账号写入失败")?;
        tmp.persist(path).map_err(|_| "保存失败，已保留旧文件")?;
        Ok(())
    }
}
fn import_legacy(bytes: &[u8]) -> Res<Vec<Account>> {
    let rows: Vec<serde_json::Value> =
        serde_json::from_slice(bytes).map_err(|_| "旧版账号格式异常，已保留原文件")?;
    let mut result = vec![];
    for row in rows {
        let mut a = Account::new(
            Service::Gemini,
            Source::Web,
            row["alias"].as_str().unwrap_or("Gemini"),
        );
        a.profile = Uuid::parse_str(row["containerID"].as_str().unwrap_or(""))
            .map_err(|_| "旧版会话缺少标识")?;
        a.email = row["email"]
            .as_str()
            .filter(|e| !e.starts_with("account-") && !e.starts_with("replaced-"))
            .map(str::to_owned);
        a.active = row["isCurrentActive"].as_bool().unwrap_or(false);
        a.monitor = row["isMonitoringEnabled"].as_bool().unwrap_or(true);
        if let Some(q) = row["quota"].as_object() {
            let mut limits = vec![];
            for (label, key) in [("5h", "fiveHour"), ("周", "weekly")] {
                if let Some(p) = q
                    .get(&format!("{key}RemainingPct"))
                    .and_then(|v| v.as_f64())
                {
                    let reset = q.get(&format!("{key}ResetsAt")).and_then(crate::parse::ts);
                    limits.push(Limit::percent(label, p, reset));
                }
            }
            if !limits.is_empty() {
                a.pools.push(Pool {
                    name: "Gemini".into(),
                    limits,
                });
            }
            a.synced = q.get("updatedAt").and_then(crate::parse::ts);
            a.plan = q
                .get("tierLabel")
                .and_then(|v| v.as_str())
                .map(str::to_owned);
        }
        if let Some(old_id) = row["id"].as_str().and_then(|s| Uuid::parse_str(s).ok()) {
            a.id = old_id;
        }
        if row["status"] == "needsAuth" {
            a.error = Some("请登录 Google 或完成验证".into());
        }
        result.push(a)
    }
    Ok(result)
}

pub struct Core {
    pub folder: PathBuf,
    pub db: Mutex<Db>,
    pub busy: Mutex<HashSet<Uuid>>,
    pub switch: tokio::sync::Mutex<()>,
}
impl Core {
    pub fn snapshot(&self) -> Db {
        self.db.lock().unwrap().clone()
    }
    pub fn get(&self, id: Uuid) -> Res<Account> {
        self.db
            .lock()
            .unwrap()
            .accounts
            .iter()
            .find(|a| a.id == id)
            .cloned()
            .ok_or("账号已移除".into())
    }
    pub fn edit(&self, app: &AppHandle, op: impl FnOnce(&mut Db) -> Res<()>) -> Res<()> {
        let mut lock = self.db.lock().unwrap();
        let mut db = lock.clone();
        op(&mut db)?;
        db.write(&self.folder.join("pilot-v2.json"))?;
        let privacy_changed = db.settings.privacy != lock.settings.privacy;
        *lock = db;
        drop(lock);
        if privacy_changed {
            crate::desktop::sync_web_titles(app);
        }
        publish(app);
        Ok(())
    }
    pub fn home(&self, a: &Account) -> Option<PathBuf> {
        (matches!(a.service, Service::Codex | Service::Antigravity) && a.source == Source::Managed)
            .then(|| self.folder.join("profiles").join(a.profile.to_string()))
    }
}
pub fn publish(app: &AppHandle) {
    for label in ["main", "tray"] {
        if let Some(w) = app.get_webview_window(label) {
            let _ = w.emit_to(
                tauri::EventTarget::webview_window(label),
                "pilot-update",
                (),
            );
        }
    }
    crate::desktop::update_tray(app);
}

pub struct Busy(AppHandle, Uuid);
impl Busy {
    pub fn lock(app: &AppHandle, id: Uuid) -> Res<Self> {
        if !app.state::<Core>().busy.lock().unwrap().insert(id) {
            return Err("该账号正在操作中".into());
        }
        publish(app);
        Ok(Self(app.clone(), id))
    }
}
impl Drop for Busy {
    fn drop(&mut self) {
        self.0.state::<Core>().busy.lock().unwrap().remove(&self.1);
        publish(&self.0)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(unix)]
    #[test]
    fn account_metadata_is_private_and_links_are_rejected() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("pilot-v2.json");
        let link = dir.path().join("linked.json");
        Db::default().write(&file).unwrap();
        assert_eq!(file.metadata().unwrap().permissions().mode() & 0o777, 0o600);
        symlink(&file, &link).unwrap();
        assert!(Db::load(&link, Path::new("unused")).is_err());
        assert!(link.is_symlink());
    }
    #[test]
    fn removed_remote_source_does_not_block_or_replace_local_accounts() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("pilot-v2.json");
        let local = Account::new(Service::Antigravity, Source::Managed, "local");
        let mut other = Account::new(Service::Codex, Source::System, "default");
        other.active = true;
        let mut raw = serde_json::json!({
            "accounts": [
                {"service": "antigravity", "source": "tools", "active": true, "remoteId": "cached"},
                local, other
            ],
            "settings": {"privacy": true, "interval": 12}
        });
        let bytes = serde_json::to_vec(&raw).unwrap();
        fs::write(&file, &bytes).unwrap();
        let restored = Db::load(&file, Path::new("unused")).unwrap();
        assert_eq!(fs::read(&file).unwrap(), bytes);
        assert_eq!(restored.accounts.len(), 2);
        assert_eq!(restored.accounts[0].profile, local.profile);
        assert!(restored.accounts.iter().all(|row| row.active));
        assert!(restored.settings.privacy);
        assert_eq!(restored.settings.interval, 12);
        restored.write(&file).unwrap();
        assert!(!fs::read_to_string(&file).unwrap().contains("remoteId"));
        raw["accounts"][0]["source"] = serde_json::json!("unknown");
        let unknown = serde_json::to_vec(&raw).unwrap();
        fs::write(&file, &unknown).unwrap();
        assert!(Db::load(&file, Path::new("unused")).is_err());
        assert_eq!(fs::read(&file).unwrap(), unknown);
    }
    #[test]
    fn favorite_defaults_off_and_survives_refresh_and_reload() {
        let mut db = Db::default();
        db.push(Account::new(Service::Gemini, Source::Web, "work"));
        let mut raw = serde_json::to_value(db).unwrap();
        raw["accounts"][0]
            .as_object_mut()
            .unwrap()
            .remove("favorite");
        let mut db: Db = serde_json::from_value(raw).unwrap();
        assert!(!db.accounts[0].favorite);
        db.accounts[0].favorite = true;
        db.accounts[0].apply(&Err("offline".into()));
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("pilot-v2.json");
        db.write(&file).unwrap();
        let saved = Db::load(&file, Path::new("unused")).unwrap();
        assert!(saved.accounts[0].favorite);
        assert_eq!(saved.accounts[0].id, db.accounts[0].id);
        assert!(saved.accounts[0].active);
    }
    #[test]
    fn platform_selection_is_isolated() {
        let mut db = Db::default();
        let g = Account::new(Service::Gemini, Source::Web, "g");
        let id = g.id;
        db.push(g);
        db.push(Account::new(Service::Codex, Source::System, "c"));
        db.push(Account::new(Service::Codex, Source::Managed, "d"));
        db.select(db.accounts[2].id).unwrap();
        assert!(db.accounts[0].active && db.accounts[2].active && !db.accounts[1].active);
        assert_eq!(id, db.accounts[0].id);
    }
    #[test]
    fn old_uuid_migrates_and_no_data_loss() {
        let rows=import_legacy(br#"[{"containerID":"18B25814-0E36-4E58-AAA0-2D2CBC384082","alias":"A","isCurrentActive":true,"quota":{"fiveHourRemainingPct":0,"weeklyRemainingPct":33}}]"#).unwrap();
        assert_eq!(
            rows[0].profile.to_string(),
            "18b25814-0e36-4e58-aaa0-2d2cbc384082"
        );
        assert_eq!(rows[0].pools[0].limits[1].remaining, 33.);
    }
}
#[cfg(test)]
mod sync_tests {
    use super::*;
    #[test]
    fn rate_limit_preserves_last_good_result() {
        let mut a = Account::new(Service::Codex, Source::Managed, "demo");
        a.apply(&Ok(Reading {
            email: None,
            plan: None,
            pools: vec![Pool {
                name: "Codex".into(),
                limits: vec![Limit::percent("5h", 32., None)],
            }],
        }));
        let stamp = a.synced;
        a.apply(&Err("429".into()));
        assert_eq!(a.synced, stamp);
        assert!(a.retry_after > now() + 890);
        assert_eq!(a.pools[0].limits[0].remaining, 32.);
    }
}

#[cfg(test)]
mod linked_tests {
    use super::*;
    #[test]
    fn shared_web_profile_lives_until_last_removal() {
        let mut db = Db::default();
        let mut g = Account::new(Service::Gemini, Source::Web, "one");
        let mut a = Account::new(Service::Antigravity, Source::Web, "two");
        db.push(g.clone());
        assert!(db.link_google(&mut a, g.id).is_err());
        g.email = Some("test@example.org".into());
        db.accounts[0] = g.clone();
        db.link_google(&mut a, g.id).unwrap();
        assert_eq!(a.email, g.email);
        assert_eq!(a.profile, g.profile);
        assert_ne!(a.id, g.id);
        db.push(a.clone());
        assert!(db.shares_web(&g));
        assert!(db.shares_web(&a));
        let mut b = Account::new(Service::Antigravity, Source::Web, "other");
        assert!(db.link_google(&mut b, g.id).is_err());
        db.remove(g.id);
        assert!(!db.shares_web(&a));
        assert_eq!(db.accounts[0].id, a.id);
    }
    #[test]
    fn managed_quota_cannot_follow_an_unexpected_login() {
        let mut a = Account::new(Service::Codex, Source::Managed, "demo");
        assert!(a.check_identity(None, false).is_err());
        assert!(a.check_identity(Some("one@example.com"), true).is_err());
        assert!(a.check_identity(Some("one@example.com"), false).is_ok());
        a.email = Some("one@example.com".into());
        assert!(a.check_identity(Some("ONE@example.com"), true).is_ok());
        assert!(a.check_identity(Some("two@example.com"), false).is_err());
        a.source = Source::System;
        assert!(a.check_identity(Some("two@example.com"), true).is_err());
        assert!(a.check_identity(Some("two@example.com"), false).is_ok());
    }
    #[test]
    fn settings_20_migrate() {
        let settings: Settings = serde_json::from_str(r#"{"privacy":true,"interval":7}"#).unwrap();
        assert!(settings.codex_desktop && settings.privacy && !settings.quick_restart);
        assert_eq!(settings.interval, 7);
    }
}
