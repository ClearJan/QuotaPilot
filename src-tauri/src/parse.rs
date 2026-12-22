use crate::model::*;
use serde_json::Value as V;
pub fn ts(v: &V) -> Option<i64> {
    v.as_i64()
        .map(|s| if s > 1000000000000 { s / 1000 } else { s })
        .or_else(|| {
            chrono::DateTime::parse_from_rfc3339(v.as_str()?)
                .ok()
                .map(|d| d.timestamp())
        })
        .filter(|n| *n > 0)
}
pub fn text(v: &V, names: &[&str]) -> Option<String> {
    names.iter().find_map(|k| {
        v[*k]
            .as_str()
            .filter(|s| !s.trim().is_empty() && s.len() < 200)
            .map(str::to_owned)
    })
}
pub fn agy(v: &V) -> Res<Reading> {
    let mut pools = vec![];
    let groups = v
        .pointer("/command/data/groups")
        .or_else(|| v.pointer("/data/groups"))
        .unwrap_or(&v["groups"]);
    for group in groups.as_array().into_iter().flatten() {
        let mut limits = vec![];
        let mut family = String::new();
        for b in group["buckets"].as_array().into_iter().flatten() {
            let id = text(b, &["id", "name"]).unwrap_or_default().to_lowercase();
            let window = text(b, &["window", "limit_type"])
                .unwrap_or_default()
                .to_lowercase();
            if family.is_empty() {
                family = if id.starts_with("gemini") {
                    "Gemini"
                } else if id.starts_with("3p") || id.starts_with("claude") {
                    "Claude / GPT"
                } else {
                    ""
                }
                .into()
            }
            let label = if id.contains("weekly") || window.contains("week") || window.contains("7d")
            {
                "周"
            } else if id.contains("5h") || window.contains("5h") || window.contains("five") {
                "5h"
            } else if !window.is_empty() {
                &window
            } else if !id.is_empty() {
                &id
            } else {
                "可用"
            };
            let reset = ts(&b["reset_time"]).or_else(|| ts(&b["resetTime"]));
            if let Some(rem) = b["remaining_fraction"]
                .as_f64()
                .or_else(|| b["remainingFraction"].as_f64())
                .filter(|n| (0.0..=1.).contains(n))
            {
                limits.push(Limit::percent(label, rem * 100., reset));
            } else if let Some(n) = b["remaining_count"]
                .as_u64()
                .or_else(|| b["remaining"].as_u64())
            {
                limits.push(Limit {
                    label: label.into(),
                    remaining: n as f64,
                    unit: "次".into(),
                    reset,
                })
            }
        }
        if !limits.is_empty() {
            let name =
                text(group, &["display_name", "name", "label", "title"]).unwrap_or_else(|| {
                    if family.is_empty() {
                        "Antigravity".into()
                    } else {
                        family
                    }
                });
            pools.push(Pool { name, limits })
        }
    }
    if pools.is_empty() {
        return Err("未返回模型额度，请检查 agy 版本和登录方式".into());
    }
    Ok(Reading {
        pools,
        email: v
            .pointer("/command/data/email")
            .and_then(V::as_str)
            .map(str::to_owned),
        plan: None,
    })
}
pub fn codex(a: &V, v: &V) -> Res<Reading> {
    let mut pools = vec![];
    let mut entries: Vec<_> = v["rateLimitsByLimitId"]
        .as_object()
        .into_iter()
        .flat_map(|m| m.iter().map(|(k, v)| (k.as_str(), v)))
        .collect();
    if entries.is_empty() {
        entries.push(("codex", &v["rateLimits"]));
    }
    entries.sort_by_key(|(id, _)| *id != "codex");
    for (id, group) in entries {
        let mut limits = vec![];
        for (key, default) in [("primary", "主限额"), ("secondary", "次限额")] {
            let win = &group[key];
            if let Some(used) = win["usedPercent"]
                .as_f64()
                .filter(|v| (0.0..=100.).contains(v))
            {
                let label = match win["windowDurationMins"].as_i64() {
                    Some(10080) => "周".into(),
                    Some(1440) => "日".into(),
                    Some(m) if m > 0 && m % 60 == 0 => format!("{}h", m / 60),
                    Some(m) if m > 0 => format!("{m}分"),
                    _ => default.to_owned(),
                };
                limits.push(Limit::percent(&label, 100. - used, ts(&win["resetsAt"])));
            }
        }
        if !limits.is_empty() {
            let name = text(group, &["limitName"]).unwrap_or_else(|| {
                if id == "codex" {
                    "Codex".into()
                } else {
                    id.to_owned()
                }
            });
            pools.push(Pool { name, limits })
        }
    }
    if pools.is_empty() {
        return Err("当前账号未返回订阅额度，请检查登录方式和套餐".into());
    }
    Ok(Reading {
        email: text(a, &["email"]),
        plan: text(a, &["planType"]),
        pools,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn agy_groups_and_empty_reset() {
        let r=agy(&json!({"command":{"data":{"groups":[{"buckets":[{"id":"gemini-5h","remaining_fraction":1,"reset_time":"1970-01-01T00:00:00Z"},{"id":"gemini-weekly","remaining_fraction":0}]},{"buckets":[{"id":"3p-5h","remaining_fraction":0.251,"reset_time":"2027-01-01T00:00:00Z"}]}]}}})).unwrap();
        assert_eq!(r.pools[0].limits[0].reset, None);
        assert_eq!(r.pools[0].limits[1].remaining, 0.);
        assert_eq!(r.pools[1].limits[0].remaining, 25.1);
        assert!(r.pools[1].limits[0].reset.is_some());
    }
    #[test]
    fn codex_by_id_overrides_legacy_and_week_only() {
        let input = json!({"rateLimits":{"primary":{"usedPercent":50}},"rateLimitsByLimitId":{"codex":{"primary":{"usedPercent":1,"windowDurationMins":10080}},"other":{"secondary":{"usedPercent":100,"windowDurationMins":15}}}});
        let r = codex(&V::Null, &input).unwrap();
        assert_eq!(r.pools.len(), 2);
        assert_eq!(r.pools[0].limits[0].label, "周");
        assert_eq!(r.pools[0].limits[0].remaining, 99.);
        assert_eq!(r.pools[1].limits[0].remaining, 0.);
    }
    #[test]
    fn unknown_is_not_zero() {
        assert!(codex(&V::Null, &json!({"rateLimits":{"primary":null}})).is_err());
        assert!(agy(&json!({"command":{"data":{"groups":[]}}})).is_err());
    }
}
