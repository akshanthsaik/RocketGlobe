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
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let state = window.app_handle().state::<BackendState>();
                let backend_child = state.backend.lock().unwrap().take();
                if let Some(child) = backend_child {
                    backend::kill_backend(child);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
