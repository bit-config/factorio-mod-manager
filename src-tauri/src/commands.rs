use crate::api::*;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AppSettings {
    pub download_path: Option<String>,
    pub username: Option<String>,
    pub token: Option<String>,
}

fn settings_path(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .expect("no app data dir")
        .join("settings.json")
}

fn default_factorio_mods_path() -> String {
    #[cfg(target_os = "windows")]
    {
        // %APPDATA%\Factorio\mods
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata)
                .join("Factorio")
                .join("mods")
                .to_string_lossy()
                .to_string();
        }
    }
    // Fallback for other platforms / if APPDATA not set
    dirs::data_dir()
        .or_else(|| dirs::home_dir())
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Factorio")
        .join("mods")
        .to_string_lossy()
        .to_string()
}

fn load_settings(app: &AppHandle) -> AppSettings {
    let path = settings_path(app);
    if path.exists() {
        let content = std::fs::read_to_string(&path).unwrap_or_default();
        serde_json::from_str(&content).unwrap_or(AppSettings {
            download_path: None,
            username: None,
            token: None,
        })
    } else {
        AppSettings {
            download_path: None,
            username: None,
            token: None,
        }
    }
}

fn save_settings(app: &AppHandle, settings: &AppSettings) {
    let path = settings_path(app);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    let content = serde_json::to_string_pretty(settings).unwrap_or_default();
    std::fs::write(path, content).ok();
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SearchParams {
    pub query: Option<String>,
    pub page: Option<u64>,
    pub page_size: Option<u64>,
    pub sort: Option<String>,
    pub category: Option<String>,
    pub tag: Option<String>,
    pub version: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SearchResult {
    pub pagination: Pagination,
    pub results: Vec<ModEntry>,
}

fn make_client() -> reqwest::Client {
    reqwest::Client::builder()
        .gzip(true)
        .deflate(true)
        .brotli(true)
        .user_agent("factorio-mod-manager/1.0")
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .expect("Failed to build HTTP client")
}

#[tauri::command]
pub async fn search_mods(app: AppHandle, params: SearchParams) -> Result<SearchResult, String> {
    let client = make_client();
    let settings = load_settings(&app);

    let page = params.page.unwrap_or(1);
    let page_size = params.page_size.unwrap_or(20);
    let sort = params.sort.clone().unwrap_or_else(|| "most_downloads".to_string());

    let username = settings.username.clone().unwrap_or_default();
    let token = settings.token.clone().unwrap_or_default();
    let has_auth = !username.is_empty() && !token.is_empty();

    // /api/search (POST) supports all filters but requires auth.
    // Fallback: scrape the public HTML portal to get the ordered name list,
    // then fetch JSON data via /api/mods?namelist=...
    if has_auth {
        let sort_attribute = match sort.as_str() {
            "most_downloads" => "most_downloads",
            "last_updated_at" => "last_updated_at",
            "created_at" => "last_updated_at",
            _ => "most_downloads",
        };

        let mut body = serde_json::Map::new();
        body.insert("page".to_string(), json!(page));
        body.insert("page_size".to_string(), json!(page_size));
        body.insert("sort_attribute".to_string(), json!(sort_attribute));
        body.insert("show_deprecated".to_string(), json!(false));
        body.insert("username".to_string(), json!(username));
        body.insert("token".to_string(), json!(token));

        if let Some(q) = &params.query {
            if !q.is_empty() {
                body.insert("query".to_string(), json!(q));
            }
        }
        if let Some(ver) = &params.version {
            if !ver.is_empty() {
                body.insert("version".to_string(), json!(ver));
            }
        }
        if let Some(cat) = &params.category {
            if cat != "all" && !cat.is_empty() {
                body.insert("category".to_string(), json!([cat]));
            }
        }
        if let Some(tag) = &params.tag {
            if !tag.is_empty() {
                body.insert("tag".to_string(), json!([tag]));
            }
        }

        let resp = client
            .post(SEARCH_API)
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;

        // /api/search returns latest_release as a string ID, not a full object.
        // Parse only what we need: pagination + ordered list of mod names.
        #[derive(serde::Deserialize)]
        struct SearchEntry { name: String }
        #[derive(serde::Deserialize)]
        struct SearchResp {
            pagination: Pagination,
            results: Vec<SearchEntry>,
        }
        let search_resp: SearchResp = serde_json::from_slice(&bytes).map_err(|e| {
            let preview = String::from_utf8_lossy(&bytes[..bytes.len().min(500)]);
            format!("Ошибка парсинга: {} | Ответ: {}", e, preview)
        })?;

        let pagination = search_resp.pagination;
        let names: Vec<String> = search_resp.results.into_iter().map(|e| e.name).collect();

        if names.is_empty() {
            return Ok(SearchResult { pagination, results: vec![] });
        }

        // Fetch full mod data (with latest_release as object) via namelist
        let namelist = names.join(",");
        let api_url = format!("{}?namelist={}&page_size=max", MODS_API, urlencoding::encode(&namelist));
        let api_bytes = client.get(&api_url).send().await.map_err(|e| e.to_string())?
            .bytes().await.map_err(|e| e.to_string())?;
        let api_resp: NamelistResponse = serde_json::from_slice(&api_bytes).map_err(|e| {
            format!("Ошибка парсинга namelist: {}", e)
        })?;

        // Reorder to match search result order
        let mut map: std::collections::HashMap<String, ModEntry> = api_resp.results
            .into_iter().map(|m| (m.name.clone(), m)).collect();
        let ordered: Vec<ModEntry> = names.iter().filter_map(|n| map.remove(n)).collect();

        return Ok(SearchResult { pagination, results: ordered });
    }

    // --- Public fallback: scrape HTML portal + fetch JSON via namelist ---
    search_mods_public(&client, &params, page, page_size, &sort).await
}

async fn search_mods_public(
    client: &reqwest::Client,
    params: &SearchParams,
    page: u64,
    page_size: u64,
    sort: &str,
) -> Result<SearchResult, String> {
    // Map sort to portal URL path
    let browse_path = match sort {
        "last_updated_at" | "created_at" => "updated",
        "trending" => "trending",
        _ => "downloaded", // most_downloads
    };

    // Build the portal HTML URL — same URL the browser uses
    let mut url = format!(
        "https://mods.factorio.com/browse/{}?sort_attribute={}&show_deprecated=false&page={}&page_size={}",
        browse_path,
        match sort {
            "last_updated_at" | "created_at" => "last_updated_at",
            "trending" => "trending",
            _ => "most_downloads",
        },
        page,
        page_size,
    );

    if let Some(q) = &params.query {
        if !q.is_empty() {
            // search uses a different portal path
            url = format!(
                "https://mods.factorio.com/search?query={}&sort_attribute={}&show_deprecated=false&page={}&page_size={}",
                urlencoding::encode(q),
                match sort {
                    "last_updated_at" | "created_at" => "last_updated_at",
                    _ => "most_downloads",
                },
                page,
                page_size,
            );
        }
    }

    if let Some(ver) = &params.version {
        if !ver.is_empty() {
            url.push_str(&format!("&factorio_version={}", urlencoding::encode(ver)));
        }
    }
    if let Some(cat) = &params.category {
        if cat != "all" && !cat.is_empty() {
            url.push_str(&format!("&category={}", urlencoding::encode(cat)));
        }
    }
    if let Some(tag) = &params.tag {
        if !tag.is_empty() {
            url.push_str(&format!("&tag={}", urlencoding::encode(tag)));
        }
    }

    // Fetch portal HTML (HTMX partial — returns only the results fragment)
    let html = client
        .get(&url)
        .header("HX-Request", "true")
        .header("Accept", "text/html")
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    // Parse mod names in order from HTML: href="/mod/{name}?from=..."
    let name_re = regex::Regex::new(r#"href="/mod/([^?"]+)\?from="#).unwrap();
    let mut names: Vec<String> = Vec::new();
    for cap in name_re.captures_iter(&html) {
        let name = cap[1].to_string();
        if !names.contains(&name) {
            names.push(name);
        }
    }

    // Parse total count from "Found X mods" or pagination
    let total_re = regex::Regex::new(r"Found\s+([\d,]+)\s+mods").unwrap();
    let total_count: u64 = total_re
        .captures(&html)
        .and_then(|c| c[1].replace(',', "").parse().ok())
        .unwrap_or(names.len() as u64);

    if names.is_empty() {
        return Ok(SearchResult {
            pagination: Pagination {
                count: 0,
                page,
                page_count: 0,
                page_size,
            },
            results: vec![],
        });
    }

    // Fetch JSON data for these mods preserving order
    // Note: namelist + page_size=max returns pagination: null
    let namelist = names.join(",");
    let api_url = format!("{}?namelist={}&page_size=max", MODS_API, urlencoding::encode(&namelist));
    let resp = client.get(&api_url).send().await.map_err(|e| e.to_string())?;
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let api_resp: NamelistResponse = serde_json::from_slice(&bytes).map_err(|e| {
        let preview = String::from_utf8_lossy(&bytes[..bytes.len().min(300)]);
        format!("Ошибка парсинга namelist: {} | {}", e, preview)
    })?;

    // Build a lookup map, then reorder to match HTML order
    let mut map: std::collections::HashMap<String, ModEntry> = api_resp
        .results
        .into_iter()
        .map(|m| (m.name.clone(), m))
        .collect();

    let ordered: Vec<ModEntry> = names
        .iter()
        .filter_map(|n| map.remove(n))
        .collect();

    let page_count = if page_size > 0 { (total_count + page_size - 1) / page_size } else { 1 };

    Ok(SearchResult {
        pagination: Pagination {
            count: total_count,
            page,
            page_count,
            page_size,
        },
        results: ordered,
    })
}

#[tauri::command]
pub async fn get_mod_details(name: String) -> Result<ModFull, String> {
    let client = make_client();
    let url = format!("{}/{}/full", MODS_API, name);
    let resp = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let details: ModFull = serde_json::from_slice(&bytes).map_err(|e| {
        let preview = String::from_utf8_lossy(&bytes[..bytes.len().min(300)]);
        format!("Ошибка парсинга деталей мода: {} | Начало ответа: {}", e, preview)
    })?;
    Ok(details)
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct ModShort {
    name: String,
    thumbnail: Option<String>,
}

#[tauri::command]
pub async fn get_thumbnails(names: Vec<String>) -> Result<HashMap<String, String>, String> {
    if names.is_empty() {
        return Ok(HashMap::new());
    }
    let client = make_client();
    let mut results = HashMap::new();

    let futures: Vec<_> = names.iter().map(|name| {
        let client = client.clone();
        let name = name.clone();
        async move {
            let url = format!("{}/{}", MODS_API, name);
            match client.get(&url).send().await {
                Ok(resp) => {
                    if let Ok(bytes) = resp.bytes().await {
                        if let Ok(m) = serde_json::from_slice::<ModShort>(&bytes) {
                            if let Some(thumb) = m.thumbnail {
                                return Some((name, thumb));
                            }
                        }
                    }
                    None
                }
                Err(_) => None,
            }
        }
    }).collect();

    let joined = futures_util::future::join_all(futures).await;
    for item in joined.into_iter().flatten() {
        results.insert(item.0, item.1);
    }

    Ok(results)
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DownloadParams {
    pub mod_name: String,
    pub download_url: String,
    pub file_name: String,
    pub expected_sha1: Option<String>,
}

#[tauri::command]
pub async fn download_mod(
    app: AppHandle,
    params: DownloadParams,
) -> Result<String, String> {
    let settings = load_settings(&app);

    let username = settings.username.clone().unwrap_or_default();
    let token = settings.token.clone().unwrap_or_default();
    let has_auth = !username.is_empty() && !token.is_empty();

    let download_path = settings
        .download_path
        .clone()
        .unwrap_or_else(default_factorio_mods_path);

    let dest_dir = PathBuf::from(&download_path);
    std::fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;

    let url = if has_auth {
        format!(
            "{}{}?username={}&token={}",
            MODS_BASE, params.download_url, username, token
        )
    } else {
        // Use re146.dev mirror — no auth needed
        // file_name looks like "alien-biomes_0.8.1.zip", extract version from it
        let version = params.file_name
            .trim_end_matches(".zip")
            .rsplit('_')
            .next()
            .unwrap_or("");
        format!("https://mods-storage.re146.dev/{}/{}.zip", params.mod_name, version)
    };

    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::limited(10))
        .gzip(true)
        .user_agent("factorio-mod-manager/1.0")
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client.get(&url).send().await.map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        if status.as_u16() == 403 || body.contains("login") {
            return Err("Неверный username или token. Проверьте настройки.".to_string());
        }
        if status.as_u16() == 404 && !has_auth {
            return Err("Мод не найден на зеркале re146.dev. Возможно, версия слишком новая — попробуйте позже.".to_string());
        }
        return Err(format!("Ошибка скачивания: HTTP {}", status));
    }

    let total = resp.content_length().unwrap_or(0);
    let dest_path = dest_dir.join(&params.file_name);

    let mut file = tokio::fs::File::create(&dest_path)
        .await
        .map_err(|e| e.to_string())?;

    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut hasher = Sha1::new();

    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        hasher.update(&chunk);
        tokio::io::AsyncWriteExt::write_all(&mut file, &chunk)
            .await
            .map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;

        let percent = if total > 0 {
            (downloaded as f64 / total as f64) * 100.0
        } else {
            0.0
        };

        app.emit(
            "download-progress",
            DownloadProgress {
                mod_name: params.mod_name.clone(),
                downloaded,
                total,
                percent,
                status: "downloading".to_string(),
            },
        )
        .ok();
    }

    // Verify SHA1 if provided
    if let Some(expected) = &params.expected_sha1 {
        let result = hasher.finalize();
        let actual = hex::encode(result);
        if &actual != expected {
            std::fs::remove_file(&dest_path).ok();
            return Err(format!(
                "Ошибка целостности файла. Ожидался SHA1: {}, получен: {}",
                expected, actual
            ));
        }
    }

    app.emit(
        "download-progress",
        DownloadProgress {
            mod_name: params.mod_name.clone(),
            downloaded,
            total,
            percent: 100.0,
            status: "done".to_string(),
        },
    )
    .ok();

    Ok(dest_path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn get_download_path(app: AppHandle) -> Result<String, String> {
    let settings = load_settings(&app);
    let path = settings.download_path.unwrap_or_else(default_factorio_mods_path);
    Ok(path)
}

#[tauri::command]
pub async fn set_download_path(app: AppHandle, path: String) -> Result<(), String> {
    let mut settings = load_settings(&app);
    settings.download_path = Some(path);
    save_settings(&app, &settings);
    Ok(())
}

#[tauri::command]
pub async fn reset_download_path(app: AppHandle) -> Result<String, String> {
    let mut settings = load_settings(&app);
    settings.download_path = None;
    save_settings(&app, &settings);
    Ok(default_factorio_mods_path())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Credentials {
    pub username: String,
    pub token: String,
}

#[tauri::command]
pub async fn get_credentials(app: AppHandle) -> Result<Credentials, String> {
    let settings = load_settings(&app);
    Ok(Credentials {
        username: settings.username.unwrap_or_default(),
        token: settings.token.unwrap_or_default(),
    })
}

#[tauri::command]
pub async fn set_credentials(app: AppHandle, creds: Credentials) -> Result<(), String> {
    let mut settings = load_settings(&app);
    settings.username = Some(creds.username);
    settings.token = Some(creds.token);
    save_settings(&app, &settings);
    Ok(())
}

/// Login to factorio.com with username+password and retrieve a service token.
/// The account is FREE — no game purchase required.
/// Uses https://auth.factorio.com/api-login (official Factorio Web Auth API).
#[tauri::command]
pub async fn factorio_login(
    app: AppHandle,
    username: String,
    password: String,
) -> Result<Credentials, String> {
    let client = make_client();

    let resp = client
        .post("https://auth.factorio.com/api-login")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(format!(
            "username={}&password={}&api_version=4",
            urlencoding::encode(&username),
            urlencoding::encode(&password)
        ))
        .send()
        .await
        .map_err(|e| format!("Ошибка соединения с Factorio: {}", e))?;

    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let json: serde_json::Value = serde_json::from_slice(&bytes)
        .map_err(|_| "Неожиданный ответ от сервера Factorio".to_string())?;

    // api_version >= 4: success → { "data": { "token": "...", "username": "..." }, "status": 200 }
    // error → { "error": "login-failed", "message": "...", "status": 401 }
    if let Some(err) = json.get("error").and_then(|v| v.as_str()) {
        let msg = json
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or(err);
        return Err(match err {
            "login-failed" => "login-failed".to_string(),
            "email-authentication-required" => "email-auth-required".to_string(),
            _ => format!("Ошибка входа: {}", msg),
        });
    }

    let token = json
        .pointer("/data/token")
        .and_then(|v| v.as_str())
        .or_else(|| {
            // api_version <= 1 returns array [token]
            json.get("data")
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|v| v.as_str())
        })
        .ok_or("Токен не найден в ответе сервера.")?
        .to_string();

    let returned_username = json
        .pointer("/data/username")
        .and_then(|v| v.as_str())
        .unwrap_or(&username)
        .to_string();

    // Save credentials automatically
    let creds = Credentials {
        username: returned_username.clone(),
        token: token.clone(),
    };
    let mut settings = load_settings(&app);
    settings.username = Some(returned_username);
    settings.token = Some(token);
    save_settings(&app, &settings);

    Ok(creds)
}

#[tauri::command]
pub async fn open_folder(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn translate_texts(texts: Vec<String>, target_lang: String) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(vec![]);
    }

    // Skip translation if target is English (source language)
    if target_lang == "en" {
        return Ok(texts);
    }

    let client = make_client();
    let mut results = texts.clone();

    // Translate in batches to avoid URL length limits
    for (i, text) in texts.iter().enumerate() {
        if text.trim().is_empty() {
            continue;
        }

        let url = format!(
            "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={}&dt=t&q={}",
            target_lang,
            urlencoding::encode(text)
        );

        match client.get(&url).send().await {
            Ok(resp) => {
                if let Ok(bytes) = resp.bytes().await {
                    if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&bytes) {
                        // Google Translate response: [[["translated","original",null,null,1],...],...]
                        let mut translated = String::new();
                        if let Some(arr) = json.get(0).and_then(|v| v.as_array()) {
                            for part in arr {
                                if let Some(t) = part.get(0).and_then(|v| v.as_str()) {
                                    translated.push_str(t);
                                }
                            }
                        }
                        if !translated.is_empty() {
                            results[i] = translated;
                        }
                    }
                }
            }
            Err(_) => {} // Keep original on error
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn get_categories() -> Result<Vec<serde_json::Value>, String> {
    // Category IDs must match the Factorio mod portal API /api/search "category" field
    let categories = vec![
        serde_json::json!({"id": "all", "label": "Все"}),
        serde_json::json!({"id": "no-category", "label": "Без категории"}),
        serde_json::json!({"id": "content", "label": "Контент"}),
        serde_json::json!({"id": "overhaul", "label": "Оверхол"}),
        serde_json::json!({"id": "tweaks", "label": "Твики"}),
        serde_json::json!({"id": "utilities", "label": "Утилиты"}),
        serde_json::json!({"id": "scenarios", "label": "Сценарии"}),
        serde_json::json!({"id": "mod-packs", "label": "Мод-паки"}),
        serde_json::json!({"id": "localizations", "label": "Локализации"}),
        serde_json::json!({"id": "internal", "label": "Внутренние"}),
    ];
    Ok(categories)
}

#[tauri::command]
pub async fn get_tags() -> Result<Vec<serde_json::Value>, String> {
    // Tags available on the Factorio mod portal
    let tags = vec![
        serde_json::json!({"id": "planets", "label": "Planets"}),
        serde_json::json!({"id": "transportation", "label": "Transportation"}),
        serde_json::json!({"id": "logistics", "label": "Logistics"}),
        serde_json::json!({"id": "trains", "label": "Trains"}),
        serde_json::json!({"id": "combat", "label": "Combat"}),
        serde_json::json!({"id": "armor", "label": "Armor"}),
        serde_json::json!({"id": "enemies", "label": "Enemies"}),
        serde_json::json!({"id": "environment", "label": "Environment"}),
        serde_json::json!({"id": "mining", "label": "Mining"}),
        serde_json::json!({"id": "fluids", "label": "Fluids"}),
        serde_json::json!({"id": "logistic-network", "label": "Logistic network"}),
        serde_json::json!({"id": "circuit-network", "label": "Circuit network"}),
        serde_json::json!({"id": "manufacturing", "label": "Manufacturing"}),
        serde_json::json!({"id": "power-production", "label": "Power production"}),
        serde_json::json!({"id": "storage", "label": "Storage"}),
        serde_json::json!({"id": "blueprints", "label": "Blueprints"}),
        serde_json::json!({"id": "cheats", "label": "Cheats"}),
        serde_json::json!({"id": "character", "label": "Character"}),
        serde_json::json!({"id": "resources", "label": "Resources"}),
        serde_json::json!({"id": "map-gen", "label": "Map gen"}),
    ];
    Ok(tags)
}

#[tauri::command]
pub async fn get_factorio_versions() -> Result<Vec<String>, String> {
    let client = make_client();
    let html = client
        .get("https://mods.factorio.com/browse/downloaded")
        .header("Accept", "text/html")
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    // Parse <option value="X"> inside <select id="factorio_version">
    let re = regex::Regex::new(r#"<select[^>]*id="factorio_version"[^>]*>([\s\S]*?)</select>"#).unwrap();
    let opt_re = regex::Regex::new(r#"<option[^>]*value="([^"]+)"[^>]*>"#).unwrap();

    let versions: Vec<String> = if let Some(cap) = re.captures(&html) {
        opt_re
            .captures_iter(&cap[1])
            .map(|c| c[1].to_string())
            .filter(|v| v != "any")
            .collect()
    } else {
        // Fallback list if parsing fails
        vec!["2.1", "2.0", "1.1", "1.0", "0.18", "0.17", "0.16", "0.15", "0.14", "0.13"]
            .into_iter()
            .map(String::from)
            .collect()
    };

    Ok(versions)
}

/// Scan the mods folder and return info about every installed .zip mod
#[tauri::command]
pub async fn scan_installed_mods(app: AppHandle) -> Result<Vec<crate::api::InstalledMod>, String> {
    use std::io::Read;

    let settings = load_settings(&app);
    let mods_dir = settings
        .download_path
        .unwrap_or_else(default_factorio_mods_path);
    let dir = std::path::Path::new(&mods_dir);

    if !dir.exists() {
        return Ok(vec![]);
    }

    let entries = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    let mut installed: Vec<crate::api::InstalledMod> = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = path.file_name().unwrap_or_default().to_string_lossy().to_string();

        if path.extension().and_then(|e| e.to_str()) != Some("zip") {
            continue;
        }

        let file_size = entry.metadata().map(|m| m.len()).unwrap_or(0);

        // Open ZIP and read info.json
        let file = match std::fs::File::open(&path) {
            Ok(f) => f,
            Err(_) => continue,
        };
        let mut archive = match zip::ZipArchive::new(file) {
            Ok(a) => a,
            Err(_) => continue,
        };

        // info.json is usually at <mod-name>_<version>/info.json
        let info_json_name = (0..archive.len())
            .find_map(|i| {
                let f = archive.by_index(i).ok()?;
                let n = f.name().to_string();
                if n.ends_with("/info.json") || n == "info.json" { Some(n) } else { None }
            });

        let info_name = match info_json_name {
            Some(n) => n,
            None => continue,
        };

        let mut info_file = match archive.by_name(&info_name) {
            Ok(f) => f,
            Err(_) => continue,
        };
        let mut contents = String::new();
        if info_file.read_to_string(&mut contents).is_err() {
            continue;
        }

        let json: serde_json::Value = match serde_json::from_str(&contents) {
            Ok(v) => v,
            Err(_) => continue,
        };

        let name = json.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let version = json.get("version").and_then(|v| v.as_str()).unwrap_or("").to_string();

        if name.is_empty() || version.is_empty() {
            continue;
        }

        let title = json.get("title").and_then(|v| v.as_str()).map(str::to_string);
        let factorio_version = json.get("factorio_version").and_then(|v| v.as_str()).map(str::to_string);
        let author = json.get("author").and_then(|v| v.as_str()).map(str::to_string);
        let dependencies = json.get("dependencies").and_then(|v| v.as_array()).map(|arr| {
            arr.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()
        });

        installed.push(crate::api::InstalledMod {
            name,
            version,
            title,
            factorio_version,
            author,
            dependencies,
            file_name,
            file_size,
        });
    }

    installed.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(installed)
}

/// Given a list of dependency strings from info.json, return the ones that are not installed
#[tauri::command]
pub async fn check_mod_dependencies(
    app: AppHandle,
    dependencies: Vec<String>,
) -> Result<Vec<crate::api::MissingDep>, String> {
    // Parse all installed mods' names
    let installed = scan_installed_mods(app).await?;
    let installed_names: std::collections::HashSet<String> = installed.iter().map(|m| m.name.clone()).collect();

    let mut missing: Vec<crate::api::MissingDep> = Vec::new();

    for dep_str in &dependencies {
        let s = dep_str.trim();

        // Skip base game and core
        // Format examples:
        //   "base >= 1.1"  — required
        //   "? alien-biomes >= 0.6"  — optional
        //   "! some-mod"   — incompatible (not needed)
        //   "(?) some-mod" — optional (alternate notation)

        let is_optional = s.starts_with('?') || s.starts_with("(?)");
        let is_incompatible = s.starts_with('!');

        if is_incompatible {
            continue; // incompatibilities are not dependencies
        }

        // Strip leading sigils: ?, (?), ~
        let stripped = s
            .trim_start_matches("(?)")
            .trim_start_matches('?')
            .trim_start_matches('~')
            .trim();

        // Split on first space or ">=" / "<=" / ">" / "<" / "="
        let parts: Vec<&str> = stripped.splitn(2, |c: char| c == ' ' || c == '>').collect();
        let dep_name = parts[0].trim().to_string();

        if dep_name == "base" || dep_name == "core" || dep_name.is_empty() {
            continue;
        }

        if !installed_names.contains(&dep_name) {
            // Extract required version if present
            let required_version = if stripped.contains(">=") {
                stripped.splitn(2, ">=").nth(1).map(|s| s.trim().to_string())
            } else if stripped.contains('>') {
                stripped.splitn(2, '>').nth(1).map(|s| s.trim().to_string())
            } else {
                None
            };

            missing.push(crate::api::MissingDep {
                name: dep_name,
                required_version,
                is_optional,
            });
        }
    }

    Ok(missing)
}

#[tauri::command]
pub async fn get_highlighted_mods(app: AppHandle) -> Result<SearchResult, String> {
    let client = make_client();
    let settings = load_settings(&app);
    let username = settings.username.clone().unwrap_or_default();
    let token = settings.token.clone().unwrap_or_default();
    let has_auth = !username.is_empty() && !token.is_empty();

    if has_auth {
        let body = serde_json::json!({
            "page": 1,
            "page_size": 20,
            "sort_attribute": "most_downloads",
            "show_deprecated": false,
            "username": username,
            "token": token,
        });
        let resp = client.post(SEARCH_API).json(&body).send().await.map_err(|e| e.to_string())?;
        let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
        let list_resp: ModListResponse = serde_json::from_slice(&bytes).map_err(|e| {
            let preview = String::from_utf8_lossy(&bytes[..bytes.len().min(300)]);
            format!("Parse error: {} | Response: {}", e, preview)
        })?;
        return Ok(SearchResult { pagination: list_resp.pagination, results: list_resp.results });
    }

    // Fallback: public endpoint sorted by updated_at
    let url = format!(
        "{}?page=1&page_size=20&sort=updated_at&sort_order=desc&hide_deprecated=true",
        MODS_API
    );
    let resp = client.get(&url).send().await.map_err(|e| e.to_string())?;
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let list_resp: ModListResponse = serde_json::from_slice(&bytes).map_err(|e| {
        let preview = String::from_utf8_lossy(&bytes[..bytes.len().min(300)]);
        format!("Parse error: {} | Response: {}", e, preview)
    })?;
    Ok(SearchResult { pagination: list_resp.pagination, results: list_resp.results })
}
