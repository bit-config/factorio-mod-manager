mod api;
mod commands;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            commands::search_mods,
            commands::get_mod_details,
            commands::download_mod,
            commands::get_download_path,
            commands::set_download_path,
            commands::reset_download_path,
            commands::get_credentials,
            commands::set_credentials,
            commands::factorio_login,
            commands::open_folder,
            commands::get_categories,
            commands::get_tags,
            commands::get_highlighted_mods,
            commands::get_factorio_versions,
            commands::translate_texts,
            commands::get_thumbnails,
            commands::scan_installed_mods,
            commands::check_mod_dependencies,
            commands::get_mod_dependency_tree,
            commands::delete_mod,
            commands::find_dependents,
            commands::check_app_update,
            commands::import_mod_profile,
        ])
        .setup(|app| {
            let store_path = app
                .path()
                .app_data_dir()
                .expect("Failed to get app data dir");
            std::fs::create_dir_all(&store_path).ok();
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
