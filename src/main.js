import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as shellOpen } from "@tauri-apps/plugin-shell";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { t, setLang, getLang, getAvailableLangs } from "./i18n.js";
import "./style.css";

// ── State ──────────────────────────────────────────────────────────────────
const state = {
  page: 1, pageSize: 20, query: "", sort: "most_downloads",
  category: "all", tag: "", version: "", totalPages: 1, totalCount: 0,
  loading: false, downloading: {}, selectedMod: null,
  view: "browse", downloadPath: "",
  credentials: { username: "", token: "" },
  steamcmd: { installed: false, path: null },
  steamMethod: "steam",
  categories: [],
  tags: [],
  versions: [],
  translationCache: {},
  translating: false,
};

const ASSETS_BASE = "https://assets-mod.factorio.com";

// ── Init ───────────────────────────────────────────────────────────────────
async function init() {
  await loadSettings();
  await Promise.all([loadCategories(), loadTags(), loadVersions()]);
  renderApp();
  bindEvents();
  await fetchMods();

  await listen("download-progress", (event) => {
    const { mod_name, percent, status } = event.payload;
    state.downloading[mod_name] = { percent, status };
    updateDownloadUI(mod_name);
  });

  await listen("steam-download-progress", (event) => {
    const { mod_name, percent, status, message } = event.payload;
    state.downloading[mod_name] = { percent, status, message };
    updateDownloadUI(mod_name);
    if (status === "done") showToast(t("downloaded_toast", mod_name), message);
    if (status === "error") setTimeout(() => alert(`SteamCMD:\n${message}`), 100);
  });
}

async function loadSettings() {
  try {
    state.downloadPath = await invoke("get_download_path");
    state.credentials = await invoke("get_credentials");
    state.steamcmd = await invoke("steamcmd_status");
  } catch (e) { console.error(e); }
}

async function loadCategories() {
  try {
    const raw = await invoke("get_categories");
    const keyMap = {
      all: "cat_all", content: "cat_content",
      overhaul: "cat_overhaul", tweaks: "cat_tweaks", utilities: "cat_utilities",
      scenarios: "cat_scenarios", "mod-packs": "cat_mod_packs",
      localizations: "cat_localizations", internal: "cat_internal",
      "no-category": "cat_no_category",
    };
    state.categories = raw.map(c => ({ id: c.id, label: t(keyMap[c.id]) || c.label }));
  } catch (e) {
    state.categories = [{ id: "all", label: t("cat_all") }];
  }
}

async function loadTags() {
  try {
    const raw = await invoke("get_tags");
    state.tags = raw.map(tag => ({ id: tag.id, label: tag.label }));
  } catch (e) {
    state.tags = [];
  }
}

async function loadVersions() {
  try {
    state.versions = await invoke("get_factorio_versions");
  } catch (e) {
    state.versions = ["2.1", "2.0", "1.1", "1.0", "0.18", "0.17", "0.16", "0.15", "0.14", "0.13"];
  }
}

// ── Event delegation ───────────────────────────────────────────────────────
function bindEvents() {
  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("input", handleInput);
}

let searchTimer = null;

function handleInput(e) {
  if (e.target.id === "search-input") {
    state.query = e.target.value;
    state.page = 1;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fetchMods, 400);
  }
}

function handleChange(e) {
  if (e.target.id === "version-select") { state.version = e.target.value; state.page = 1; fetchMods(); }
  if (e.target.classList.contains("page-size-select")) { state.pageSize = parseInt(e.target.value); state.page = 1; fetchMods(); }
}

function handleClick(e) {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  const val = el.dataset.val;
  switch (action) {
    case "nav":              switchView(val); break;
    case "sort":             onSortChange(val); break;
    case "category":         onCategoryChange(val); break;
    case "tag":              onTagChange(val); break;
    case "page":             goPage(parseInt(val)); break;
    case "clear-search":     clearSearch(); break;
    case "open-mod":         openModDetail(val); break;
    case "quick-download":   e.stopPropagation(); quickDownload(val); break;
    case "download-release": downloadRelease(el.dataset.name, el.dataset.url, el.dataset.file, el.dataset.sha1); break;
    case "close-modal":      closeModal(); break;
    case "modal-backdrop":   if (e.target === el) closeModal(); break;
    case "save-credentials": saveCredentials(); break;
    case "toggle-token":     toggleTokenVisibility(); break;
    case "save-path":        savePath(); break;
    case "browse-path":      browsePath(); break;
    case "open-folder":      openDownloadFolder(); break;
    case "reset-path":       resetPath(); break;
    case "set-method":       setDownloadMethod(val); break;
    case "install-steamcmd": installSteamCmd(); break;

    case "open-external":    shellOpen(val).catch(console.error); break;
    case "set-lang":         changeLang(val); break;
    case "retry-fetch":      fetchMods(); break;
  }
}

// ── Render ─────────────────────────────────────────────────────────────────
function renderApp() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="layout">
      <header class="topbar">
        <div class="topbar-left">
          <div class="logo">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <circle cx="14" cy="14" r="13" stroke="#e8a020" stroke-width="1.5" fill="none"/>
              <circle cx="14" cy="14" r="4" fill="#e8a020"/>
              <line x1="14" y1="1" x2="14" y2="7" stroke="#e8a020" stroke-width="2" stroke-linecap="round"/>
              <line x1="14" y1="21" x2="14" y2="27" stroke="#e8a020" stroke-width="2" stroke-linecap="round"/>
              <line x1="1" y1="14" x2="7" y2="14" stroke="#e8a020" stroke-width="2" stroke-linecap="round"/>
              <line x1="21" y1="14" x2="27" y2="14" stroke="#e8a020" stroke-width="2" stroke-linecap="round"/>
              <line x1="4.5" y1="4.5" x2="8.7" y2="8.7" stroke="#e8a020" stroke-width="1.5" stroke-linecap="round"/>
              <line x1="19.3" y1="19.3" x2="23.5" y2="23.5" stroke="#e8a020" stroke-width="1.5" stroke-linecap="round"/>
              <line x1="23.5" y1="4.5" x2="19.3" y2="8.7" stroke="#e8a020" stroke-width="1.5" stroke-linecap="round"/>
              <line x1="8.7" y1="19.3" x2="4.5" y2="23.5" stroke="#e8a020" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <span>Factorio Mods</span>
          </div>
        </div>
        <nav class="topbar-nav">
          <button class="nav-btn ${state.view === "browse" ? "active" : ""}" data-action="nav" data-val="browse">${t("nav_mods")}</button>
          <button class="nav-btn ${state.view === "settings" ? "active" : ""}" data-action="nav" data-val="settings">${t("nav_settings")}</button>
        </nav>
        <div class="topbar-right">
          <div class="lang-switcher">
            ${getAvailableLangs().map(l => `
              <button class="lang-btn ${getLang() === l.code ? "active" : ""}"
                data-action="set-lang" data-val="${l.code}">${l.code.toUpperCase()}</button>
            `).join('<span class="lang-sep">|</span>')}
          </div>
          <span class="auth-status ${state.credentials.username ? "logged-in" : "logged-out"}">
            <span class="dot"></span>
            ${state.credentials.username ? escapeHtml(state.credentials.username) : t("not_authorized")}
          </span>
        </div>
      </header>
      <main class="main-content" id="main-content">
        ${state.view === "browse" ? renderBrowseView() : renderSettingsView()}
      </main>
    </div>
    <div id="mod-modal" class="modal-overlay hidden" data-action="modal-backdrop">
      <div class="modal-box" id="modal-box"></div>
    </div>
  `;
}

function renderBrowseView() {
  return `
    <div class="browse-layout">
      <aside class="sidebar">
        <div class="sidebar-section">
          <div class="search-wrap">
            <svg class="search-icon" width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="6.5" cy="6.5" r="5" stroke="#888" stroke-width="1.5"/>
              <line x1="10.5" y1="10.5" x2="14" y2="14" stroke="#888" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <input id="search-input" type="text" placeholder="${t("search_placeholder")}"
              value="${escapeHtml(state.query)}" />
            ${state.query ? `<button class="clear-btn" data-action="clear-search">×</button>` : ""}
          </div>
        </div>
        <div class="sidebar-section">
          <div class="sidebar-label">${t("sort_label")}</div>
          <div class="sort-options">
            ${renderSortBtn("most_downloads", t("sort_downloads"))}
            ${renderSortBtn("last_updated_at", t("sort_new"))}
            ${renderSortBtn("created_at", t("sort_created"))}
          </div>
        </div>
        <div class="sidebar-section">
          <div class="sidebar-label">${t("version_label")}</div>
          <select id="version-select" class="select-input">
            <option value="">${t("version_all")}</option>
            ${state.versions.map(v => {
              const label = v === "2.0" ? "2.0 (Space Age)" : v === "2.1" ? "2.1 (Space Age)" : v;
              return `<option value="${v}" ${state.version === v ? "selected" : ""}>${label}</option>`;
            }).join("")}
          </select>
        </div>
        <div class="sidebar-section">
          <div class="sidebar-label">${t("category_label")}</div>
          <div class="category-list">
            ${state.categories.map(cat => `
              <button class="cat-btn ${state.category === cat.id ? "active" : ""}"
                data-action="category" data-val="${cat.id}">${escapeHtml(cat.label)}</button>
            `).join("")}
          </div>
        </div>
        ${state.tags.length ? `
        <div class="sidebar-section">
          <div class="sidebar-label">${t("tags_label")}</div>
          <div class="tag-list">
            ${state.tags.map(tag => `
              <button class="tag-btn ${state.tag === tag.id ? "active" : ""}"
                data-action="tag" data-val="${tag.id}">${escapeHtml(tag.label)}</button>
            `).join("")}
          </div>
        </div>` : ""}
      </aside>
      <div class="content-area">
        <div class="content-header">
          <span class="result-count" id="result-count">
            ${state.totalCount > 0 ? t("mods_count", state.totalCount) : ""}
          </span>
          <div class="page-size-wrap">
            <span>${t("per_page")}</span>
            <select class="select-input small page-size-select">
              <option value="20" ${state.pageSize === 20 ? "selected" : ""}>20</option>
              <option value="40" ${state.pageSize === 40 ? "selected" : ""}>40</option>
              <option value="60" ${state.pageSize === 60 ? "selected" : ""}>60</option>
            </select>
          </div>
        </div>
        <div id="mods-grid" class="mods-grid">
          ${state.loading ? renderSkeleton() : ""}
        </div>
        <div class="pagination" id="pagination"></div>
      </div>
    </div>
  `;
}

function renderSortBtn(value, label) {
  return `<button class="sort-btn ${state.sort === value ? "active" : ""}"
    data-action="sort" data-val="${value}">${label}</button>`;
}

function renderSkeleton() {
  return Array(12).fill(0).map(() => `
    <div class="mod-card skeleton">
      <div class="sk sk-thumb"></div>
      <div class="sk-body">
        <div class="sk sk-title"></div>
        <div class="sk sk-line"></div>
        <div class="sk sk-line short"></div>
      </div>
    </div>
  `).join("");
}

function renderSettingsView() {
  const scInstalled = state.steamcmd.installed;
  return `
    <div class="settings-view">
      <h2>${t("settings_title")}</h2>
      <div class="settings-card">
        <h3>${t("download_method")}</h3>
        <p class="settings-hint">${t("method_hint")}</p>
        <div class="method-toggle">
          <button class="method-btn ${state.steamMethod === "factorio" ? "active" : ""}"
            data-action="set-method" data-val="factorio">
            <span class="method-icon">🏭</span>
            <span class="method-label">${t("method_factorio_label")}</span>
            <span class="method-desc">${t("method_factorio_desc")}</span>
          </button>
          <button class="method-btn ${state.steamMethod === "steam" ? "active" : ""}"
            data-action="set-method" data-val="steam">
            <span class="method-icon">🎮</span>
            <span class="method-label">${t("method_steam_label")}</span>
            <span class="method-desc">${t("method_steam_desc")}</span>
          </button>
        </div>
      </div>

      ${state.steamMethod === "factorio" ? `
      <div class="settings-card">
        <h3>${t("factorio_account")}</h3>
        <p class="settings-hint">
          ${t("factorio_hint")} <code>player-data.json</code>.<br>
          ${t("factorio_hint2")} <code>%APPDATA%\\Factorio\\player-data.json</code>
        </p>
        <div class="form-group">
          <label>${t("username_label")}</label>
          <input type="text" id="creds-username" class="text-input"
            placeholder="${t("username_placeholder")}"
            value="${escapeHtml(state.credentials.username || "")}" />
        </div>
        <div class="form-group">
          <label>${t("token_label")}</label>
          <input type="password" id="creds-token" class="text-input"
            placeholder="${t("token_placeholder")}"
            value="${escapeHtml(state.credentials.token || "")}" />
          <button class="toggle-token-btn" data-action="toggle-token">👁</button>
        </div>
        <div class="btn-row">
          <button class="btn-primary" data-action="save-credentials">${t("save")}</button>
          ${state.credentials.username
            ? `<span class="saved-badge">✓ ${escapeHtml(state.credentials.username)}</span>` : ""}
        </div>
      </div>
      ` : `
      <div class="settings-card">
        <h3>${t("steamcmd_title")}</h3>
        <p class="settings-hint">${t("steamcmd_hint")}</p>
        <div class="steamcmd-status ${scInstalled ? "ok" : "warn"}">
          ${scInstalled
            ? `<span>${t("steamcmd_installed")}</span><small>${escapeHtml(state.steamcmd.path || "")}</small>`
            : `<span>${t("steamcmd_not_installed")}</span>`}
        </div>
        <button class="btn-primary" id="install-steamcmd-btn" data-action="install-steamcmd">
          ${scInstalled ? t("steamcmd_reinstall") : t("steamcmd_install")}
        </button>

      </div>
      `}

      <div class="settings-card">
        <h3>${t("download_folder")}</h3>
        <p class="settings-hint">${t("download_folder_hint")}<br>
          <span class="settings-default-path">${t("download_folder_default")}</span>
        </p>
        <div class="form-group path-group">
          <input type="text" id="download-path" class="text-input"
            value="${escapeHtml(state.downloadPath)}" />
          <button class="btn-secondary" data-action="browse-path">${t("browse")}</button>
        </div>
        <div class="btn-row">
          <button class="btn-primary" data-action="save-path">${t("save_path")}</button>
          <button class="btn-secondary" data-action="open-folder">${t("open_folder")}</button>
          <button class="btn-secondary" data-action="reset-path">${t("reset_path")}</button>
        </div>
      </div>
    </div>
  `;
}

// ── Mod Cards ──────────────────────────────────────────────────────────────
function renderModCards(mods) {
  if (!mods?.length) return `
    <div class="empty-state">
      <div class="empty-icon">⚙</div>
      <p>${t("no_mods")}</p>
      <small>${t("no_mods_hint")}</small>
    </div>`;
  return mods.map(renderModCard).join("");
}

function renderModCard(mod) {
  const thumb = mod.thumbnail ? `${ASSETS_BASE}${mod.thumbnail}` : null;
  const dl = state.downloading[mod.name];
  const isDownloading = dl?.status === "downloading";
  const isDone = dl?.status === "done";

  return `
    <div class="mod-card" data-action="open-mod" data-val="${escapeAttr(mod.name)}">
      <div class="mod-thumb">
        ${thumb
          ? `<img src="${thumb}" alt="" loading="lazy"
               onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"/>
             <div class="thumb-fallback" style="display:none">⚙</div>`
          : `<div class="thumb-fallback">⚙</div>`}
        ${mod.latest_release?.info_json?.factorio_version
          ? `<span class="version-badge">${mod.latest_release.info_json.factorio_version}</span>` : ""}
      </div>
      <div class="mod-body">
        <div class="mod-title">${escapeHtml(mod.title)}</div>
        <div class="mod-owner">by ${escapeHtml(mod.owner)}</div>
        <div class="mod-summary">${escapeHtml(truncate(mod.summary || "", 90))}</div>
        <div class="mod-footer">
          <span class="mod-downloads">↓ ${mod.downloads_count ? formatNumber(mod.downloads_count) : "—"}</span>
          ${mod.category ? `<span class="mod-category">${escapeHtml(mod.category)}</span>` : ""}
          <button class="btn-download ${isDone ? "done" : ""} ${isDownloading ? "downloading" : ""}"
            data-action="quick-download" data-val="${escapeAttr(mod.name)}">
            ${isDownloading ? `<span class="dl-progress">${Math.round(dl.percent)}%</span>` : isDone ? "✓" : "↓"}
          </button>
        </div>
        ${isDownloading ? `<div class="progress-bar"><div class="progress-fill" style="width:${dl.percent}%"></div></div>` : ""}
      </div>
    </div>`;
}

function renderPagination() {
  const el = document.getElementById("pagination");
  if (!el || state.totalPages <= 1) { if (el) el.innerHTML = ""; return; }
  const p = state.page, max = state.totalPages;
  const pages = [1];
  if (p > 3) pages.push("...");
  for (let i = Math.max(2, p - 1); i <= Math.min(max - 1, p + 1); i++) pages.push(i);
  if (p < max - 2) pages.push("...");
  if (max > 1) pages.push(max);
  el.innerHTML = `
    <button class="page-btn" data-action="page" data-val="${p-1}" ${p===1?"disabled":""}>‹</button>
    ${pages.map(pg => pg === "..."
      ? `<span class="page-ellipsis">…</span>`
      : `<button class="page-btn ${pg===p?"active":""}" data-action="page" data-val="${pg}">${pg}</button>`
    ).join("")}
    <button class="page-btn" data-action="page" data-val="${p+1}" ${p===max?"disabled":""}>›</button>`;
}

// ── Modal ──────────────────────────────────────────────────────────────────
async function openModDetail(name) {
  const modal = document.getElementById("mod-modal");
  const box = document.getElementById("modal-box");
  modal.classList.remove("hidden");
  box.innerHTML = `<div class="modal-loading"><div class="spinner"></div></div>`;
  try {
    const mod = await invoke("get_mod_details", { name });
    state.selectedMod = mod;
    box.innerHTML = renderModModal(mod);
    // Translate in background and update modal
    translateModDetail(mod).then(translated => {
      state.selectedMod = translated;
      const currentBox = document.getElementById("modal-box");
      if (currentBox && !document.getElementById("mod-modal").classList.contains("hidden")) {
        currentBox.innerHTML = renderModModal(translated);
      }
    });
  } catch (e) {
    box.innerHTML = `<div class="modal-error"><p>${t("err_generic", String(e))}</p>
      <button class="btn-secondary" data-action="close-modal">✕</button></div>`;
  }
}

function renderModModal(mod) {
  const rawThumb = mod.thumbnail || mod.images?.[0]?.thumbnail || null;
  const thumb = rawThumb
    ? (rawThumb.startsWith("http") ? rawThumb : `${ASSETS_BASE}${rawThumb}`)
    : null;
  const releases = mod.releases || (mod.latest_release ? [mod.latest_release] : []);
  const dl = state.downloading[mod.name];

  return `
    <div class="modal-content">
      <button class="modal-close" data-action="close-modal">×</button>
      <div class="modal-header">
        ${thumb
          ? `<img class="modal-thumb" src="${thumb}" alt="" onerror="this.style.display='none'"/>`
          : `<div class="modal-thumb-fallback">⚙</div>`}
        <div class="modal-title-block">
          <h2>${escapeHtml(mod.title)}</h2>
          <div class="modal-meta">
            <span>by <strong>${escapeHtml(mod.owner)}</strong></span>
            ${mod.downloads_count ? `<span>↓ ${formatNumber(mod.downloads_count)}</span>` : ""}
            ${mod.category ? `<span class="modal-cat">${escapeHtml(mod.category)}</span>` : ""}
          </div>
          ${mod.tags?.length ? `<div class="modal-tags">${mod.tags.map(t2 => {
            const label = typeof t2 === "object" ? (t2.name || t2.id || JSON.stringify(t2)) : t2;
            return `<span class="tag">${escapeHtml(label)}</span>`;
          }).join("")}</div>` : ""}
        </div>
      </div>
      ${mod.summary ? `<p class="modal-summary">${escapeHtml(mod.summary)}</p>` : ""}
      ${mod.description ? `<div class="modal-description"><p>${formatDescription(mod.description)}</p></div>` : ""}
      <div class="modal-links">
        ${mod.homepage ? `<a class="modal-link" data-action="open-external" data-val="${escapeAttr(mod.homepage)}">${t("website")}</a>` : ""}
        ${mod.source_url ? `<a class="modal-link" data-action="open-external" data-val="${escapeAttr(mod.source_url)}">${t("source_code")}</a>` : ""}
        <a class="modal-link" data-action="open-external" data-val="https://mods.factorio.com/mod/${escapeAttr(mod.name)}">${t("mod_page")}</a>
      </div>
      <div class="modal-releases">
        <h3>${t("versions_title")}</h3>
        ${!releases.length ? `<p class="no-releases">${t("no_releases")}</p>` :
          releases.slice().reverse().map(rel => {
            const isDownloading = dl?.status === "downloading";
            const isDone = dl?.status === "done";
            return `
              <div class="release-row">
                <div class="release-info">
                  <span class="release-ver">v${escapeHtml(rel.version)}</span>
                  <span class="release-factorio">${t("factorio_ver")} ${escapeHtml(rel.info_json?.factorio_version || "?")}</span>
                  <span class="release-date">${formatDate(rel.released_at)}</span>
                  <span class="release-file">${escapeHtml(rel.file_name)}</span>
                </div>
                <button class="btn-download-release ${isDone?"done":""} ${isDownloading?"downloading":""}"
                  data-action="download-release"
                  data-name="${escapeAttr(mod.name)}"
                  data-url="${escapeAttr(rel.download_url)}"
                  data-file="${escapeAttr(rel.file_name)}"
                  data-sha1="${escapeAttr(rel.sha1)}">
                  ${isDownloading ? t("downloading", Math.round(dl.percent)) : isDone ? t("downloaded") : t("download")}
                </button>
              </div>`;
          }).join("")}
      </div>
    </div>`;
}

function closeModal() {
  document.getElementById("mod-modal").classList.add("hidden");
  state.selectedMod = null;
}

// ── Actions ────────────────────────────────────────────────────────────────
function switchView(view) {
  state.view = view;
  renderApp();
  if (view === "browse") fetchMods();
}

function changeLang(lang) {
  setLang(lang);
  loadCategories().then(() => { renderApp(); if (state.view === "browse") fetchMods(); });
}

function onSortChange(sort) {
  state.sort = sort; state.page = 1;
  document.querySelectorAll(".sort-btn").forEach(b => b.classList.toggle("active", b.dataset.val === sort));
  fetchMods();
}

function onCategoryChange(cat) {
  state.category = cat; state.page = 1;
  state.tag = "";
  document.querySelectorAll(".cat-btn").forEach(b => b.classList.toggle("active", b.dataset.val === cat));
  document.querySelectorAll(".tag-btn").forEach(b => b.classList.remove("active"));
  fetchMods();
}

function onTagChange(tag) {
  // Toggle tag off if already selected
  if (state.tag === tag) {
    state.tag = "";
  } else {
    state.tag = tag;
  }
  state.page = 1;
  document.querySelectorAll(".tag-btn").forEach(b => b.classList.toggle("active", b.dataset.val === state.tag));
  fetchMods();
}

function goPage(p) {
  if (p < 1 || p > state.totalPages) return;
  state.page = p; fetchMods();
  document.querySelector(".content-area")?.scrollTo(0, 0);
}

function clearSearch() {
  state.query = ""; state.page = 1;
  const inp = document.getElementById("search-input");
  if (inp) inp.value = "";
  fetchMods();
}

async function quickDownload(modName) {
  try {
    const mod = await invoke("get_mod_details", { name: modName });
    if (!mod.latest_release) { alert(t("err_no_releases")); return; }
    const rel = mod.latest_release;
    await downloadDirect(modName, rel.download_url, rel.file_name, rel.sha1);
  } catch (e) { alert(t("err_generic", e)); }
}

async function downloadRelease(modName, downloadUrl, fileName, sha1) {
  await startDownload(modName, downloadUrl, fileName, sha1);
}

async function downloadDirect(modName, downloadUrl, fileName, sha1) {
  if (!state.credentials.username) {
    delete state.downloading[modName]; updateDownloadUI(modName);
    alert(t("err_no_credentials")); switchView("settings"); return;
  }
  state.downloading[modName] = { percent: 0, status: "downloading" };
  updateDownloadUI(modName);
  try {
    const path = await invoke("download_mod", {
      params: { mod_name: modName, download_url: downloadUrl, file_name: fileName, expected_sha1: sha1 || null },
    });
    state.downloading[modName] = { percent: 100, status: "done" };
    updateDownloadUI(modName);
    setTimeout(() => showToast(t("downloaded_toast", fileName), path), 300);
  } catch (err) {
    delete state.downloading[modName]; updateDownloadUI(modName);
    alert(t("err_download", err));
  }
}

async function startDownload(modName, downloadUrl, fileName, sha1) {
  state.downloading[modName] = { percent: 0, status: "downloading" };
  updateDownloadUI(modName);

  if (state.steamMethod === "steam") {
    if (!state.steamcmd.installed) {
      delete state.downloading[modName]; updateDownloadUI(modName);
      alert(t("err_no_steamcmd")); switchView("settings"); return;
    }
    await downloadViaSteamWorkshop(modName, downloadUrl, fileName);
    return;
  }

  if (!state.credentials.username) {
    delete state.downloading[modName]; updateDownloadUI(modName);
    alert(t("err_no_credentials")); switchView("settings"); return;
  }

  try {
    const path = await invoke("download_mod", {
      params: { mod_name: modName, download_url: downloadUrl, file_name: fileName, expected_sha1: sha1 || null },
    });
    state.downloading[modName] = { percent: 100, status: "done" };
    updateDownloadUI(modName);
    setTimeout(() => showToast(t("downloaded_toast", fileName), path), 300);
  } catch (err) {
    delete state.downloading[modName]; updateDownloadUI(modName);
    alert(t("err_download", err));
  }
}

async function downloadViaSteamWorkshop(modName, downloadUrl, fileName) {
  state.downloading[modName] = { percent: 5, status: "downloading", message: t("steam_searching") };
  updateDownloadUI(modName);

  // Try automatic search first; on failure ask the user to enter ID manually
  let workshopId = null;
  try {
    const workshopItems = await invoke("steam_search_workshop", { modName });
    if (workshopItems && workshopItems.length === 1) {
      workshopId = workshopItems[0].workshop_id;
    } else if (workshopItems && workshopItems.length > 1) {
      workshopId = await showWorkshopPicker(modName, workshopItems);
    }
  } catch (_) {
    // Automatic search failed — fall through to manual input
  }

  if (!workshopId) {
    workshopId = await showWorkshopIdInput(modName);
  }

  if (!workshopId) {
    delete state.downloading[modName]; updateDownloadUI(modName);
    return;
  }

  state.downloading[modName] = { percent: 15, status: "downloading", message: t("steam_found_id", workshopId) };
  updateDownloadUI(modName);

  try {
    await invoke("steamcmd_download", {
      params: {
        mod_name: modName,
        workshop_id: workshopId,
        download_path: state.downloadPath,
      },
    });
  } catch (err) {
    delete state.downloading[modName]; updateDownloadUI(modName);
    alert(t("err_steamcmd", err));
  }
}

function showWorkshopIdInput(modName) {
  return new Promise((resolve) => {
    const existing = document.getElementById("workshop-picker-overlay");
    if (existing) existing.remove();

    const searchUrl = `https://steamcommunity.com/workshop/browse/?appid=427520&searchtext=${encodeURIComponent(modName)}&browsesort=textsearch&section=readytouseitems`;

    const overlay = document.createElement("div");
    overlay.id = "workshop-picker-overlay";
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-box workshop-picker">
        <button class="modal-close" id="wp-cancel">×</button>
        <h3>${t("steam_manual_title", escapeHtml(modName))}</h3>
        <p class="settings-hint">${t("steam_manual_hint")}</p>
        <a class="workshop-open-link" href="#" id="wp-open-browser">
          🔗 ${t("steam_manual_open")}
        </a>
        <div class="form-group" style="margin-top:14px">
          <label>${t("steam_manual_label")}</label>
          <input type="text" id="wp-id-input" class="text-input"
            placeholder="2688049656" autocomplete="off" />
          <small class="field-hint">${t("steam_manual_example")}</small>
        </div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn-primary" id="wp-confirm">${t("steam_manual_confirm")}</button>
          <button class="btn-secondary" id="wp-skip">${t("steam_manual_skip")}</button>
        </div>
      </div>`;

    document.body.appendChild(overlay);

    const input = overlay.querySelector("#wp-id-input");
    input.focus();

    overlay.querySelector("#wp-open-browser").addEventListener("click", (e) => {
      e.preventDefault();
      shellOpen(searchUrl).catch(console.error);
    });

    const confirm = () => {
      const val = input.value.trim();
      if (!/^\d+$/.test(val)) {
        input.style.borderColor = "var(--red, #e74c3c)";
        input.placeholder = t("steam_manual_invalid");
        input.focus();
        return;
      }
      overlay.remove();
      resolve(val);
    };

    overlay.querySelector("#wp-confirm").addEventListener("click", confirm);
    overlay.querySelector("#wp-cancel").addEventListener("click", () => { overlay.remove(); resolve(null); });
    overlay.querySelector("#wp-skip").addEventListener("click", () => { overlay.remove(); resolve(null); });
    overlay.addEventListener("click", (e) => { if (e.target === overlay) { overlay.remove(); resolve(null); } });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") confirm(); });
  });
}

function showWorkshopPicker(modName, items) {
  return new Promise((resolve) => {
    const existing = document.getElementById("workshop-picker-overlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "workshop-picker-overlay";
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-box workshop-picker">
        <button class="modal-close" id="wp-cancel">×</button>
        <h3>${t("steam_pick_title", escapeHtml(modName))}</h3>
        <p class="settings-hint">${t("steam_pick_hint")}</p>
        <div class="workshop-list">
          ${items.map((item, i) => `
            <button class="workshop-item" data-idx="${i}">
              <span class="workshop-item-title">${escapeHtml(item.title)}</span>
              <span class="workshop-item-id">ID: ${escapeHtml(item.workshop_id)}</span>
              <a class="workshop-item-link" href="#" data-action="open-external"
                data-val="${escapeAttr(item.url)}" onclick="event.stopPropagation()">↗ Workshop</a>
            </button>
          `).join("")}
        </div>
      </div>`;

    document.body.appendChild(overlay);

    overlay.querySelector("#wp-cancel").addEventListener("click", () => {
      overlay.remove(); resolve(null);
    });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) { overlay.remove(); resolve(null); }
    });
    overlay.querySelectorAll(".workshop-item").forEach(btn => {
      btn.addEventListener("click", (e) => {
        if (e.target.dataset.action === "open-external") return;
        const idx = parseInt(btn.dataset.idx);
        overlay.remove();
        resolve(items[idx].workshop_id);
      });
    });
    // Handle external links inside picker
    overlay.querySelectorAll("[data-action='open-external']").forEach(a => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        shellOpen(a.dataset.val).catch(console.error);
      });
    });
  });
}

function updateDownloadUI(modName) {
  const dl = state.downloading[modName];
  if (state.selectedMod?.name === modName) {
    const box = document.getElementById("modal-box");
    if (box) box.innerHTML = renderModModal(state.selectedMod);
  }
  const grid = document.getElementById("mods-grid");
  if (!grid) return;
  grid.querySelectorAll("[data-action='quick-download']").forEach(btn => {
    if (btn.dataset.val !== modName) return;
    if (!dl) { btn.textContent = "↓"; btn.className = "btn-download"; return; }
    btn.className = `btn-download ${dl.status==="done"?"done":""} ${dl.status==="downloading"?"downloading":""}`;
    btn.innerHTML = dl.status === "downloading"
      ? `<span class="dl-progress">${Math.round(dl.percent)}%</span>`
      : dl.status === "done" ? "✓" : "↓";
    const card = btn.closest(".mod-card");
    if (!card) return;
    let pb = card.querySelector(".progress-bar");
    if (dl.status === "downloading") {
      if (!pb) { pb = document.createElement("div"); pb.className = "progress-bar";
        pb.innerHTML = `<div class="progress-fill"></div>`; card.querySelector(".mod-body").appendChild(pb); }
      pb.querySelector(".progress-fill").style.width = `${dl.percent}%`;
    } else if (pb) pb.remove();
  });
}

async function saveCredentials() {
  const username = document.getElementById("creds-username")?.value.trim() || "";
  const token = document.getElementById("creds-token")?.value.trim() || "";
  try {
    await invoke("set_credentials", { creds: { username, token } });
    state.credentials = { username, token };
    showToast(t("saved_credentials")); renderApp();
  } catch (e) { alert(t("err_generic", e)); }
}

function toggleTokenVisibility() {
  const inp = document.getElementById("creds-token");
  if (inp) inp.type = inp.type === "password" ? "text" : "password";
}

async function savePath() {
  const path = document.getElementById("download-path")?.value.trim() || "";
  try { await invoke("set_download_path", { path }); state.downloadPath = path; showToast(t("saved_path")); }
  catch (e) { alert(t("err_generic", e)); }
}

async function resetPath() {
  try {
    await invoke("reset_download_path");
    state.downloadPath = await invoke("get_download_path");
    const inp = document.getElementById("download-path");
    if (inp) inp.value = state.downloadPath;
    showToast(t("reset_path_ok"));
  } catch (e) { alert(t("err_generic", e)); }
}

async function browsePath() {
  try {
    const selected = await dialogOpen({ directory: true, multiple: false });
    if (selected) { const inp = document.getElementById("download-path"); if (inp) inp.value = selected; }
  } catch (e) { console.error(e); }
}

async function openDownloadFolder() {
  const path = document.getElementById("download-path")?.value || state.downloadPath;
  try { await invoke("open_folder", { path }); } catch (e) { alert(t("err_generic", e)); }
}

function setDownloadMethod(method) { state.steamMethod = method; renderApp(); }

async function installSteamCmd() {
  const btn = document.getElementById("install-steamcmd-btn");
  if (btn) { btn.disabled = true; btn.textContent = t("steamcmd_installing"); }
  try {
    const path = await invoke("steamcmd_install");
    state.steamcmd = { installed: true, path };
    showToast(t("steamcmd_ok")); renderApp();
  } catch (e) { alert(t("err_install_steamcmd", e)); renderApp(); }
}



// ── Fetch ──────────────────────────────────────────────────────────────────
async function fetchMods() {
  state.loading = true;
  const grid = document.getElementById("mods-grid");
  if (grid) grid.innerHTML = renderSkeleton();
  try {
    const result = await invoke("search_mods", {
      params: {
        query: state.query || null, page: state.page, page_size: state.pageSize,
        sort: state.sort, category: state.category !== "all" ? state.category : null,
        tag: state.tag || null,
        version: state.version || null,
      },
    });
    state.totalPages = result.pagination.page_count;
    state.totalCount = result.pagination.count;
    state.loading = false;
    const countEl = document.getElementById("result-count");
    if (countEl) countEl.textContent = t("mods_count", result.pagination.count);
    const modsToRender = await translateMods(result.results);
    if (grid) grid.innerHTML = renderModCards(modsToRender);
    renderPagination();
    loadThumbnails(result.results.map(m => m.name));
  } catch (e) {
    state.loading = false;
    if (grid) grid.innerHTML = `
      <div class="error-state">
        <p>${t("err_generic", String(e))}</p>
        <button class="btn-secondary" data-action="retry-fetch">${t("error_retry")}</button>
      </div>`;
  }
}

// ── Thumbnails ─────────────────────────────────────────────────────────────
async function loadThumbnails(names) {
  if (!names.length) return;
  try {
    const map = await invoke("get_thumbnails", { names });
    const grid = document.getElementById("mods-grid");
    if (!grid) return;
    for (const [name, thumb] of Object.entries(map)) {
      if (!thumb) continue;
      const url = thumb.startsWith("http") ? thumb : `${ASSETS_BASE}${thumb}`;
      const card = grid.querySelector(`[data-action="open-mod"][data-val="${CSS.escape(name)}"]`);
      if (!card) continue;
      const fallback = card.querySelector(".thumb-fallback");
      const existing = card.querySelector("img");
      if (existing) {
        existing.src = url;
      } else if (fallback) {
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        img.loading = "lazy";
        img.onerror = function() { this.style.display = "none"; fallback.style.display = "flex"; };
        fallback.style.display = "none";
        fallback.parentNode.insertBefore(img, fallback);
      }
    }
  } catch (e) {
    console.warn("Failed to load thumbnails:", e);
  }
}

// ── Translation ────────────────────────────────────────────────────────────
async function translateMods(mods) {
  const lang = getLang();
  if (lang === "en") return mods;

  const textsToTranslate = [];
  const indices = [];

  for (let i = 0; i < mods.length; i++) {
    const summary = mods[i].summary || "";
    if (!summary) continue;
    const cacheKey = `${summary}|${lang}`;
    if (!state.translationCache[cacheKey]) {
      textsToTranslate.push(summary);
      indices.push(i);
    }
  }

  if (textsToTranslate.length > 0) {
    try {
      const translated = await invoke("translate_texts", {
        texts: textsToTranslate,
        targetLang: lang,
      });
      for (let j = 0; j < indices.length; j++) {
        const i = indices[j];
        const cacheKey = `${mods[i].summary}|${lang}`;
        state.translationCache[cacheKey] = translated[j] || mods[i].summary;
      }
    } catch (e) {
      console.warn("Translation error:", e);
    }
  }

  return mods.map(mod => {
    if (!mod.summary) return mod;
    const cacheKey = `${mod.summary}|${lang}`;
    const cached = state.translationCache[cacheKey];
    return cached ? { ...mod, summary: cached } : mod;
  });
}

async function translateModDetail(mod) {
  const lang = getLang();
  if (lang === "en") return mod;

  const texts = [mod.summary || "", mod.description || ""].filter(t => t.length > 0);
  const keys = ["summary", "description"].filter(k => mod[k]);

  if (texts.length === 0) return mod;

  // Check cache
  const cached = keys.map(k => {
    const cacheKey = `${mod[k]}|${lang}`;
    return state.translationCache[cacheKey];
  });

  if (cached.every(Boolean)) {
    const result = { ...mod };
    keys.forEach((k, i) => { result[k] = cached[i]; });
    return result;
  }

  const uncachedTexts = [];
  const uncachedKeys = [];
  keys.forEach((k, i) => {
    if (!cached[i]) {
      uncachedTexts.push(mod[k]);
      uncachedKeys.push(k);
    }
  });

  try {
    const translated = await invoke("translate_texts", {
      texts: uncachedTexts,
      targetLang: lang,
    });
    uncachedKeys.forEach((k, i) => {
      const cacheKey = `${mod[k]}|${lang}`;
      state.translationCache[cacheKey] = translated[i] || mod[k];
    });
  } catch (e) {
    console.warn("Translation error:", e);
    return mod;
  }

  const result = { ...mod };
  keys.forEach(k => {
    const cacheKey = `${mod[k]}|${lang}`;
    if (state.translationCache[cacheKey]) result[k] = state.translationCache[cacheKey];
  });
  return result;
}

// ── Toast ──────────────────────────────────────────────────────────────────
function showToast(message, subtitle = "") {
  let toast = document.getElementById("toast");
  if (!toast) { toast = document.createElement("div"); toast.id = "toast"; document.body.appendChild(toast); }
  toast.innerHTML = `<strong>${escapeHtml(message)}</strong>${subtitle ? `<br><small>${escapeHtml(subtitle)}</small>` : ""}`;
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove("show"), 4000);
}

// ── Utils ──────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  return String(str ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function escapeAttr(str) { return String(str ?? "").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }
function truncate(str, len) { return str.length > len ? str.slice(0,len)+"…" : str; }
function formatNumber(n) {
  if (n >= 1_000_000) return (n/1_000_000).toFixed(1)+"M";
  if (n >= 1_000) return (n/1_000).toFixed(1)+"K";
  return String(n);
}
function formatDate(iso) {
  try { return new Date(iso).toLocaleDateString(getLang() === "ru" ? "ru-RU" : "en-US",
    {year:"numeric",month:"short",day:"numeric"}); }
  catch { return iso?.slice(0,10) || ""; }
}
function formatDescription(text) {
  return escapeHtml(text).replace(/\n\n/g,"</p><p>").replace(/\n/g,"<br>");
}

init();
