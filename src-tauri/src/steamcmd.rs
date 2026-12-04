use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

// Factorio Steam App ID
const FACTORIO_APP_ID: u32 = 427520;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WorkshopSearchResult {
    pub workshop_id: String,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SteamCmdStatus {
    pub installed: bool,
    pub path: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SteamDownloadProgress {
    pub mod_name: String,
    pub status: String,   // "starting" | "downloading" | "done" | "error"
    pub message: String,
    pub percent: f64,
}

fn steamcmd_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .expect("no app data dir")
        .join("steamcmd")
}

fn steamcmd_exe(app: &AppHandle) -> PathBuf {
    let dir = steamcmd_dir(app);
    #[cfg(target_os = "windows")]
    return dir.join("steamcmd.exe");
    #[cfg(not(target_os = "windows"))]
    return dir.join("steamcmd.sh");
}

#[tauri::command]
pub async fn steamcmd_status(app: AppHandle) -> Result<SteamCmdStatus, String> {
    let exe = steamcmd_exe(&app);
    let installed = exe.exists();
    Ok(SteamCmdStatus {
        installed,
        path: if installed {
            Some(exe.to_string_lossy().to_string())
        } else {
            None
        },
    })
}

#[tauri::command]
pub async fn steamcmd_install(app: AppHandle) -> Result<String, String> {
    let dir = steamcmd_dir(&app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    {
        // Download steamcmd.zip for Windows
        let zip_path = dir.join("steamcmd.zip");
        let client = reqwest::Client::builder()
            .user_agent("factorio-mod-manager/1.0")
            .timeout(std::time::Duration::from_secs(60))
            .build()
            .map_err(|e| e.to_string())?;

        let resp = client
            .get("https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip")
            .send()
            .await
            .map_err(|e| e.to_string())?;

        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        std::fs::write(&zip_path, &bytes).map_err(|e| e.to_string())?;

        // Extract zip
        let file = std::fs::File::open(&zip_path).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
        archive.extract(&dir).map_err(|e| e.to_string())?;
        std::fs::remove_file(&zip_path).ok();
    }

    #[cfg(not(target_os = "windows"))]
    {
        // Download steamcmd for Linux
        let tar_path = dir.join("steamcmd_linux.tar.gz");
        let client = reqwest::Client::builder()
            .user_agent("factorio-mod-manager/1.0")
            .timeout(std::time::Duration::from_secs(60))
            .build()
            .map_err(|e| e.to_string())?;

        let resp = client
            .get("https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz")
            .send()
            .await
            .map_err(|e| e.to_string())?;

        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        std::fs::write(&tar_path, &bytes).map_err(|e| e.to_string())?;

        // Extract tar.gz
        let status = std::process::Command::new("tar")
            .args(["-xzf", tar_path.to_str().unwrap()])
            .current_dir(&dir)
            .status()
            .map_err(|e| e.to_string())?;

        std::fs::remove_file(&tar_path).ok();

        if !status.success() {
            return Err("Failed to extract steamcmd".to_string());
        }

        // Make executable
        std::process::Command::new("chmod")
            .args(["+x", dir.join("steamcmd.sh").to_str().unwrap()])
            .status()
            .ok();
    }

    Ok(steamcmd_exe(&app).to_string_lossy().to_string())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SteamDownloadParams {
    pub mod_name: String,
    pub workshop_id: String,
    pub download_path: String,
}

#[tauri::command]
pub async fn steamcmd_download(
    app: AppHandle,
    params: SteamDownloadParams,
) -> Result<String, String> {
    let exe = steamcmd_exe(&app);
    if !exe.exists() {
        return Err("SteamCMD не установлен. Установите его в настройках.".to_string());
    }

    let download_path = PathBuf::from(&params.download_path);
    std::fs::create_dir_all(&download_path).map_err(|e| e.to_string())?;

    app.emit(
        "steam-download-progress",
        SteamDownloadProgress {
            mod_name: params.mod_name.clone(),
            status: "starting".to_string(),
            message: "Запуск SteamCMD (anonymous)...".to_string(),
            percent: 0.0,
        },
    )
    .ok();

    // Validate workshop_id is numeric
    if params.workshop_id.parse::<u64>().is_err() {
        let msg = format!(
            "Неверный Workshop ID: '{}'. Factorio моды скачиваются через Factorio API, а не Steam Workshop. Используйте метод 'Factorio аккаунт'.",
            params.workshop_id
        );
        app.emit(
            "steam-download-progress",
            SteamDownloadProgress {
                mod_name: params.mod_name.clone(),
                status: "error".to_string(),
                message: msg.clone(),
                percent: 0.0,
            },
        )
        .ok();
        return Err(msg);
    }

    // Build SteamCMD command
    // workshop_download_item <appid> <workshopid>
    let mut flat_args: Vec<String> = vec![
        "+force_install_dir".to_string(),
        download_path.to_string_lossy().to_string(),
        "+login".to_string(),
        "anonymous".to_string(),
    ];

    flat_args.push("+workshop_download_item".to_string());
    flat_args.push(FACTORIO_APP_ID.to_string());
    flat_args.push(params.workshop_id.clone());
    flat_args.push("+quit".to_string());

    app.emit(
        "steam-download-progress",
        SteamDownloadProgress {
            mod_name: params.mod_name.clone(),
            status: "downloading".to_string(),
            message: "SteamCMD скачивает мод...".to_string(),
            percent: 30.0,
        },
    )
    .ok();

    let output = {
        #[cfg(target_os = "windows")]
        {
            std::process::Command::new(&exe)
                .args(&flat_args)
                .output()
                .map_err(|e| format!("Не удалось запустить SteamCMD: {}", e))?
        }
        #[cfg(not(target_os = "windows"))]
        {
            std::process::Command::new("bash")
                .arg(&exe)
                .args(&flat_args)
                .output()
                .map_err(|e| format!("Не удалось запустить SteamCMD: {}", e))?
        }
    };

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let combined = format!("{}{}", stdout, stderr);

    // Check for errors in output
    if combined.contains("ERROR!") || combined.contains("No subscription") {
        let msg = if combined.contains("No subscription") {
            "Ошибка: мод недоступен для анонимного скачивания через Steam. Используйте Factorio аккаунт или войдите через Steam аккаунт с купленной игрой.".to_string()
        } else {
            format!("SteamCMD ошибка: {}", combined.lines().find(|l| l.contains("ERROR")).unwrap_or("unknown error"))
        };
        app.emit(
            "steam-download-progress",
            SteamDownloadProgress {
                mod_name: params.mod_name.clone(),
                status: "error".to_string(),
                message: msg.clone(),
                percent: 0.0,
            },
        )
        .ok();
        return Err(msg);
    }

    // Find downloaded file
    // SteamCMD downloads to: <install_dir>/steamapps/workshop/content/<appid>/<workshopid>/
    let workshop_dir = download_path
        .join("steamapps")
        .join("workshop")
        .join("content")
        .join(FACTORIO_APP_ID.to_string())
        .join(&params.workshop_id);

    // Try to find .zip mod file in workshop dir and copy it to the destination
    let result_path = if workshop_dir.exists() {
        // Look for .zip files (Factorio mods are .zip)
        let zip_file = std::fs::read_dir(&workshop_dir)
            .ok()
            .and_then(|mut entries| {
                entries.find_map(|e| {
                    let path = e.ok()?.path();
                    if path.extension().and_then(|s| s.to_str()) == Some("zip") {
                        Some(path)
                    } else {
                        None
                    }
                })
            });

        if let Some(zip) = zip_file {
            let file_name = zip.file_name().unwrap_or_default().to_string_lossy().to_string();
            let dest = download_path.join(&file_name);
            if let Err(e) = std::fs::copy(&zip, &dest) {
                eprintln!("Failed to copy mod zip: {}", e);
                workshop_dir.to_string_lossy().to_string()
            } else {
                dest.to_string_lossy().to_string()
            }
        } else {
            // No .zip found, just return workshop dir
            workshop_dir.to_string_lossy().to_string()
        }
    } else {
        download_path.to_string_lossy().to_string()
    };

    app.emit(
        "steam-download-progress",
        SteamDownloadProgress {
            mod_name: params.mod_name.clone(),
            status: "done".to_string(),
            message: format!("Скачано в: {}", result_path),
            percent: 100.0,
        },
    )
    .ok();

    Ok(result_path)
}

/// Search Steam Workshop for a Factorio mod by name.
///
/// Strategy:
/// 1. GET the Factorio Workshop page to obtain a valid anonymous `sessionid` cookie.
/// 2. POST to `ajaxgetfilteredworkshopfiles` (query_type=12 = text search) with that cookie.
/// 3. Parse the returned JSON `results_html` for filedetails IDs and titles.
///
/// Steam's public REST API (IPublishedFileService/QueryFiles) requires an API key,
/// so this is the only anonymous approach that works.
#[tauri::command]
pub async fn steam_search_workshop(mod_name: String) -> Result<Vec<WorkshopSearchResult>, String> {
    // Build a cookie-aware client so the sessionid obtained in step 1 is sent in step 2.
    let jar = std::sync::Arc::new(reqwest::cookie::Jar::default());
    let client = reqwest::Client::builder()
        .cookie_provider(jar.clone())
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    // Step 1: GET the Factorio Workshop page to get sessionid cookie + extract it from HTML.
    let workshop_page_url = format!(
        "https://steamcommunity.com/app/{}/workshop/",
        FACTORIO_APP_ID
    );
    let page_html = client
        .get(&workshop_page_url)
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|e| format!("Ошибка соединения с Steam: {}", e))?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    // Extract g_sessionID from inline JS: g_sessionID = "abc123";
    let session_re = regex::Regex::new(r#"g_sessionID\s*=\s*["']([^"']+)["']"#).unwrap();
    let session_id = session_re
        .captures(&page_html)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
        .unwrap_or_default();

    if session_id.is_empty() {
        return Err("Не удалось получить сессию Steam. Попробуйте позже.".to_string());
    }

    // Step 2: POST search request.
    // query_type=12 is "text search" in Steam's internal enum.
    let post_body = format!(
        "query_type=12&appid={}&start=0&count=10&search_text={}&sessionid={}",
        FACTORIO_APP_ID,
        urlencoding::encode(&mod_name),
        urlencoding::encode(&session_id)
    );

    let search_resp = client
        .post("https://steamcommunity.com/workshop/ajaxgetfilteredworkshopfiles/")
        .header("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
        .header("X-Requested-With", "XMLHttpRequest")
        .header("Origin", "https://steamcommunity.com")
        .header("Referer", &workshop_page_url)
        .body(post_body)
        .send()
        .await
        .map_err(|e| format!("Ошибка поиска в Steam Workshop: {}", e))?;

    let raw = search_resp.text().await.map_err(|e| e.to_string())?;

    // Try to parse as JSON first.
    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
        let html = json
            .get("results_html")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let results = parse_workshop_html(html);
        if !results.is_empty() {
            return Ok(results);
        }
        // JSON but empty results
        return Err(format!(
            "Мод «{}» не найден в Steam Workshop Factorio.",
            mod_name
        ));
    }

    // Not JSON — Steam returned a full HTML page (blocked / no session).
    // Try to scrape filedetails IDs directly from the HTML as last resort.
    let results = parse_workshop_html(&raw);
    if !results.is_empty() {
        return Ok(results);
    }

    Err(format!(
        "Steam Workshop поиск недоступен анонимно. Введите Workshop ID вручную.\n\
         Найдите мод на: https://steamcommunity.com/workshop/browse/?appid={}&searchtext={}",
        FACTORIO_APP_ID,
        urlencoding::encode(&mod_name)
    ))
}

/// Parse `filedetails/?id=NNN` and workshop item titles from an HTML fragment.
fn parse_workshop_html(html: &str) -> Vec<WorkshopSearchResult> {
    let id_re = regex::Regex::new(r#"filedetails/\?id=(\d+)"#).unwrap();
    let title_re = regex::Regex::new(r#"class="workshopItemTitle[^"]*"[^>]*>\s*([^<]+?)\s*<"#).unwrap();

    let ids: Vec<String> = {
        let mut seen = std::collections::HashSet::new();
        id_re
            .captures_iter(html)
            .filter_map(|c| {
                let id = c[1].to_string();
                if seen.insert(id.clone()) { Some(id) } else { None }
            })
            .take(10)
            .collect()
    };

    let titles: Vec<String> = title_re
        .captures_iter(html)
        .map(|c| c[1].trim().to_string())
        .take(10)
        .collect();

    ids.into_iter()
        .enumerate()
        .map(|(i, id)| {
            let title = titles
                .get(i)
                .cloned()
                .unwrap_or_else(|| format!("Workshop #{}", id));
            let url = format!(
                "https://steamcommunity.com/sharedfiles/filedetails/?id={}",
                id
            );
            WorkshopSearchResult { workshop_id: id, title, url }
        })
        .collect()
}
