use crate::model::*;
use std::time::Duration;
use std::{
    collections::HashMap,
    env, fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{LazyLock, Mutex, OnceLock},
};
use uuid::Uuid;

// Only keep child handles for applications started by this instance.
static WINDOWS: LazyLock<Mutex<HashMap<Uuid, Child>>> = LazyLock::new(Mutex::default);
static CLIENTS: OnceLock<(Option<PathBuf>, Option<PathBuf>)> = OnceLock::new();

fn locate() -> (Option<PathBuf>, Option<PathBuf>) {
    let mut codex = vec![];
    let mut agy = vec![];
    #[cfg(target_os = "macos")]
    {
        let mut dirs = vec![PathBuf::from("/Applications")];
        if let Some(home) = env::var_os("HOME") {
            dirs.push(PathBuf::from(home).join("Applications"));
        }
        for base in dirs {
            for name in ["ChatGPT", "Codex"] {
                let app = base.join(format!("{name}.app/Contents"));
                // Distinguish the unified Codex client from the older standalone ChatGPT app.
                if name == "Codex"
                    || app.join("Resources/codex-cli").is_dir()
                    || app.join("Resources/codex").is_file()
                {
                    codex.push(app.join("MacOS").join(name));
                }
            }
            agy.push(base.join("Antigravity.app/Contents/MacOS/Antigravity"));
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut bases = vec![];
        if let Some(root) = env::var_os("LOCALAPPDATA") {
            bases.push(PathBuf::from(root).join("Programs"))
        }
        if let Some(root) = env::var_os("ProgramFiles") {
            bases.push(PathBuf::from(root))
        }
        for base in bases {
            for name in ["Codex", "ChatGPT"] {
                let dir = base.join(name);
                if name == "Codex" || codex_cli(&dir).is_some() {
                    codex.push(dir.join(format!("{name}.exe")))
                }
            }
            agy.push(base.join("Antigravity/Antigravity.exe"));
        }
        if let Some(root) = env::var_os("SystemRoot") {
            let exe = PathBuf::from(root).join("System32/WindowsPowerShell/v1.0/powershell.exe");
            // Resolve the version-specific Store install directory once, read-only.
            if let Ok(out)=Command::new(exe).creation_flags(0x08000000)
        .args(["-NoLogo","-NoProfile","-NonInteractive","-Command",
          "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation"])
        .stdin(Stdio::null()).output(){
          let path=PathBuf::from(String::from_utf8_lossy(&out.stdout).trim().trim_start_matches('\u{feff}'));
          if out.status.success() && path.is_absolute(){
            for dir in [path.join("app"),path] {
              codex.push(dir.join("ChatGPT.exe"));
              codex.push(dir.join("Codex.exe"));
            }
          }
        }
        }
    }
    let valid = |p: &PathBuf| p.is_absolute() && p.is_file();
    (codex.into_iter().find(valid), agy.into_iter().find(valid))
}
#[cfg(windows)]
pub fn codex_cli(dir: &Path) -> Option<PathBuf> {
    [
        "resources/codex-cli/codex.exe",
        "resources/codex.exe",
        "resources/codex-cli/bin/codex.exe",
        "resources/codex-cli/vendor/x86_64-pc-windows-msvc/codex/codex.exe",
    ]
    .iter()
    .map(|file| dir.join(file))
    .find(|p| p.is_file())
}
pub fn find(s: Service) -> Option<&'static Path> {
    let (codex, agy) = CLIENTS.get_or_init(locate);
    match s {
        Service::Codex => codex.as_deref(),
        Service::Antigravity => agy.as_deref(),
        _ => None,
    }
}
pub fn uses_desktop(a: &Account, s: &Settings) -> bool {
    match (a.service, a.source) {
        (Service::Codex, Source::System | Source::Managed) => {
            s.codex_desktop && find(Service::Codex).is_some()
        }
        (Service::Antigravity, Source::System | Source::Managed) => {
            find(Service::Antigravity).is_some()
        }
        _ => false,
    }
}

// Both the quota query and the application must use the same client-managed profile.
// No token is read, copied, or installed by QuotaPilot.
pub fn directory(p: &Path) -> Res<()> {
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder
        .recursive(true)
        .create(p)
        .map_err(|_| "无法建立本地账号目录")?;
    let invalid = "账号目录异常，已停止操作";
    #[cfg(unix)]
    {
        // Set permissions on the verified directory, never a link's target.
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        let dir = fs::File::options()
            .read(true)
            .custom_flags(libc::O_DIRECTORY | libc::O_NOFOLLOW)
            .open(p)
            .map_err(|_| invalid)?;
        if dir.metadata().map_err(|_| invalid)?.permissions().mode() & 0o777 != 0o700 {
            dir.set_permissions(fs::Permissions::from_mode(0o700))
                .map_err(|_| "无法设置账号目录权限")?;
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Use the user's inherited ACL. A junction need not be a symbolic link.
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        let meta = p.symlink_metadata().map_err(|_| invalid)?;
        if !meta.is_dir() || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(invalid.into());
        }
    }
    Ok(())
}

pub fn profile_directory(home: &Path) -> Res<()> {
    // Validate the shared parent before creating a managed account beneath it.
    // Test fixtures may pass a temporary directory with an unrelated parent.
    if let Some(parent) = home.parent().filter(|p| p.ends_with("profiles")) {
        directory(parent)?;
    }
    directory(home)
}

const FILE_MODE: &str = "AGY_CLI_FORCE_FILE_TOKEN_STORAGE";
// This option is version-dependent. Refuse to start a managed session when
// either binary lacks it. Presence alone does not prove desktop identity.
pub fn require_agy_mode(program: &Path) -> Res<()> {
    use std::io::Read;
    use std::time::SystemTime;
    static CHECKED: LazyLock<Mutex<HashMap<PathBuf, SystemTime>>> = LazyLock::new(Mutex::default);
    let err = "当前反重力版本无法确认可隔离登录，已停止操作。请检查 agy 和桌面应用版本";
    let modified = fs::metadata(program)
        .and_then(|m| m.modified())
        .map_err(|_| err)?;
    if CHECKED.lock().unwrap().get(program) == Some(&modified) {
        return Ok(());
    }
    let mut f = fs::File::open(program).map_err(|_| err)?;
    let mut buffer = vec![0; 256 * 1024];
    let mut carry = 0;
    let pattern = memchr::memmem::Finder::new(FILE_MODE);
    loop {
        let count = f.read(&mut buffer[carry..]).map_err(|_| err)?;
        if count == 0 {
            return Err(err.into());
        }
        let end = carry + count;
        if pattern.find(&buffer[..end]).is_some() {
            CHECKED.lock().unwrap().insert(program.to_owned(), modified);
            return Ok(());
        }
        carry = (FILE_MODE.len() - 1).min(end);
        buffer.copy_within(end - carry..end, 0);
    }
}
pub fn profile_env(cmd: &mut Command, s: Service, home: &Path) -> Res<()> {
    match s {
        Service::Codex => {
            for k in [
                "CODEX_API_KEY",
                "OPENAI_API_KEY",
                "CODEX_ACCESS_TOKEN",
                "CODEX_AGENT_IDENTITY",
                "CODEX_REMOTE_TOKEN",
                "CODEX_ELECTRON_USER_DATA_PATH",
            ] {
                cmd.env_remove(k);
            }
            cmd.env("CODEX_HOME", home);
        }
        Service::Antigravity => {
            for k in [
                "GEMINI_API_KEY",
                "GOOGLE_API_KEY",
                "AGY_ADC_AUTH",
                "GOOGLE_APPLICATION_CREDENTIALS",
                "GOOGLE_CLOUD_PROJECT",
                "GEMINI_DIR",
            ] {
                cmd.env_remove(k);
            }
            cmd.env("HOME", home).env(FILE_MODE, "1");
            #[cfg(windows)]
            cmd.env("USERPROFILE", home);
        }
        _ => return Err("该账号不支持桌面登录".into()),
    }
    Ok(())
}

fn guard_server(exe: &Path) -> Res<()> {
    let base = exe.parent().ok_or("反重力安装路径无效")?;
    #[cfg(target_os = "macos")]
    let candidates = [base.join("../Resources/bin/language_server")];
    #[cfg(windows)]
    let candidates = [
        base.join("resources/bin/language_server.exe"),
        base.join("resources/bin/language_server_windows_x64.exe"),
    ];
    let server = candidates
        .iter()
        .find(|p| p.is_file())
        .ok_or("未发现可用的反重力桌面后台服务，无法安全区分账号")?;
    require_agy_mode(server)
}

pub fn preflight_agy() -> Res<()> {
    let exe = find(Service::Antigravity).ok_or("未找到 Antigravity 桌面端")?;
    guard_server(exe)?;
    require_agy_mode(&crate::cli::find(Service::Antigravity)?)
}

fn command(exe: &Path, s: Service, scope: Option<&Path>) -> Res<Command> {
    let mut cmd = Command::new(exe);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if let Some(home) = env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) {
        cmd.current_dir(home);
    }
    if let Some(path) = scope {
        profile_env(&mut cmd, s, path)?;
    }
    Ok(cmd)
}

pub fn running(id: Uuid) -> bool {
    let mut map = WINDOWS.lock().unwrap();
    map.retain(|_, p| matches!(p.try_wait(), Ok(None)));
    map.contains_key(&id)
}

fn single(ids: &[u32]) -> Res<Option<u32>> {
    match ids {
        [] => Ok(None),
        [pid] if *pid != 0 && *pid != std::process::id() => Ok(Some(*pid)),
        _ => Err("检测到多个客户端实例或进程不明，请先退出多余的实例".into()),
    }
}

trait ProcessControl {
    fn ids(&mut self) -> Res<Vec<u32>>;
    fn quit(&mut self, pid: u32) -> Res<()>;
    fn launch(&mut self) -> Res<u32>;
}

struct Installed<'a> {
    exe: &'a Path,
    id: Uuid,
    cmd: Command,
}
impl ProcessControl for Installed<'_> {
    fn ids(&mut self) -> Res<Vec<u32>> {
        crate::desktop_process::instances(self.exe)
    }
    fn quit(&mut self, pid: u32) -> Res<()> {
        crate::desktop_process::request_quit(self.exe, pid)
    }
    fn launch(&mut self) -> Res<u32> {
        let child = self
            .cmd
            .spawn()
            .map_err(|_| "桌面应用启动失败，可以按原方式重新打开。原始配置未改动")?;
        let pid = child.id();
        running(self.id);
        WINDOWS.lock().unwrap().insert(self.id, child);
        Ok(pid)
    }
}

// Require two empty snapshots before spawning, then check the new PID.
// A hidden window, a save dialog, an automatic relaunch or a different PID
// cannot be interpreted as a successful switch.
async fn restart_one(
    control: &mut impl ProcessControl,
    expected: Option<u32>,
    delay: Duration,
    attempts: usize,
) -> Res<u32> {
    if single(&control.ids()?)? != expected {
        return Err("客户端在检查期间发生变化，已取消".into());
    }
    if let Some(pid) = expected {
        control.quit(pid)?;
    }
    let mut empty = false;
    for _ in 0..attempts {
        tokio::time::sleep(delay).await;
        match single(&control.ids()?)? {
            None if empty => {
                let new_pid = control.launch()?;
                let mut seen = 0;
                for _ in 0..attempts {
                    tokio::time::sleep(delay).await;
                    match single(&control.ids()?)? {
                        Some(pid) if pid == new_pid => {
                            seen += 1;
                            if seen >= 4 {
                                return Ok(new_pid);
                            }
                        }
                        None if seen == 0 => (),
                        _ => {
                            return Err(
                                "启动后进程与目标不符，请手动核对客户端，未更新已选账号".into()
                            )
                        }
                    }
                }
                return Err("未确认桌面应用启动，请检查客户端，未更新已选账号".into());
            }
            None => empty = true,
            Some(pid) if Some(pid) == expected => empty = false,
            _ => return Err("发现其他进程启动，已停止切号".into()),
        }
    }
    Err("原应用仍在运行。请处理保存提示或完全退出托盘再重试，未强制结束进程".into())
}
pub async fn restart(core: &Core, a: &Account, confirmed: bool) -> Res<()> {
    let settings = core.snapshot().settings;
    if !confirmed && !settings.quick_restart {
        return Err("请先保存工作并确认重启".into());
    }
    if !matches!(a.source, Source::System | Source::Managed) || !uses_desktop(a, &settings) {
        return Err("未找到可切换的桌面端或账号，请检查安装与设置".into());
    }
    let exe = find(a.service).ok_or("未找到原客户端")?;
    let home = core.home(a);
    if let Some(dir) = home.as_deref() {
        if !dir.is_dir() {
            return Err("此账号尚未登录，请先完成账号授权".into());
        }
        profile_directory(dir)?;
        if a.service == Service::Antigravity {
            preflight_agy()?
        }
    }
    let mut control = Installed {
        exe,
        id: a.id,
        cmd: command(exe, a.service, home.as_deref())?,
    };
    let original = single(&control.ids()?)?;
    let before = crate::cli::identity(a.service, home.as_deref()).await?;
    a.check_identity(Some(&before), true)?;
    let pid = restart_one(&mut control, original, Duration::from_millis(320), 75).await?;
    let after = crate::cli::identity(a.service, home.as_deref())
        .await
        .map_err(|_| "客户端已启动，未能复核账号。请在桌面端检查邮箱")?;
    if !after.eq_ignore_ascii_case(&before) || single(&control.ids()?)? != Some(pid) {
        return Err("重启后账号或进程发生变化，请核对桌面端，未更新已选账号".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    struct Fake {
        ids: VecDeque<Vec<u32>>,
        calls: Vec<String>,
    }
    impl Fake {
        fn new(sequence: &[&[u32]]) -> Self {
            Self {
                ids: sequence.iter().map(|v| v.to_vec()).collect(),
                calls: vec![],
            }
        }
    }
    impl ProcessControl for Fake {
        fn ids(&mut self) -> Res<Vec<u32>> {
            Ok(self.ids.pop_front().unwrap_or_default())
        }
        fn quit(&mut self, pid: u32) -> Res<()> {
            self.calls.push(format!("quit {pid}"));
            Ok(())
        }
        fn launch(&mut self) -> Res<u32> {
            self.calls.push("launch".into());
            Ok(900002)
        }
    }
    #[tokio::test]
    async fn exits_before_only_launch_and_verifies_replacement() {
        let a = &[900001][..];
        let b = &[900002][..];
        let mut os = Fake::new(&[a, a, &[], &[], &[], b, b, b, b, b]);
        assert_eq!(
            restart_one(&mut os, Some(900001), Duration::ZERO, 6)
                .await
                .unwrap(),
            900002
        );
        assert_eq!(os.calls, ["quit 900001", "launch"]);
    }
    #[tokio::test]
    async fn timeout_other_process_and_multiple_clients_never_spawn() {
        let a = &[900001][..];
        let b = &[900002][..];
        let many = &[900001, 900002][..];
        for seq in [
            &[a, a, a, a, a, a][..],
            &[a, &[], b][..],
            &[many][..],
            &[b][..],
        ] {
            let mut os = Fake::new(seq);
            assert!(restart_one(&mut os, Some(900001), Duration::ZERO, 4)
                .await
                .is_err());
            assert!(os.calls.iter().all(|s| s != "launch"));
        }
    }
    #[tokio::test]
    async fn unexpected_handoff_is_not_success() {
        let mut os = Fake::new(&[&[], &[], &[], &[901000]]);
        assert!(restart_one(&mut os, None, Duration::ZERO, 5).await.is_err());
        assert_eq!(os.calls, ["launch"]);
    }
    #[test]
    fn default_config_is_untouched_and_no_parallel_window_flags() {
        for s in [Service::Codex, Service::Antigravity] {
            let path = Path::new("profile with space");
            let exe = Path::new("desktop");
            let default = command(exe, s, None).unwrap();
            assert_eq!(default.get_envs().count(), 0);
            let managed = command(exe, s, Some(path)).unwrap();
            assert_eq!(managed.get_args().count(), 0);
            let key = if s == Service::Codex {
                "CODEX_HOME"
            } else {
                "HOME"
            };
            assert!(managed
                .get_envs()
                .any(|(k, v)| k == key && v == Some(path.as_os_str())));
            if s == Service::Antigravity {
                assert!(managed
                    .get_envs()
                    .any(|(k, v)| k == FILE_MODE && v == Some("1".as_ref())))
            }
        }
    }
    #[test]
    fn agy_unsupported_builds_are_refused() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("fake");
        fs::write(&p, b"unsupported").unwrap();
        assert!(require_agy_mode(&p).is_err());
        let mut bytes = vec![b' '; 256 * 1024 - 6];
        bytes.extend(FILE_MODE.as_bytes());
        fs::write(&p, &bytes).unwrap();
        require_agy_mode(&p).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn private_profiles_reject_linked_directories() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("profiles");
        let home = base.join("account");
        let other = root.path().join("other");
        fs::create_dir(&other).unwrap();
        symlink(&other, &base).unwrap();
        assert!(profile_directory(&home).is_err());
        assert!(!other.join("account").exists());
        fs::remove_file(&base).unwrap();
        profile_directory(&home).unwrap();
        for p in [&base, &home] {
            assert_eq!(p.metadata().unwrap().permissions().mode() & 0o777, 0o700);
        }
        let link = base.join("another-account");
        symlink(&other, &link).unwrap();
        assert!(profile_directory(&link).is_err());
    }

    #[cfg(target_os = "macos")]
    #[tokio::test]
    #[ignore = "Builds and restarts only a disposable native AppKit fixture"]
    async fn mac_lifecycle_fixture() {
        let temp = tempfile::tempdir_in("/private/tmp").unwrap();
        let bundle = temp.path().join("QuotaPilotFixture.app/Contents");
        fs::create_dir_all(bundle.join("MacOS")).unwrap();
        fs::write(bundle.join("Info.plist"),r#"<?xml version="1.0" encoding="UTF-8"?>
        <plist version="1.0"><dict><key>CFBundleExecutable</key><string>QuotaPilotFixture</string>
        <key>CFBundleIdentifier</key><string>local.quotapilot.testfixture</string>
        <key>CFBundlePackageType</key><string>APPL</string><key>CFBundleName</key><string>QuotaPilotFixture</string></dict></plist>"#).unwrap();
        let exe = bundle.join("MacOS/QuotaPilotFixture");
        let marker = temp.path().join("result");
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/DesktopFixture.swift");
        assert!(Command::new("/usr/bin/swiftc")
            .arg(src)
            .arg("-o")
            .arg(&exe)
            .status()
            .unwrap()
            .success());
        let mut first = Command::new(&exe)
            .arg(&marker)
            .env_remove("CODEX_HOME")
            .spawn()
            .unwrap();
        let profile = temp.path().join("test profile");
        fs::create_dir(&profile).unwrap();
        let mut cmd = command(&exe, Service::Codex, Some(&profile)).unwrap();
        cmd.arg(&marker);
        let mut os = Installed {
            exe: &exe,
            id: Uuid::new_v4(),
            cmd,
        };
        for _ in 0..50 {
            if marker.is_file() && os.ids().unwrap() == [first.id()] {
                break;
            }
            tokio::time::sleep(Duration::from_millis(120)).await;
        }
        tokio::time::sleep(Duration::from_millis(450)).await;
        assert_eq!(fs::read_to_string(&marker).unwrap(), "default");
        let replacement = restart_one(&mut os, Some(first.id()), Duration::from_millis(180), 50)
            .await
            .unwrap();
        assert_ne!(replacement, first.id());
        assert!(first.wait().unwrap().success());
        assert_eq!(
            fs::read_to_string(&marker).unwrap(),
            profile.to_string_lossy()
        );
        os.quit(replacement).unwrap();
        let mut second = WINDOWS.lock().unwrap().remove(&os.id).unwrap();
        assert!(second.wait().unwrap().success());
    }
}
