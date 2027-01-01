//! Tie the bundled Ollama process to this app's lifetime on Windows.
//!
//! The exit handler in `lib.rs` only runs on a clean exit. If SkoolBox is ended from
//! Task Manager, crashes, or is killed by an installer, the Ollama helper would
//! survive, keep its files locked, and make the next install fail with "Error
//! opening file for writing". A Windows job object with KILL_ON_JOB_CLOSE makes the
//! operating system stop the helper (and anything it starts) whenever this process
//! ends, however it ends.

use std::process::Child;

/// Make `child` die when this app does. Best-effort: a failure is logged, never fatal.
#[cfg(windows)]
pub fn tie_to_app(child: &Child) {
    use std::sync::OnceLock;

    // The job handle must stay open for the whole life of the process: closing it
    // is what kills the children. Stored as usize so the static is Send + Sync.
    static JOB: OnceLock<usize> = OnceLock::new();

    let job = *JOB.get_or_init(|| win::new_kill_on_close_job().map_or(0, |h| h as usize));
    if job == 0 {
        log::warn!("Could not create a job object; the AI helper may outlive the app after a crash.");
        return;
    }
    if !win::assign(job as win::Handle, child) {
        log::warn!("Could not attach the AI helper to the app's job object.");
    }
}

#[cfg(not(windows))]
pub fn tie_to_app(_child: &Child) {}

#[cfg(windows)]
mod win {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    pub type Handle = windows_sys::Win32::Foundation::HANDLE;

    /// A new job whose processes are all killed when its last handle closes.
    pub fn new_kill_on_close_job() -> Option<Handle> {
        // SAFETY: plain Win32 calls with valid, correctly sized arguments; the handle
        // is closed again on every failure path.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return None;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION as *const _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                CloseHandle(job);
                return None;
            }
            Some(job)
        }
    }

    pub fn assign(job: Handle, child: &Child) -> bool {
        // SAFETY: both handles are valid; the child handle is owned by `Child`.
        unsafe { AssignProcessToJobObject(job, child.as_raw_handle() as Handle) != 0 }
    }

    #[cfg(test)]
    pub fn close(job: Handle) {
        // SAFETY: only called in the test below, on a handle it created.
        unsafe {
            CloseHandle(job);
        }
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::win;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    /// Closing the job must take the child down with it, which is exactly what
    /// happens to the real helper when the app is killed.
    #[test]
    fn child_dies_when_the_job_closes() {
        let mut child = Command::new("ping")
            .args(["-n", "60", "127.0.0.1"])
            .stdout(Stdio::null())
            .spawn()
            .expect("start a long-running child");
        assert!(child.try_wait().unwrap().is_none(), "child should be running");

        let job = win::new_kill_on_close_job().expect("create job");
        assert!(win::assign(job, &child), "attach child to job");
        win::close(job);

        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if child.try_wait().unwrap().is_some() {
                return;
            }
            assert!(Instant::now() < deadline, "child was still running after the job closed");
            std::thread::sleep(Duration::from_millis(50));
        }
    }
}
