//! Normal quit of one installed GUI application. A successful request does not
//! imply that it exited. The caller must wait for the process to disappear.
use crate::model::Res;
use std::path::{Path, PathBuf};

fn checked_path(exe: &Path) -> Res<PathBuf> {
    if !exe.is_absolute() || !exe.is_file() {
        return Err("找不到桌面端可执行文件，已停止操作".into());
    }
    let path = exe.canonicalize().map_err(|_| "无法核对桌面端安装路径")?;
    if std::env::current_exe()
        .and_then(|p| p.canonicalize())
        .ok()
        .as_ref()
        == Some(&path)
    {
        return Err("不能将 QuotaPilot 自身作为目标".into());
    }
    Ok(path)
}

fn verify_single(ids: &[u32], pid: u32) -> Res<()> {
    if pid == 0 || pid == std::process::id() || ids != [pid] {
        return Err("未找到唯一且匹配的桌面进程，请关闭多余的客户端后重试".into());
    }
    Ok(())
}

pub fn instances(exe: &Path) -> Res<Vec<u32>> {
    platform::instances(&checked_path(exe)?)
}

pub fn request_quit(exe: &Path, pid: u32) -> Res<()> {
    let path = checked_path(exe)?;
    verify_single(&platform::instances(&path)?, pid)?;
    platform::request_quit(&path, pid)
}

#[cfg(target_os = "macos")]
mod platform {
    use super::*;
    use objc2_app_kit::{NSApplicationActivationPolicy, NSRunningApplication};
    use std::ffi::c_void;

    type CFRef = *const c_void;
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGWindowListCopyWindowInfo(options: u32, relative_to: u32) -> CFRef;
        static kCGWindowOwnerPID: CFRef;
        static kCGWindowLayer: CFRef;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFArrayGetCount(array: CFRef) -> isize;
        fn CFArrayGetValueAtIndex(array: CFRef, index: isize) -> CFRef;
        fn CFDictionaryGetValue(dict: CFRef, key: CFRef) -> CFRef;
        fn CFNumberGetValue(number: CFRef, kind: isize, out: *mut i32) -> u8;
        fn CFRelease(object: CFRef);
    }

    // Regular macOS apps may remain running with all windows closed.
    // Use only the documented numeric owner PID and window level, never titles
    // or pixels. Include minimized windows and those on another Space.
    fn has_normal_window(pid: i32) -> bool {
        const EXCLUDE_DESKTOP_ELEMENTS: u32 = 1 << 4;
        const SINT32: isize = 3;
        // SAFETY: CGWindow.h specifies an array of dictionaries with CFNumber
        // entries for these keys. The array owns all borrowed values until release.
        unsafe {
            let list = CGWindowListCopyWindowInfo(EXCLUDE_DESKTOP_ELEMENTS, 0);
            if list.is_null() {
                return false;
            }
            let found = (0..CFArrayGetCount(list)).any(|idx| {
                let row = CFArrayGetValueAtIndex(list, idx);
                let number = |key: CFRef| {
                    let n = CFDictionaryGetValue(row, key);
                    let mut v = 0i32;
                    (!n.is_null() && CFNumberGetValue(n, SINT32, &mut v) != 0).then_some(v)
                };
                number(kCGWindowOwnerPID) == Some(pid) && number(kCGWindowLayer) == Some(0)
            });
            CFRelease(list);
            found
        }
    }

    fn matches(app: &NSRunningApplication, exe: &Path) -> bool {
        if app.isTerminated() || app.activationPolicy() != NSApplicationActivationPolicy::Regular {
            return false;
        }
        let Some(url) = app.executableURL().filter(|u| u.isFileURL()) else {
            return false;
        };
        let Some(path) = url.path() else { return false };
        let path = PathBuf::from(path.to_string());
        path == exe || path.canonicalize().is_ok_and(|p| p == exe)
    }

    // NSWorkspace can retain a departed app until the next main run-loop
    // iteration. Poll the OS directly, limiting the query to this user's PIDs.
    pub(super) fn instances(exe: &Path) -> Res<Vec<u32>> {
        use std::{mem::size_of, os::unix::ffi::OsStrExt};
        const UID_ONLY: u32 = 4; // sys/proc_info.h, PROC_UID_ONLY
        let mut pids = vec![0i32; 16384];
        let cap = std::mem::size_of_val(&pids[..]) as i32;
        // SAFETY: proc_listpids receives the allocated byte length, not a PID count.
        let count = unsafe {
            libc::proc_listpids(UID_ONLY, libc::geteuid(), pids.as_mut_ptr().cast(), cap)
        };
        if count <= 0 || count >= cap {
            return Err("无法确认客户端进程列表".into());
        }
        let mut path = [0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
        let mut result = vec![];
        for &pid in pids
            .iter()
            .take(count as usize / size_of::<i32>())
            .filter(|&&pid| pid > 0)
        {
            // SAFETY: proc_pidpath writes at most path.len() bytes.
            let len =
                unsafe { libc::proc_pidpath(pid, path.as_mut_ptr().cast(), path.len() as u32) };
            if len <= 0 {
                continue;
            }
            let actual = Path::new(std::ffi::OsStr::from_bytes(&path[..len as usize]));
            if actual != exe
                && !(actual.file_name() == exe.file_name()
                    && actual.canonicalize().is_ok_and(|p| p == exe))
            {
                continue;
            }
            // SAFETY: the kernel fills proc_bsdinfo. Read it only after a full write.
            let mut info = std::mem::MaybeUninit::<libc::proc_bsdinfo>::uninit();
            let size = size_of::<libc::proc_bsdinfo>() as i32;
            if unsafe {
                libc::proc_pidinfo(
                    pid,
                    libc::PROC_PIDTBSDINFO,
                    0,
                    info.as_mut_ptr().cast(),
                    size,
                )
            } != size
            {
                return Err("客户端进程已变化，已停止操作".into());
            }
            if unsafe { info.assume_init() }.pbi_status != libc::SZOMB {
                result.push(pid as u32);
            }
        }
        Ok(result)
    }

    pub(super) fn request_quit(exe: &Path, pid: u32) -> Res<()> {
        let app = NSRunningApplication::runningApplicationWithProcessIdentifier(pid as i32)
            .ok_or("客户端进程已经变化")?;
        if !matches(&app, exe) || !app.isFinishedLaunching() || app.bundleIdentifier().is_none() {
            return Err("无法确认桌面客户端已就绪，已取消退出".into());
        }
        if !has_normal_window(pid as i32) || app.isTerminated() {
            return Err("没有找到对应的桌面主窗口，已取消退出".into());
        }
        // NSRunningApplication sends a normal application quit event. The app
        // can veto it or ask the user to save their work.
        if !app.terminate() {
            return Err("客户端未接受正常退出请求".into());
        }
        Ok(())
    }
}

#[cfg(windows)]
mod platform {
    use super::*;
    use std::{
        collections::BTreeMap,
        ffi::OsString,
        os::windows::{
            ffi::OsStringExt,
            io::{AsRawHandle, FromRawHandle, OwnedHandle},
        },
    };
    use windows_sys::Win32::{
        Foundation::{
            GetLastError, ERROR_INVALID_PARAMETER, ERROR_NO_MORE_FILES, HWND, INVALID_HANDLE_VALUE,
            LPARAM, WAIT_TIMEOUT,
        },
        System::{Diagnostics::ToolHelp::*, Threading::*},
        UI::WindowsAndMessaging::*,
    };

    // Hold an OS handle until WM_CLOSE has been posted. Never open with
    // PROCESS_TERMINATE, and never use a process name alone as authorization.
    fn matching_process(exe: &Path, pid: u32) -> Res<Option<OwnedHandle>> {
        // SAFETY: no caller-owned pointer is passed, and the returned handle
        // is owned exactly once after the null check.
        let process = unsafe {
            let raw = OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
                0,
                pid,
            );
            if raw.is_null() {
                if GetLastError() == ERROR_INVALID_PARAMETER {
                    return Ok(None);
                }
                return Err("无法核对同名进程的安装路径，请检查客户端权限".into());
            }
            OwnedHandle::from_raw_handle(raw)
        };
        let mut buf = vec![0u16; 32768];
        let mut n = buf.len() as u32;
        // SAFETY: n is the writable length in WCHARs. The process handle
        // remains valid until process is dropped.
        if unsafe {
            QueryFullProcessImageNameW(process.as_raw_handle(), 0, buf.as_mut_ptr(), &mut n)
        } == 0
        {
            return Err("无法读取桌面进程的安装路径".into());
        }
        let actual = PathBuf::from(OsString::from_wide(&buf[..n as usize]));
        let actual = actual
            .canonicalize()
            .map_err(|_| "无法核实桌面进程的安装路径")?;
        Ok((actual == exe).then_some(process))
    }

    pub(super) fn instances(exe: &Path) -> Res<Vec<u32>> {
        let name = exe
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or("无法核实桌面端文件名")?;
        let mut matches = BTreeMap::new();
        // SAFETY: a snapshot is closed once by OwnedHandle. The entry has the
        // size expected by Process32FirstW/Process32NextW and lives through both calls.
        unsafe {
            let raw = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if raw == INVALID_HANDLE_VALUE {
                return Err("无法枚举桌面进程".into());
            }
            let snapshot = OwnedHandle::from_raw_handle(raw);
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            let mut ok = Process32FirstW(snapshot.as_raw_handle(), &mut entry);
            while ok != 0 {
                let end = entry
                    .szExeFile
                    .iter()
                    .position(|c| *c == 0)
                    .unwrap_or(entry.szExeFile.len());
                if String::from_utf16_lossy(&entry.szExeFile[..end]).eq_ignore_ascii_case(name)
                    && matching_process(exe, entry.th32ProcessID)?.is_some()
                {
                    matches.insert(entry.th32ProcessID, entry.th32ParentProcessID);
                }
                ok = Process32NextW(snapshot.as_raw_handle(), &mut entry);
            }
            if GetLastError() != ERROR_NO_MORE_FILES {
                return Err("未能完整枚举桌面进程".into());
            }
        }
        // Chromium children use the same executable. A root that hides its
        // window in the tray still counts as running until it actually exits.
        let ids: Vec<_> = matches
            .iter()
            .filter_map(|(&pid, parent)| (!matches.contains_key(parent)).then_some(pid))
            .collect();
        if ids.is_empty() && !matches.is_empty() {
            return Err("无法确认客户端主进程".into());
        }
        Ok(ids)
    }

    fn owns_window(hwnd: HWND, pid: u32) -> bool {
        let mut owner = 0;
        // SAFETY: the OS validates the HWND, and owner is a writable DWORD.
        unsafe {
            GetWindowThreadProcessId(hwnd, &mut owner) != 0
                && owner == pid
                && IsWindowVisible(hwnd) != 0
                && GetWindow(hwnd, GW_OWNER).is_null()
                && GetWindowLongW(hwnd, GWL_STYLE) as u32 & WS_CHILD == 0
                && GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)
                    == 0
        }
    }

    struct Windows {
        pid: u32,
        found: Vec<HWND>,
    }
    unsafe extern "system" fn visit(hwnd: HWND, param: LPARAM) -> i32 {
        // SAFETY: EnumWindows calls this synchronously with the address of
        // the local Windows value in request_quit.
        let state = unsafe { &mut *(param as *mut Windows) };
        if owns_window(hwnd, state.pid) {
            state.found.push(hwnd);
        }
        1
    }

    pub(super) fn request_quit(exe: &Path, pid: u32) -> Res<()> {
        let process = matching_process(exe, pid)?.ok_or("桌面客户端进程已经变化")?;
        let mut windows = Windows {
            pid,
            found: Vec::new(),
        };
        // SAFETY: windows lives for the duration of synchronous enumeration.
        if unsafe { EnumWindows(Some(visit), &mut windows as *mut Windows as LPARAM) } == 0 {
            return Err("无法核对桌面窗口".into());
        }
        let [hwnd] = windows.found.as_slice() else {
            return Err("请仅保留一个可见的客户端主窗口，再重试".into());
        };
        // SAFETY: recheck the open process and its current top-level window
        // immediately before posting a non-forcing, parameterless WM_CLOSE.
        unsafe {
            if WaitForSingleObject(process.as_raw_handle(), 0) != WAIT_TIMEOUT
                || !owns_window(*hwnd, pid)
                || GetWindowLongW(*hwnd, GWL_STYLE) as u32 & WS_DISABLED != 0
            {
                return Err("客户端窗口已变化或正等待确认，请先处理对话框".into());
            }
            if PostMessageW(*hwnd, WM_CLOSE, 0, 0) == 0 {
                return Err("客户端未接受正常关闭请求".into());
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_one_unchanged_external_pid() {
        let me = std::process::id();
        let id = if me == 100 { 101 } else { 100 };
        assert!(verify_single(&[id], id).is_ok());
        for pids in [vec![], vec![id + 1], vec![id, id + 1], vec![id, id]] {
            assert!(verify_single(&pids, id).is_err());
        }
        assert!(verify_single(&[me], me).is_err());
        assert!(verify_single(&[0], 0).is_err());
        assert!(checked_path(Path::new("Codex.exe")).is_err());
    }
}
