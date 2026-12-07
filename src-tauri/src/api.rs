use serde::{Deserialize, Serialize};

pub const MODS_API: &str = "https://mods.factorio.com/api/mods";
pub const SEARCH_API: &str = "https://mods.factorio.com/api/search";
pub const MODS_BASE: &str = "https://mods.factorio.com";
#[allow(dead_code)]
pub const ASSETS_BASE: &str = "https://assets-mod.factorio.com";

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModListResponse {
    pub pagination: Pagination,
    pub results: Vec<ModEntry>,
}

// namelist + page_size=max returns pagination: null
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NamelistResponse {
    pub pagination: Option<Pagination>,
    pub results: Vec<ModEntry>,
}

// namelist + with_full=1 — results include releases[] for mods where latest_release=null
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModEntryFull {
    pub name: String,
    pub latest_release: Option<Release>,
    pub releases: Option<Vec<Release>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NamelistFullResponse {
    pub pagination: Option<Pagination>,
    pub results: Vec<ModEntryFull>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Pagination {
    pub count: u64,
    pub page: u64,
    pub page_count: u64,
    pub page_size: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModEntry {
    pub name: String,
    pub title: String,
    pub owner: String,
    pub summary: Option<String>,
    pub downloads_count: Option<u64>,
    pub category: Option<String>,
    pub score: Option<f64>,
    pub thumbnail: Option<String>,
    pub latest_release: Option<Release>,
    pub updated_at: Option<String>,
    pub created_at: Option<String>,
    pub deprecated: Option<bool>,
    pub tags: Option<Vec<String>>,
    pub source_url: Option<String>,
}


#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Release {
    pub download_url: String,
    pub file_name: String,
    pub info_json: InfoJson,
    pub released_at: String,
    pub version: String,
    pub sha1: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct InfoJson {
    pub factorio_version: Option<String>,
    pub dependencies: Option<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct InstalledMod {
    pub name: String,
    pub version: String,
    pub title: Option<String>,
    pub factorio_version: Option<String>,
    pub author: Option<String>,
    pub dependencies: Option<Vec<String>>,
    pub file_name: String,
    pub file_size: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MissingDep {
    pub name: String,
    pub required_version: Option<String>,
    pub is_optional: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DepTreeEntry {
    pub name: String,
    pub required_version: Option<String>,
    pub is_optional: bool,
    pub installed: bool,
    pub installed_version: Option<String>,
    pub latest_version: Option<String>,
    pub download_url: Option<String>,
    pub file_name: Option<String>,
    pub sha1: Option<String>,
    pub children: Vec<DepTreeEntry>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModFull {
    pub name: String,
    pub title: String,
    pub owner: String,
    pub summary: Option<String>,
    pub description: Option<String>,
    pub downloads_count: Option<u64>,
    pub category: Option<String>,
    pub score: Option<f64>,
    pub thumbnail: Option<String>,
    pub latest_release: Option<Release>,
    pub releases: Option<Vec<Release>>,
    pub updated_at: Option<String>,
    pub created_at: Option<String>,
    pub homepage: Option<String>,
    pub source_url: Option<String>,
    pub deprecated: Option<bool>,
    pub tags: Option<Vec<serde_json::Value>>,
    pub images: Option<Vec<ModImage>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ModImage {
    pub id: Option<String>,
    pub thumbnail: Option<String>,
    pub url: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DownloadProgress {
    pub mod_name: String,
    pub downloaded: u64,
    pub total: u64,
    pub percent: f64,
    pub status: String,
}
