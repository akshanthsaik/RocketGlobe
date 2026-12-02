mod backend;
#[cfg(windows)]
mod windows_job;

use std::process::Child;
use std::sync::Mutex;

use tauri::Manager;

#[derive(Default)]
struct BackendState {
    backend: Mutex<Option<Child>>,
}

impl BackendState {
    fn stop(&self) {
        let backend_child = self.backend.lock().unwrap().take();
        if let Some(child) = backend_child {
            backend::kill_backend(child);
        }
    }
}

/// Called by the update flow before `install()`. The updater exits the app right after starting
/// the installer, and the Job Object's kill is asynchronous, so the installer could otherwise
/// find run_backend.exe still locked. This waits until the backend tree is gone.
/// Async, with the kill and wait on a blocking thread: a sync command runs on the main thread
/// and would freeze the window, progress included, until the backend tree exits.
#[tauri::command]
async fn stop_backend(app: tauri::AppHandle) {
    let stopped =
        tauri::async_runtime::spawn_blocking(move || app.state::<BackendState>().stop()).await;
    if let Err(error) = stopped {
        eprintln!("stop_backend: {error}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be the first plugin: a second launch during the backend's cold start would
        // otherwise spawn a second app and backend racing for port 8000. It focuses this window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(BackendState::default())
        .setup(|app| {
            if backend::env_flag("ROCKETGLOBE_DISABLE_BACKEND") {
                return Ok(());
            }

            let backend_child = backend::spawn_backend(&app.handle())?;

            let state = app.state::<BackendState>();
            *state.backend.lock().unwrap() = backend_child;

            Ok(())
        })
        // Opens target=_blank links in the system browser.
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![stop_backend])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                window.app_handle().state::<BackendState>().stop();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
