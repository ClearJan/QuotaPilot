use crate::model::*;
use serde_json::json;
use std::{fs, io::Write, path::Path};

/// WidgetKit reads a separate, minimal snapshot. No aliases, emails or profile IDs.
pub fn write(dir: &Path, db: &Db) -> std::io::Result<()> {
    let folder = dir.join("widget");
    crate::clients::directory(&folder).map_err(std::io::Error::other)?;
    let file = folder.join("limits.json");
    let entries: Vec<_> = [Service::Gemini, Service::Antigravity, Service::Codex]
        .iter()
        .map(|s| {
            if db.settings.privacy {
                return json!({"service":format!("{s:?}"),"limits":[],"expiry":0});
            }
            let row = db.accounts.iter().find(|a| a.active && &a.service == s);
            let last = row.and_then(|a| a.synced).unwrap_or_default();
            let limits = row
                .filter(|a| a.error.is_none())
                .and_then(|a| a.display())
                .map(|p| {
                    p.limits
                        .iter()
                        .filter(|l| l.unit == "%")
                        .take(2)
                        .cloned()
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            let mut expiry = last + (db.settings.interval as i64 * 180).max(900);
            for l in &limits {
                if let Some(reset) = l.reset.filter(|n| *n > last) {
                    expiry = expiry.min(reset)
                }
            }
            json!({"service":format!("{s:?}"),"limits":limits,"expiry":expiry})
        })
        .collect();
    let data = serde_json::to_vec(&entries)?;
    if file.symlink_metadata().is_ok_and(|m| m.is_file())
        && fs::read(&file).is_ok_and(|old| old == data)
    {
        return Ok(());
    }
    let mut tmp = tempfile::NamedTempFile::new_in(&folder)?;
    tmp.write_all(&data)?;
    tmp.persist(file)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn widget_snapshot_is_redacted() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Db::default();
        let mut a = Account::new(Service::Codex, Source::Managed, "private alias");
        a.email = Some("sensitive@example.com".into());
        a.synced = Some(now());
        a.pools.push(Pool {
            name: "testing".into(),
            limits: vec![Limit::percent("5h", 63., None)],
        });
        db.push(a);
        let path = root.path().join("widget/limits.json");
        write(root.path(), &db).unwrap();
        let val = fs::read_to_string(&path).unwrap();
        assert!(
            !val.contains("private")
                && !val.contains("sensitive")
                && !val.contains("testing")
                && val.contains("remaining")
        );
        db.settings.privacy = true;
        write(root.path(), &db).unwrap();
        let private: Vec<serde_json::Value> =
            serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
        assert_eq!(private.len(), 3);
        assert!(private
            .iter()
            .all(|p| p["limits"] == json!([]) && p["expiry"] == 0));
    }
}
