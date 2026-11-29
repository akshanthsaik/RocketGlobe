use std::process::Child;

/// Puts `child` in a Job Object with JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, so Windows kills it (and
/// PyInstaller's re-exec'd child) whenever this process ends: crash and Task Manager included.
/// The job handle is deliberately left open on success; closing it would kill the backend.
pub fn assign_to_kill_on_close_job(child: &Child) {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            eprintln!("rocketglobe: CreateJobObjectW failed; backend won't be force-killed if the app is killed abnormally");
            return;
        }

        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

        let set_ok = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        );
        if set_ok == 0 {
            eprintln!("rocketglobe: SetInformationJobObject failed; backend won't be force-killed if the app is killed abnormally");
            CloseHandle(job);
            return;
        }

        let process_handle = child.as_raw_handle() as windows_sys::Win32::Foundation::HANDLE;
        if AssignProcessToJobObject(job, process_handle) == 0 {
            eprintln!("rocketglobe: AssignProcessToJobObject failed; backend won't be force-killed if the app is killed abnormally");
            CloseHandle(job);
        }
    }
}
