import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as shellOpen } from "@tauri-apps/plugin-shell";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { t, setLang, getLang, getAvailableLangs } from "./i18n.js";
import "./style.css";

// Factorio built-in DLC/content — not downloadable mods
const BUILTIN_CONTENT = new Set(["base", "core", "space-age", "elevated-rails", "quality", "recycler"]);

// Parse a Factorio dependency string → { name, reqVer, isOptional, isIncompat } or null
// Handles: "base >= 1.1", "? alien-biomes >= 0.6", "! bad-mod", "(?) Krastorio2", "~ optional", "+ required"
function parseDep(str) {
  const s = str.trim();
  if (!s) return null;
  const isIncompat  = s.startsWith("!");
  const isOptional  = !isIncompat && (
    s.startsWith("?") || s.startsWith("(?)") || s.startsWith("~ ") || s.startsWith("~\t") || s.startsWith("+ ")
  );
  // Strip leading sigil block: (?) | ! | ? | ~ | + then whitespace
  const stripped = s
    .replace(/^\(\?\)\s*/, "")   // (?) first — has parentheses
    .replace(/^[!?~+]\s*/, "")   // single-char sigils
    .trim();
  const nameMatch = stripped.match(/^([^\s>=<!]+)/);
  if (!nameMatch) return null;
  const name = nameMatch[1];
  if (!name) return null;
  const reqVerMatch = stripped.match(/>=\s*(\S+)/);
  return { name, reqVer: reqVerMatch ? reqVerMatch[1] : null, isOptional, isIncompat };
}

// ── State ──────────────────────────────────────────────────────────────────
const state = {
  page: 1, pageSize: 20, query: "", sort: "most_downloads",
  category: "all", tag: "", version: "", totalPages: 1, totalCount: 0,
  loading: false,
  // Key format: "modName" for quick-download, "modName::version" for release buttons
  downloading: {},
  selectedMod: null,
  view: "browse", downloadPath: "",
  credentials: { username: "", token: "" },
  loginTab: "password",
  categories: [],
  tags: [],
  versions: [],
  translationCache: {},
  modDescTranslated: false,   // is current modal description translated
  modDescTranslating: false,  // translation in progress
  galleryIndex: 0,
  installedMods: [],
  installedLoading: false,
  installedError: null,
  // Dependency tree view
  depsView: null,       // { modName, modTitle, tree: DepTreeEntry[], loading, error }
  // Bulk deps check result
  missingDepsSummary: null,  // null | { count, deps: [{name,url,file,sha1,version}] }
  // App update
  updateInfo: null,     // null | AppUpdateInfo
  // Mod profile
  profileImportText: "",
  profileDiff: null,    // null | { to_download, to_update, up_to_date }
  profileDiffError: null,
  profileDiffLoading: false,
};

const ASSETS_BASE = "https://assets-mod.factorio.com";

// ── Init ───────────────────────────────────────────────────────────────────
async function init() {
  await loadSettings();
  await Promise.all([loadCategories(), loadTags(), loadVersions()]);
  // Load installed mods silently at startup so cards can show ✓ badges
  invoke("scan_installed_mods").then(list => { state.installedMods = list; }).catch(() => {});
  renderApp();
  bindEvents();
  await fetchMods();

  await listen("download-progress", (event) => {
    const { mod_name, version, percent, status } = event.payload;
    // Update both the mod-level key and the versioned key
    state.downloading[mod_name] = { percent, status, version };
    if (version) state.downloading[`${mod_name}::${version}`] = { percent, status };
    updateDownloadUI(mod_name);
  });

  // Check for app updates silently in background
  checkAppUpdate();
}

async function loadSettings() {
  try {
    state.downloadPath = await invoke("get_download_path");
    state.credentials = await invoke("get_credentials");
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
  } catch (e) { state.tags = []; }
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
  if (e.target.id === "profile-import-input") {
    state.profileImportText = e.target.value;
    state.profileDiff = null;
    state.profileDiffError = null;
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
    case "download-release": downloadRelease(el.dataset.name, el.dataset.url, el.dataset.file, el.dataset.sha1, el.dataset.version); break;
    case "close-modal":      closeModal(); break;
    case "modal-backdrop":   if (e.target === el) closeModal(); break;
    case "translate-mod-desc": translateCurrentModDesc(); break;
    case "gallery-prev":     galleryNav(-1); break;
    case "gallery-next":     galleryNav(1); break;
    case "gallery-thumb":    galleryGoTo(parseInt(val)); break;
    case "set-login-tab":    state.loginTab = val; renderApp(); break;
    case "login-factorio":   loginFactorio(); break;
    case "logout-factorio":  logoutFactorio(); break;
    case "save-credentials": saveCredentials(); break;
    case "toggle-token":     toggleTokenVisibility(); break;
    case "save-path":        savePath(); break;
    case "browse-path":      browsePath(); break;
    case "open-folder":      openDownloadFolder(); break;
    case "reset-path":       resetPath(); break;
    case "open-external":    shellOpen(val).catch(console.error); break;
    case "set-lang":         changeLang(val); break;
    case "retry-fetch":      fetchMods(); break;
    case "refresh-installed": loadInstalledMods(); break;
    case "open-deps":        e.stopPropagation(); openDepsView(val, el.dataset.title || val); break;
    case "back-from-deps":   closeDepsView(); break;
    case "download-missing-deps": downloadMissingFromTree(); break;
    case "download-dep-item": downloadDepItem(el.dataset.name, el.dataset.url, el.dataset.file, el.dataset.sha1, el.dataset.version); break;
    case "check-all-deps":   checkAllInstalledDeps(); break;
    case "bulk-download-all-deps": bulkDownloadAllMissingDeps(); break;
    case "delete-mod":       e.stopPropagation(); deleteMod(el.dataset.name, el.dataset.file, el.dataset.title); break;
    // Update
    case "update-dismiss":   state.updateInfo = null; renderApp(); break;
    case "update-open":      shellOpen(val).catch(console.error); break;
    // Profile
    case "profile-copy":     copyProfileJson(); break;
    case "profile-analyze":  analyzeProfile(); break;
    case "profile-clear":    clearProfileImport(); break;
    case "profile-download-all": profileDownloadAll(); break;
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
          <button class="nav-btn ${state.view === "installed" || state.view === "deps" ? "active" : ""}" data-action="nav" data-val="installed">${t("nav_installed")}</button>
          <button class="nav-btn ${state.view === "profile" ? "active" : ""}" data-action="nav" data-val="profile">${t("nav_profile")}</button>
          <button class="nav-btn ${state.view === "settings" ? "active" : ""}" data-action="nav" data-val="settings">${t("nav_settings")}</button>
        </nav>
        <div class="topbar-right">
          ${state.updateInfo?.has_update ? `
            <button class="update-badge" data-action="update-open" data-val="${escapeAttr(state.updateInfo.release_url)}"
              title="${escapeHtml(t("update_available_desc", state.updateInfo.latest_version))}">
              ↑ v${escapeHtml(state.updateInfo.latest_version)}
            </button>` : ""}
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
      ${state.updateInfo?.has_update ? renderUpdateBanner() : ""}
      <main class="main-content" id="main-content">
        ${state.view === "browse" ? renderBrowseView()
          : state.view === "installed" ? renderInstalledView()
          : state.view === "deps" ? renderDepsView()
          : state.view === "profile" ? renderProfileView()
          : renderSettingsView()}
      </main>
    </div>
    <div id="mod-modal" class="modal-overlay hidden" data-action="modal-backdrop">
      <div class="modal-box" id="modal-box"></div>
    </div>
  `;
}

function renderUpdateBanner() {
  const info = state.updateInfo;
  return `
    <div class="update-banner">
      <span class="update-banner-icon">↑</span>
      <span class="update-banner-text">
        ${escapeHtml(t("update_available_desc", info.latest_version))}
        <span class="update-banner-current">(${escapeHtml(t("update_current", info.current_version))})</span>
      </span>
      <div class="update-banner-actions">
        <button class="btn-primary btn-sm" data-action="update-open" data-val="${escapeAttr(info.release_url)}">
          ${t("update_download_btn")}
        </button>
        <button class="btn-secondary btn-sm" data-action="update-dismiss">${t("update_skip_btn")}</button>
      </div>
    </div>`;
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
  const loggedIn = !!state.credentials.username;
  return `
    <div class="settings-view">
      <h2>${t("settings_title")}</h2>

      <div class="settings-card">
        <h3>${t("factorio_account")}</h3>

        ${loggedIn ? `
          <div class="login-status ok">
            <span>✓ ${t("logged_in_as")} <strong>${escapeHtml(state.credentials.username)}</strong></span>
            <button class="btn-secondary btn-sm" data-action="logout-factorio">${t("logout")}</button>
          </div>
        ` : `
          <p class="settings-hint">${t("factorio_hint_free")}</p>
        `}

        <div class="login-tabs">
          <button class="login-tab ${state.loginTab !== "token" ? "active" : ""}"
            data-action="set-login-tab" data-val="password">${t("login_tab_password")}</button>
          <button class="login-tab ${state.loginTab === "token" ? "active" : ""}"
            data-action="set-login-tab" data-val="token">${t("login_tab_token")}</button>
        </div>

        ${state.loginTab === "token" ? `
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
            <small class="field-hint">${t("token_hint")}</small>
          </div>
          <p class="settings-hint" style="margin-top:10px">
            ${t("token_where")}
            <a class="settings-link" href="#" data-action="open-external"
              data-val="https://factorio.com/profile">${t("token_profile_link")}</a>
          </p>
          <div class="btn-row">
            <button class="btn-primary" data-action="save-credentials">${t("save")}</button>
          </div>
        ` : `
          <div class="form-group">
            <label>${t("login_username_label")}</label>
            <input type="text" id="login-username" class="text-input"
              placeholder="${t("login_username_placeholder")}"
              value="${escapeHtml(state.credentials.username || "")}"
              autocomplete="username" />
          </div>
          <div class="form-group">
            <label>${t("login_password_label")}</label>
            <input type="password" id="login-password" class="text-input"
              placeholder="${t("login_password_placeholder")}"
              autocomplete="current-password" />
          </div>
          <div class="btn-row">
            <button class="btn-primary" id="btn-login" data-action="login-factorio">${t("login_btn")}</button>
            <a class="settings-link" href="#" data-action="open-external"
              data-val="https://factorio.com/signup">${t("login_register")}</a>
          </div>
          <div id="login-error" class="login-error hidden"></div>
        `}
      </div>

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

// ── Installed Mods View ────────────────────────────────────────────────────
function renderInstalledView() {
  if (state.installedLoading) {
    return `<div class="installed-view"><div class="modal-loading"><div class="spinner"></div></div></div>`;
  }
  if (state.installedError) {
    return `
      <div class="installed-view">
        <div class="error-state">
          <p>${t("installed_scan_error")}: ${escapeHtml(state.installedError)}</p>
          <button class="btn-secondary" data-action="refresh-installed">${t("installed_refresh")}</button>
        </div>
      </div>`;
  }
  const mods = state.installedMods;
  return `
    <div class="installed-view">
      <div class="installed-header">
        <h2>${t("installed_title")}</h2>
        <div class="installed-header-right">
          ${mods.length ? `<span class="installed-count">${t("installed_count", mods.length)}</span>` : ""}
          ${state.missingDepsSummary?.count > 0
            ? `<button class="btn-primary btn-sm" data-action="bulk-download-all-deps">
                 ⬇ ${t("bulk_download_missing", state.missingDepsSummary.count)}
               </button>`
            : state.missingDepsSummary?.count === 0
              ? `<span class="deps-all-ok" style="font-size:0.8rem">✓ ${t("deps_all_ok")}</span>`
              : mods.length
                ? `<button class="btn-secondary btn-sm" data-action="check-all-deps">${t("check_all_deps")}</button>`
                : ""}
          <button class="btn-secondary btn-sm" data-action="refresh-installed">${t("installed_refresh")}</button>
        </div>
      </div>
      ${!mods.length ? `
        <div class="empty-state">
          <div class="empty-icon">📦</div>
          <p>${t("installed_empty")}</p>
          <small>${t("installed_empty_hint")}</small>
        </div>` : `
        <div class="installed-table-wrap">
          <table class="installed-table">
            <thead>
              <tr>
                <th>${t("installed_col_name")}</th>
                <th>${t("installed_col_version")}</th>
                <th>${t("installed_col_factorio")}</th>
                <th>${t("installed_col_author")}</th>
                <th>${t("installed_col_size")}</th>
                <th>${t("installed_deps")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${mods.map(mod => {
                const hasDeps = (mod.dependencies || []).some(d => {
                  const p = parseDep(d);
                  return p && !p.isIncompat && !BUILTIN_CONTENT.has(p.name);
                });
                return `
                <tr class="installed-row">
                  <td class="installed-name">
                    <span class="installed-title">${escapeHtml(mod.title || mod.name)}</span>
                    <span class="installed-name-id">${escapeHtml(mod.name)}</span>
                  </td>
                  <td><span class="installed-ver">${escapeHtml(mod.version)}</span></td>
                  <td>${mod.factorio_version ? `<span class="version-badge small">${escapeHtml(mod.factorio_version)}</span>` : "—"}</td>
                  <td>${escapeHtml(mod.author || "—")}</td>
                  <td class="installed-size">${formatBytes(mod.file_size)}</td>
                  <td>${renderDepsBadges(mod.dependencies)}</td>
                  <td class="installed-actions">
                    ${hasDeps
                      ? `<button class="btn-secondary btn-sm" data-action="open-deps" data-val="${escapeAttr(mod.name)}" data-title="${escapeAttr(mod.title || mod.name)}">${t("view_deps")}</button>`
                      : ""}
                    <button class="btn-delete btn-sm" data-action="delete-mod"
                      data-name="${escapeAttr(mod.name)}"
                      data-file="${escapeAttr(mod.file_name)}"
                      data-title="${escapeAttr(mod.title || mod.name)}"
                      title="${t("delete_mod")}">🗑</button>
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>`}
    </div>`;
}

// ── Dependency Tree View ───────────────────────────────────────────────────
function renderDepsView() {
  const dv = state.depsView;
  if (!dv) return `<div class="deps-page"><div class="modal-loading"><div class="spinner"></div></div></div>`;

  const headerHtml = (extra = "") => `
    <div class="deps-page-header">
      <div class="deps-page-header-inner">
        <button class="btn-secondary btn-sm" data-action="back-from-deps">← ${t("back")}</button>
        <div class="deps-page-title-wrap">
          <h2>${t("deps_page_title")} <span class="deps-mod-name">${escapeHtml(dv.modTitle)}</span></h2>
          ${extra}
        </div>
      </div>
    </div>`;

  if (dv.loading) {
    return `
      <div class="deps-page">
        ${headerHtml(`<span class="deps-no-deps">${t("deps_loading")}</span>`)}
        <div class="modal-loading" style="flex:1"><div class="spinner"></div></div>
      </div>`;
  }

  if (dv.error) {
    return `
      <div class="deps-page">
        ${headerHtml()}
        <div class="error-state" style="flex:1"><p>${escapeHtml(dv.error)}</p></div>
      </div>`;
  }

  const tree = dv.tree || [];
  const allMissing = collectMissingDeps(tree);

  return `
    <div class="deps-page">
      <div class="deps-page-header">
        <div class="deps-page-header-inner">
          <button class="btn-secondary btn-sm" data-action="back-from-deps">← ${t("back")}</button>
          <div class="deps-page-title-wrap">
            <h2>${t("deps_page_title")} <span class="deps-mod-name">${escapeHtml(dv.modTitle)}</span></h2>
            ${tree.length === 0
              ? `<span class="deps-no-deps">${t("deps_none")}</span>`
              : `<span class="deps-summary">${t("deps_total", tree.length)}${allMissing.length > 0
                  ? ` · <span class="deps-missing-count">${t("deps_missing_count", allMissing.length)}</span>`
                  : ` · <span class="deps-all-ok">✓ ${t("deps_all_ok")}</span>`}</span>`}
          </div>
          ${allMissing.length > 0
            ? `<button class="btn-primary deps-download-all" data-action="download-missing-deps">
                 ⬇ ${t("deps_download_missing", allMissing.length)}
               </button>`
            : ""}
        </div>
      </div>
      ${tree.length === 0
        ? `<div class="empty-state" style="flex:1"><div class="empty-icon">✓</div><p>${t("deps_none")}</p></div>`
        : `<div class="deps-tree">${renderDepTree(tree)}</div>`}
    </div>`;
}

function collectMissingDeps(entries) {
  const seen = new Set();
  const result = [];
  function walk(list) {
    for (const e of list) {
      const isInstalled = e.installed || state.installedMods.some(m => m.name === e.name);
      if (!e.is_optional && !isInstalled && !seen.has(e.name) && e.download_url) {
        seen.add(e.name);
        result.push(e);
      }
      if (e.children?.length) walk(e.children);
    }
  }
  walk(entries);
  return result;
}

function renderDepTree(entries) {
  return entries.map(e => {
    const dl = state.downloading[e.name];
    const isDownloading = dl?.status === "downloading";
    const isDone = dl?.status === "done";

    const installedEntry = state.installedMods.find(m => m.name === e.name);
    const isInstalled = e.installed || !!installedEntry || isDone;
    const installedVersion = e.installed_version || installedEntry?.version || "";

    let rowClass = "dep-row";
    if (isInstalled)      rowClass += " dep-row-ok";
    else if (e.is_optional) rowClass += " dep-row-opt";
    else                  rowClass += " dep-row-missing";

    const icon = isInstalled ? "✓" : e.is_optional ? "○" : "✗";

    let statusHtml = "";
    if (isInstalled) {
      statusHtml = `<span class="dep-status-ok">✓ v${escapeHtml(installedVersion)}</span>`;
    } else if (isDownloading) {
      statusHtml = `<span class="dep-status-dl">↓ ${Math.round(dl.percent)}%</span>`;
    } else if (e.latest_version) {
      statusHtml = `<span class="dep-status-ver">v${escapeHtml(e.latest_version)}</span>`;
    }

    let btnHtml = "";
    if (!isInstalled) {
      if (e.download_url) {
        btnHtml = `<button class="dep-dl-btn${isDownloading ? " dep-dl-btn-active" : ""}"
          data-action="download-dep-item"
          data-name="${escapeAttr(e.name)}"
          data-url="${escapeAttr(e.download_url)}"
          data-file="${escapeAttr(e.file_name || "")}"
          data-sha1="${escapeAttr(e.sha1 || "")}"
          data-version="${escapeAttr(e.latest_version || "")}">
          ${isDownloading ? `${Math.round(dl.percent)}%` : `↓ ${t("download")}`}
        </button>`;
      } else {
        btnHtml = `<button class="dep-dl-btn dep-dl-btn-na" disabled>↓ ${t("download")}</button>`;
      }
    }

    return `
      <div class="${rowClass}">
        <span class="dep-col-icon">${icon}</span>
        <span class="dep-col-name">${escapeHtml(e.name)}</span>
        <span class="dep-col-req">${e.required_version ? `≥ ${escapeHtml(e.required_version)}` : ""}</span>
        <span class="dep-col-tag">${e.is_optional ? `<span class="dep-tag-opt">${t("dep_optional_label")}</span>` : ""}</span>
        <span class="dep-col-status">${statusHtml}</span>
        <span class="dep-col-btn">${btnHtml}</span>
        ${isDownloading ? `<div class="dep-progress-bar"><div class="dep-progress-fill" style="width:${dl.percent}%"></div></div>` : ""}
      </div>`;
  }).join("");
}

async function openDepsView(modName, modTitle) {
  // Close modal if open
  closeModal();
  state.view = "deps";
  state.depsView = { modName, modTitle, tree: [], loading: true, error: null };
  renderApp();
  try {
    const tree = await invoke("get_mod_dependency_tree", { modName });
    state.depsView = { modName, modTitle, tree, loading: false, error: null };
  } catch (e) {
    state.depsView = { modName, modTitle, tree: [], loading: false, error: String(e) };
  }
  renderApp();
}

function closeDepsView() {
  state.view = "installed";
  state.depsView = null;
  renderApp();
}

// ── App Update ─────────────────────────────────────────────────────────────
async function checkAppUpdate() {
  try {
    const info = await invoke("check_app_update");
    if (info.has_update) {
      state.updateInfo = info;
      renderApp();
    }
  } catch (e) {
    console.warn("Update check failed:", e);
  }
}

// ── Profile View ───────────────────────────────────────────────────────────
function renderProfileView() {
  const mods = state.installedMods;

  // Build the exportable JSON
  const profileJson = JSON.stringify(
    mods.map(m => ({
      name: m.name,
      version: m.version,
      title: m.title || m.name,
      author: m.author || null,
      factorio_version: m.factorio_version || null,
    })),
    null, 2
  );

  const diff = state.profileDiff;
  const hasActions = diff && (diff.to_download.length > 0 || diff.to_update.length > 0);
  const totalActions = diff ? diff.to_download.length + diff.to_update.length : 0;

  return `
    <div class="profile-view">
      <div class="profile-columns">

        <!-- Export column -->
        <div class="profile-card">
          <div class="profile-card-header">
            <h2>${t("profile_title")}</h2>
            ${mods.length ? `<span class="installed-count">${t("profile_mods_count", mods.length)}</span>` : ""}
          </div>
          <p class="profile-hint">${t("profile_desc")}</p>
          ${!mods.length ? `
            <div class="empty-state">
              <div class="empty-icon">📋</div>
              <p>${t("profile_empty")}</p>
              <small>${t("profile_empty_hint")}</small>
            </div>` : `
            <div class="profile-json-wrap">
              <textarea class="profile-json-box" readonly spellcheck="false">${escapeHtml(profileJson)}</textarea>
            </div>
            <div class="btn-row">
              <button class="btn-primary" data-action="profile-copy" id="btn-profile-copy">
                ${t("profile_copy")}
              </button>
            </div>`}
        </div>

        <!-- Import column -->
        <div class="profile-card">
          <div class="profile-card-header">
            <h2>${t("profile_import_title")}</h2>
          </div>
          <div class="profile-import-wrap">
            <textarea
              id="profile-import-input"
              class="profile-import-box"
              placeholder="${t("profile_import_placeholder")}"
              spellcheck="false"
            >${escapeHtml(state.profileImportText)}</textarea>
          </div>
          <div class="btn-row">
            <button class="btn-primary" data-action="profile-analyze" ${state.profileDiffLoading ? "disabled" : ""}>
              ${state.profileDiffLoading ? "..." : t("profile_import_btn")}
            </button>
            ${state.profileImportText ? `<button class="btn-secondary" data-action="profile-clear">${t("profile_import_clear")}</button>` : ""}
          </div>

          ${state.profileDiffError ? `
            <div class="profile-diff-error">${escapeHtml(state.profileDiffError)}</div>` : ""}

          ${diff ? renderProfileDiff(diff) : ""}
        </div>
      </div>
    </div>`;
}

function renderProfileDiff(diff) {
  const totalActions = diff.to_download.length + diff.to_update.length;

  if (totalActions === 0) {
    return `<div class="profile-diff-ok">✓ ${t("profile_diff_empty")}</div>`;
  }

  return `
    <div class="profile-diff">
      ${diff.to_download.length ? `
        <div class="profile-diff-section">
          <div class="profile-diff-label missing">${t("profile_diff_to_download", diff.to_download.length)}</div>
          ${diff.to_download.map(item => `
            <div class="profile-diff-row">
              <span class="profile-diff-icon missing">✗</span>
              <span class="profile-diff-name">${escapeHtml(item.title || item.name)}</span>
              <span class="profile-diff-id">${escapeHtml(item.name)}</span>
              <span class="profile-diff-ver">v${escapeHtml(item.target_version)}</span>
            </div>`).join("")}
        </div>` : ""}

      ${diff.to_update.length ? `
        <div class="profile-diff-section">
          <div class="profile-diff-label update">${t("profile_diff_to_update", diff.to_update.length)}</div>
          ${diff.to_update.map(item => `
            <div class="profile-diff-row">
              <span class="profile-diff-icon update">↑</span>
              <span class="profile-diff-name">${escapeHtml(item.title || item.name)}</span>
              <span class="profile-diff-id">${escapeHtml(item.name)}</span>
              <span class="profile-diff-ver">${escapeHtml(t("profile_ver_arrow", item.installed_version || "?", item.target_version))}</span>
            </div>`).join("")}
        </div>` : ""}

      ${diff.up_to_date.length ? `
        <div class="profile-diff-uptodate">
          ${t("profile_diff_up_to_date", diff.up_to_date.length)}
        </div>` : ""}

      <div class="btn-row" style="margin-top:12px">
        <button class="btn-primary" data-action="profile-download-all">
          ${t("profile_download_all", totalActions)}
        </button>
      </div>
    </div>`;
}

async function copyProfileJson() {
  const mods = state.installedMods;
  const profileJson = JSON.stringify(
    mods.map(m => ({
      name: m.name,
      version: m.version,
      title: m.title || m.name,
      author: m.author || null,
      factorio_version: m.factorio_version || null,
    })),
    null, 2
  );
  try {
    await navigator.clipboard.writeText(profileJson);
    const btn = document.getElementById("btn-profile-copy");
    if (btn) {
      btn.textContent = t("profile_copied");
      setTimeout(() => { btn.textContent = t("profile_copy"); }, 2000);
    }
  } catch (e) {
    alert(t("err_generic", e));
  }
}

async function analyzeProfile() {
  const text = state.profileImportText.trim();
  if (!text) return;
  state.profileDiff = null;
  state.profileDiffError = null;
  state.profileDiffLoading = true;
  renderApp();

  let parsed;
  try {
    parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error("not an array");
  } catch (e) {
    state.profileDiffError = t("profile_import_error");
    state.profileDiffLoading = false;
    renderApp();
    return;
  }

  try {
    const diff = await invoke("import_mod_profile", { profile: parsed });
    state.profileDiff = diff;
  } catch (e) {
    state.profileDiffError = t("err_generic", String(e));
  }
  state.profileDiffLoading = false;
  renderApp();
}

function clearProfileImport() {
  state.profileImportText = "";
  state.profileDiff = null;
  state.profileDiffError = null;
  renderApp();
}

async function profileDownloadAll() {
  const diff = state.profileDiff;
  if (!diff) return;
  const all = [...diff.to_download, ...diff.to_update];
  if (!all.length) return;

  showToast(t("dep_downloading_deps", all.length));

  for (const item of all) {
    try {
      const mod = await invoke("get_mod_details", { name: item.name });
      // Find the specific target version if available, otherwise use latest
      const releases = mod.releases || (mod.latest_release ? [mod.latest_release] : []);
      const rel = releases.find(r => r.version === item.target_version)
        || mod.latest_release
        || releases[releases.length - 1];
      if (!rel) { showToast(t("dep_dep_failed", item.name, "no releases")); continue; }
      await startDownload(item.name, rel.download_url, rel.file_name, rel.sha1, rel.version);
    } catch (e) {
      showToast(t("dep_dep_failed", item.name, String(e)));
    }
  }

  // Refresh and re-analyze
  const list = await invoke("scan_installed_mods").catch(() => state.installedMods);
  state.installedMods = list;
  if (state.profileImportText) {
    await analyzeProfile();
  } else {
    state.profileDiff = null;
    renderApp();
  }
}

async function downloadMissingFromTree() {
  if (!state.depsView?.tree) return;
  const missing = collectMissingDeps(state.depsView.tree);
  if (!missing.length) return;
  showToast(t("dep_downloading_deps", missing.length));
  for (const dep of missing) {
    if (dep.download_url && dep.file_name) {
      await startDownload(dep.name, dep.download_url, dep.file_name, dep.sha1 || null, dep.latest_version || null);
      // Re-render to update checkmarks
      renderApp();
    }
  }
  // Refresh installed list
  invoke("scan_installed_mods").then(list => {
    state.installedMods = list;
    renderApp();
  }).catch(() => {});
}

async function downloadDepItem(name, downloadUrl, fileName, sha1, version) {
  await startDownload(name, downloadUrl, fileName, sha1 || null, version || null);
  // Update the deps view
  invoke("scan_installed_mods").then(list => {
    state.installedMods = list;
    if (state.view === "deps") renderApp();
  }).catch(() => {});
}

function renderDepsBadges(deps) {
  if (!deps?.length) return `<span class="deps-none">—</span>`;
  const filtered = deps.map(parseDep).filter(p => p && !p.isIncompat && !BUILTIN_CONTENT.has(p.name));
  if (!filtered.length) return `<span class="deps-none">—</span>`;
  return filtered.slice(0, 5).map(p => {
    const installed = state.installedMods.some(m => m.name === p.name);
    return `<span class="dep-badge ${installed ? "dep-ok" : "dep-missing"} ${p.isOptional ? "dep-opt" : ""}"
      title="${escapeHtml(p.name + (p.reqVer ? ' >= ' + p.reqVer : ''))}">${escapeHtml(p.name)}${installed ? " ✓" : " ✗"}</span>`;
  }).join("") + (filtered.length > 5 ? `<span class="dep-badge dep-more">+${filtered.length - 5}</span>` : "");
}

async function loadInstalledMods() {
  state.installedLoading = true;
  state.installedError = null;
  state.missingDepsSummary = null;
  renderApp();
  try {
    state.installedMods = await invoke("scan_installed_mods");
  } catch (e) {
    state.installedError = String(e);
  }
  state.installedLoading = false;
  renderApp();
}

// Collect all deps from all installed mods and find which are missing
async function checkAllInstalledDeps() {
  showToast(t("checking_all_deps"));
  const installedNames = new Set(state.installedMods.map(m => m.name));
  const seen = new Set([...installedNames, ...BUILTIN_CONTENT]);
  const missing = []; // { name, url, file, sha1, version }

  // Gather all unique dep names across installed mods
  const toFetch = new Map(); // name → { reqVer, isOpt }
  for (const mod of state.installedMods) {
    for (const depStr of (mod.dependencies || [])) {
      const p = parseDep(depStr);
      if (!p || p.isIncompat || BUILTIN_CONTENT.has(p.name)) continue;
      if (!installedNames.has(p.name) && !toFetch.has(p.name)) {
        toFetch.set(p.name, { reqVer: p.reqVer, isOpt: p.isOptional });
      }
    }
  }

  if (toFetch.size === 0) {
    state.missingDepsSummary = { count: 0, deps: [] };
    renderApp();
    return;
  }

  // Fetch release info for all missing in parallel (batches of 10)
  const names = [...toFetch.keys()];
  const batchSize = 10;
  for (let i = 0; i < names.length; i += batchSize) {
    const batch = names.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      batch.map(name => invoke("get_mod_details", { name }).then(mod => {
        const rel = mod.latest_release || (mod.releases?.length ? mod.releases[mod.releases.length - 1] : null);
        if (!rel) return null;
        const meta = toFetch.get(name);
        return { name, url: rel.download_url, file: rel.file_name, sha1: rel.sha1, version: rel.version, isOpt: meta?.isOpt };
      }))
    );
    for (const r of results) {
      if (r.status === "fulfilled" && r.value && !r.value.isOpt) {
        missing.push(r.value);
      }
    }
  }

  state.missingDepsSummary = { count: missing.length, deps: missing };
  renderApp();
  showToast(missing.length > 0 ? t("found_missing", missing.length) : `✓ ${t("deps_all_ok")}`);
}

async function bulkDownloadAllMissingDeps() {
  if (!state.missingDepsSummary?.deps?.length) return;
  const deps = state.missingDepsSummary.deps;
  showToast(t("dep_downloading_deps", deps.length));
  for (const dep of deps) {
    await startDownload(dep.name, dep.url, dep.file, dep.sha1 || null, dep.version || null);
  }
  // Refresh and re-check
  invoke("scan_installed_mods").then(list => {
    state.installedMods = list;
    state.missingDepsSummary = null;
    renderApp();
  }).catch(() => {});
}

// ── Delete Mod ─────────────────────────────────────────────────────────────
async function deleteMod(modName, fileName, modTitle) {
  // Collect the mod's own installed dependencies (candidates to delete together)
  const modEntry = state.installedMods.find(m => m.name === modName);
  const ownDeps = [];
  if (modEntry?.dependencies) {
    for (const depStr of modEntry.dependencies) {
      const p = parseDep(depStr);
      if (!p || p.isIncompat || BUILTIN_CONTENT.has(p.name)) continue;
      const installed = state.installedMods.find(m => m.name === p.name);
      if (installed) ownDeps.push({ name: p.name, file: installed.file_name, isOptional: p.isOptional });
    }
  }

  // Also find which other mods depend on this one (reverse deps)
  let reverseDeps = [];
  try {
    const result = await invoke("find_dependents", { modNames: [modName] });
    reverseDeps = result[modName] || [];
  } catch (e) { console.warn("find_dependents failed:", e); }

  const confirmed = await showDeleteConfirm(modTitle || modName, ownDeps, reverseDeps);
  if (!confirmed) return;

  // Build delete list: always delete the mod itself
  const toDelete = [{ name: modName, file: fileName }];

  if (confirmed === "with-deps") {
    // Delete own deps that are not needed by other installed mods
    for (const dep of ownDeps) {
      // Check if any OTHER installed mod (except modName) also requires this dep
      const neededByOther = state.installedMods.some(m => {
        if (m.name === modName) return false;
        return (m.dependencies || []).some(ds => {
          const p = parseDep(ds);
          return p && p.name === dep.name && !p.isIncompat;
        });
      });
      if (!neededByOther) toDelete.push(dep);
    }
    // Also delete mods that depend on this one (they'll be broken anyway)
    for (const depName of reverseDeps) {
      const found = state.installedMods.find(m => m.name === depName);
      if (found && !toDelete.find(d => d.name === depName)) {
        toDelete.push({ name: depName, file: found.file_name });
      }
    }
  }

  let failed = [];
  for (const item of toDelete) {
    try {
      await invoke("delete_mod", { fileName: item.file });
    } catch (e) {
      failed.push(item.name);
    }
  }

  if (failed.length) {
    showToast(t("delete_failed", failed.join(", ")));
  } else {
    showToast(t("deleted_toast", toDelete.length));
  }

  state.installedMods = await invoke("scan_installed_mods").catch(() => state.installedMods);
  state.missingDepsSummary = null;
  renderApp();
}

function showDeleteConfirm(modTitle, ownDeps, reverseDeps) {
  return new Promise(resolve => {
    document.getElementById("delete-modal")?.remove();

    const modal = document.createElement("div");
    modal.id = "delete-modal";
    modal.className = "modal-overlay";

    // Deps that are safe to delete with the mod (not needed by others)
    const safeToDelete = ownDeps.filter(dep => {
      return !state.installedMods.some(m => {
        const modEntry = state.installedMods.find(x => x.name === dep.name);
        if (!modEntry) return false;
        // already filtered in deleteMod, just show all own deps here
        return false;
      });
    });
    const allOwnDeps = ownDeps;
    const hasOwnDeps = allOwnDeps.length > 0;
    const hasRevDeps = reverseDeps.length > 0;
    const totalWithDeps = 1 + allOwnDeps.length + reverseDeps.length;

    modal.innerHTML = `
      <div class="modal-box del-modal-box">
        <h3 class="del-modal-title">🗑 ${t("delete_confirm_title")}</h3>
        <p class="del-modal-desc">${t("delete_confirm_desc", escapeHtml(modTitle))}</p>

        ${hasOwnDeps ? `
          <div class="del-section">
            <div class="del-section-label">Зависимости мода (будут удалены вместе):</div>
            <div class="del-dep-list">
              ${allOwnDeps.map(d => `
                <div class="del-dep-row">
                  <span class="del-dep-name">${escapeHtml(d.name)}</span>
                  ${d.isOptional ? `<span class="del-dep-tag">необязательная</span>` : ""}
                </div>`).join("")}
            </div>
          </div>` : ""}

        ${hasRevDeps ? `
          <div class="del-section del-section-warn">
            <div class="del-section-label warn">⚠ Эти моды зависят от удаляемого и перестанут работать:</div>
            <div class="del-dep-list">
              ${reverseDeps.map(d => `<div class="del-dep-row"><span class="del-dep-name">${escapeHtml(d)}</span></div>`).join("")}
            </div>
          </div>` : ""}

        <div class="del-modal-actions">
          <button class="btn-secondary" id="del-cancel">${t("dep_cancel")}</button>
          <button class="btn-delete-action" id="del-only">Удалить только этот мод</button>
          ${hasOwnDeps || hasRevDeps
            ? `<button class="btn-delete-action btn-delete-all" id="del-with-deps">
                Удалить всё (${totalWithDeps})
               </button>`
            : ""}
        </div>
      </div>`;

    document.body.appendChild(modal);
    modal.querySelector("#del-cancel").onclick = () => { modal.remove(); resolve(false); };
    modal.querySelector("#del-only").onclick   = () => { modal.remove(); resolve("only"); };
    modal.querySelector("#del-with-deps")?.addEventListener("click", () => { modal.remove(); resolve("with-deps"); });
    modal.addEventListener("click", e => { if (e.target === modal) { modal.remove(); resolve(false); } });
  });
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
  const isJustDone = dl?.status === "done";

  // Check if this mod (any version) is already installed
  const installedEntry = state.installedMods.find(m => m.name === mod.name);
  const isInstalled = !!installedEntry;

  // Latest available version vs installed version
  const latestVer = mod.latest_release?.version;
  const installedVer = installedEntry?.version;
  const hasUpdate = isInstalled && latestVer && installedVer && latestVer !== installedVer;

  // Button state: downloading → progress; just done → ✓; installed (same ver) → ✓ installed; else → ↓
  let btnClass = "btn-download";
  let btnContent = "↓";
  if (isDownloading) {
    btnClass += " downloading";
    btnContent = `<span class="dl-progress">${Math.round(dl.percent)}%</span>`;
  } else if (isJustDone || (isInstalled && !hasUpdate)) {
    btnClass += " done";
    btnContent = "✓";
  } else if (hasUpdate) {
    btnClass += " has-update";
    btnContent = "↑";
  }

  return `
    <div class="mod-card${isInstalled ? " mod-installed" : ""}" data-action="open-mod" data-val="${escapeAttr(mod.name)}">
      <div class="mod-thumb">
        ${thumb
          ? `<img src="${thumb}" alt="" loading="lazy"
               onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"/>
             <div class="thumb-fallback" style="display:none">⚙</div>`
          : `<div class="thumb-fallback">⚙</div>`}
        ${mod.latest_release?.info_json?.factorio_version
          ? `<span class="version-badge">${mod.latest_release.info_json.factorio_version}</span>` : ""}
        ${isInstalled ? `<span class="installed-badge" title="${t("installed_badge_tip", installedVer)}">${hasUpdate ? "↑" : "✓"}</span>` : ""}
      </div>
      <div class="mod-body">
        <div class="mod-title">${escapeHtml(mod.title)}</div>
        <div class="mod-owner">by ${escapeHtml(mod.owner)}</div>
        ${isInstalled ? `<div class="mod-installed-info">${hasUpdate
          ? t("installed_update_hint", installedVer, latestVer)
          : t("installed_hint", installedVer)}</div>` : ""}
        <div class="mod-summary">${escapeHtml(truncate(mod.summary || "", isInstalled ? 70 : 90))}</div>
        <div class="mod-footer">
          <span class="mod-downloads">↓ ${mod.downloads_count ? formatNumber(mod.downloads_count) : "—"}</span>
          ${mod.category ? `<span class="mod-category">${escapeHtml(mod.category)}</span>` : ""}
          <button class="${btnClass}" data-action="quick-download" data-val="${escapeAttr(mod.name)}"
            title="${hasUpdate ? t("btn_update_tip", latestVer) : isInstalled ? t("btn_installed_tip") : t("btn_download_tip")}">
            ${btnContent}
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
  state.modDescTranslated = false;
  state.modDescTranslating = false;
  state.galleryIndex = 0;
  box.innerHTML = `<div class="modal-loading"><div class="spinner"></div></div>`;
  try {
    const mod = await invoke("get_mod_details", { name });
    state.selectedMod = mod;
    box.innerHTML = renderModModal(mod);
  } catch (e) {
    box.innerHTML = `<div class="modal-error"><p>${t("err_generic", String(e))}</p>
      <button class="btn-secondary" data-action="close-modal">✕</button></div>`;
  }
}

function renderModModal(mod) {
  const releases = mod.releases || (mod.latest_release ? [mod.latest_release] : []);
  const latestRel = mod.latest_release || (releases.length ? releases[releases.length - 1] : null);
  const dl = state.downloading[mod.name];
  const isDownloadingLatest = dl?.status === "downloading";
  const isDoneLatest = dl?.status === "done";

  // ── Gallery images ────────────────────────────────────────────────────────
  const galleryImages = [];
  if (mod.images?.length) {
    for (const img of mod.images) {
      const src = img.url || img.id;
      if (src) {
        const full = src.startsWith("http") ? src : `${ASSETS_BASE}${src}`;
        const thumb = img.thumbnail
          ? (img.thumbnail.startsWith("http") ? img.thumbnail : `${ASSETS_BASE}${img.thumbnail}`)
          : full;
        galleryImages.push({ full, thumb });
      }
    }
  }
  // Fallback thumbnail if no gallery
  if (!galleryImages.length) {
    const rawThumb = mod.thumbnail || null;
    if (rawThumb) {
      const url = rawThumb.startsWith("http") ? rawThumb : `${ASSETS_BASE}${rawThumb}`;
      galleryImages.push({ full: url, thumb: url });
    }
  }
  const gi = Math.max(0, Math.min(state.galleryIndex || 0, galleryImages.length - 1));

  // ── Info table values ─────────────────────────────────────────────────────
  const createdAgo = mod.created_at ? timeAgo(mod.created_at) : (releases.length ? timeAgo(releases[0].released_at) : null);
  const latestAgo = latestRel ? timeAgo(latestRel.released_at) : null;
  const latestVer = latestRel?.version || null;
  const factorioVerRange = (() => {
    if (!releases.length) return null;
    const versions = releases.map(r => r.info_json?.factorio_version).filter(Boolean);
    if (!versions.length) return null;
    const first = versions[0];
    const last = versions[versions.length - 1];
    return first === last ? first : `${first} - ${last}`;
  })();
  const downloadsStr = mod.downloads_count ? `${formatNumber(mod.downloads_count)} ${t("modal_users")}` : null;

  // ── Description with translate button ─────────────────────────────────────
  const descHtml = mod.description ? formatDescriptionMd(mod.description) : "";
  const otherLang = getLang() === "ru" ? "EN" : "RU";
  const translateBtnLabel = state.modDescTranslating
    ? "..."
    : state.modDescTranslated
      ? (getLang() === "ru" ? "EN ↺" : "RU ↺")
      : (getLang() === "ru" ? "RU" : "RU");

  return `
    <div class="modal-content">
      <button class="modal-close" data-action="close-modal">×</button>

      <!-- Title + quick download -->
      <div class="modal-toprow">
        <div class="modal-title-block">
          <h2>${escapeHtml(mod.title)}</h2>
          <div class="modal-meta">
            <span>by <strong>${escapeHtml(mod.owner)}</strong></span>
            ${mod.downloads_count ? `<span class="modal-dl-count">↓ ${formatNumber(mod.downloads_count)}</span>` : ""}
            ${mod.category ? `<span class="modal-cat">${escapeHtml(mod.category)}</span>` : ""}
          </div>
          ${mod.tags?.length ? `<div class="modal-tags">${mod.tags.map(t2 => {
            const label = typeof t2 === "object" ? (t2.name || t2.id || JSON.stringify(t2)) : t2;
            return `<span class="tag">${escapeHtml(label)}</span>`;
          }).join("")}</div>` : ""}
        </div>
        ${latestRel ? `
          <div class="modal-quick-dl">
            <button class="btn-download-latest ${isDoneLatest?"done":""} ${isDownloadingLatest?"downloading":""}"
              data-action="quick-download" data-val="${escapeAttr(mod.name)}">
              ${isDownloadingLatest
                ? `↓ ${Math.round(dl.percent)}%`
                : isDoneLatest
                  ? `✓ ${t("downloaded")}`
                  : `↓ ${t("download")} v${escapeHtml(latestRel.version)}`}
            </button>
            <div class="modal-latest-label">${t("modal_latest_label")}</div>
          </div>` : ""}
      </div>

      <!-- Info table -->
      <div class="mod-info-table">
        <div class="mod-info-row">
          <span class="mod-info-key">${t("modal_owner")}</span>
          <span class="mod-info-val mod-info-link">${escapeHtml(mod.owner)}</span>
          ${createdAgo !== null ? `<span class="mod-info-key">${t("modal_created")}</span>
          <span class="mod-info-val">${createdAgo}</span>` : "<span></span><span></span>"}
        </div>
        <div class="mod-info-row">
          <span class="mod-info-key">${t("modal_source")}</span>
          <span class="mod-info-val">${mod.source_url
            ? `<a href="#" data-action="open-external" data-val="${escapeAttr(mod.source_url)}">${escapeHtml(mod.source_url)}</a>`
            : "N/A"}</span>
          ${latestVer !== null ? `<span class="mod-info-key">${t("modal_latest_version")}</span>
          <span class="mod-info-val">${escapeHtml(latestVer)}${latestAgo ? ` <span class="mod-info-ago">(${latestAgo})</span>` : ""}</span>` : "<span></span><span></span>"}
        </div>
        <div class="mod-info-row">
          <span class="mod-info-key">${t("modal_homepage")}</span>
          <span class="mod-info-val">${mod.homepage
            ? `<a href="#" data-action="open-external" data-val="${escapeAttr(mod.homepage)}">${escapeHtml(mod.homepage)}</a>`
            : "N/A"}</span>
          ${factorioVerRange !== null ? `<span class="mod-info-key">${t("modal_factorio_version")}</span>
          <span class="mod-info-val">${escapeHtml(factorioVerRange)}</span>` : "<span></span><span></span>"}
        </div>
        <div class="mod-info-row">
          <span class="mod-info-key">${t("modal_license")}</span>
          <span class="mod-info-val">${mod.license?.name || mod.license?.id
            ? (mod.license.url
                ? `<a href="#" data-action="open-external" data-val="${escapeAttr(mod.license.url)}">${escapeHtml(mod.license.name || mod.license.id)}</a>`
                : escapeHtml(mod.license.name || mod.license.id))
            : "N/A"}</span>
          ${downloadsStr !== null ? `<span class="mod-info-key">${t("modal_downloaded_by")}</span>
          <span class="mod-info-val">${downloadsStr}</span>` : "<span></span><span></span>"}
        </div>
      </div>

      <!-- Gallery -->
      ${galleryImages.length > 0 ? `
        <div class="mod-gallery">
          <div class="gallery-main">
            <img class="gallery-main-img" src="${galleryImages[gi].full}" alt=""
              onerror="this.src=''; this.style.display='none'"/>
            ${galleryImages.length > 1 ? `
              <button class="gallery-nav gallery-prev" data-action="gallery-prev">‹</button>
              <button class="gallery-nav gallery-next" data-action="gallery-next">›</button>
            ` : ""}
          </div>
          ${galleryImages.length > 1 ? `
            <div class="gallery-thumbs">
              ${galleryImages.map((img, i) => `
                <img class="gallery-thumb-item ${i === gi ? "active" : ""}"
                  src="${img.thumb}" alt=""
                  data-action="gallery-thumb" data-val="${i}"
                  onerror="this.style.display='none'"/>
              `).join("")}
            </div>
          ` : ""}
        </div>` : ""}

      <!-- Links row -->
      <div class="modal-links">
        <a class="modal-link" data-action="open-external" data-val="https://mods.factorio.com/mod/${escapeAttr(mod.name)}">${t("mod_page")}</a>
        ${mod.source_url ? `<a class="modal-link" data-action="open-external" data-val="${escapeAttr(mod.source_url)}">${t("source_code")}</a>` : ""}
        ${mod.homepage ? `<a class="modal-link" data-action="open-external" data-val="${escapeAttr(mod.homepage)}">${t("website")}</a>` : ""}
        <button class="modal-link modal-deps-btn" data-action="open-deps" data-val="${escapeAttr(mod.name)}" data-title="${escapeAttr(mod.title)}">⚙ ${t("view_deps")}</button>
      </div>

      <!-- Description -->
      ${descHtml ? `
        <div class="modal-desc-section">
          <div class="modal-desc-header">
            <span class="modal-desc-title">${t("modal_description_title")}</span>
            <button class="btn-translate-desc ${state.modDescTranslating ? "translating" : ""}"
              data-action="translate-mod-desc"
              ${state.modDescTranslating ? "disabled" : ""}>
              ${state.modDescTranslated
                ? `↺ ${t("modal_translate_original")}`
                : `🌐 ${t("modal_translate_to", getLang() === "ru" ? "RU" : "EN")}`}
            </button>
          </div>
          <div class="modal-description" id="modal-desc-content">${descHtml}</div>
        </div>` : ""}

      <!-- Versions -->
      <div class="modal-releases">
        <h3>${t("versions_title")}</h3>
        ${!releases.length ? `<p class="no-releases">${t("no_releases")}</p>` :
          releases.slice().reverse().map(rel => {
            const vKey = `${mod.name}::${rel.version}`;
            const rdl = state.downloading[vKey];
            const isDownloading = rdl?.status === "downloading";
            const isDone = rdl?.status === "done";
            const deps = rel.info_json?.dependencies || [];
            const hasDeps = deps.some(d => {
              const p = parseDep(d);
              return p && !p.isIncompat && !BUILTIN_CONTENT.has(p.name);
            });
            return `
              <div class="release-row">
                <div class="release-info">
                  <span class="release-ver">v${escapeHtml(rel.version)}</span>
                  <span class="release-factorio">${t("factorio_ver")} ${escapeHtml(rel.info_json?.factorio_version || "?")}</span>
                  <span class="release-date">${formatDate(rel.released_at)}</span>
                  <span class="release-file">${escapeHtml(rel.file_name)}</span>
                  ${hasDeps ? `<span class="release-deps-icon" title="${t("installed_deps")}">⚙</span>` : ""}
                </div>
                <button class="btn-download-release ${isDone?"done":""} ${isDownloading?"downloading":""}"
                  data-action="download-release"
                  data-name="${escapeAttr(mod.name)}"
                  data-url="${escapeAttr(rel.download_url)}"
                  data-file="${escapeAttr(rel.file_name)}"
                  data-sha1="${escapeAttr(rel.sha1)}"
                  data-version="${escapeAttr(rel.version)}">
                  ${isDownloading ? t("downloading", Math.round(rdl.percent)) : isDone ? t("downloaded") : t("download")}
                </button>
              </div>`;
          }).join("")}
      </div>
    </div>`;
}

function closeModal() {
  document.getElementById("mod-modal").classList.add("hidden");
  state.selectedMod = null;
  state.modDescTranslated = false;
  state.modDescTranslating = false;
  state.galleryIndex = 0;
}

function galleryNav(dir) {
  const mod = state.selectedMod;
  if (!mod) return;
  const images = mod.images || [];
  const count = images.length || (mod.thumbnail ? 1 : 0);
  if (count <= 1) return;
  state.galleryIndex = ((state.galleryIndex || 0) + dir + count) % count;
  const box = document.getElementById("modal-box");
  if (box) box.innerHTML = renderModModal(mod);
}

function galleryGoTo(idx) {
  const mod = state.selectedMod;
  if (!mod) return;
  state.galleryIndex = idx;
  const box = document.getElementById("modal-box");
  if (box) box.innerHTML = renderModModal(mod);
}

async function translateCurrentModDesc() {
  const mod = state.selectedMod;
  if (!mod || state.modDescTranslating) return;

  // Toggle: if already translated → revert to original
  if (state.modDescTranslated) {
    state.modDescTranslated = false;
    state.selectedMod = { ...mod, _origDescription: undefined, description: mod._origDescription || mod.description };
    const box = document.getElementById("modal-box");
    if (box) box.innerHTML = renderModModal(state.selectedMod);
    return;
  }

  // Translate to the other language
  const targetLang = getLang() === "ru" ? "en" : "ru";
  state.modDescTranslating = true;
  const box = document.getElementById("modal-box");
  if (box) box.innerHTML = renderModModal(mod);

  try {
    const texts = [mod.description || ""].filter(Boolean);
    if (!texts.length) { state.modDescTranslating = false; return; }
    const translated = await invoke("translate_texts", { texts, targetLang });
    state.selectedMod = {
      ...mod,
      _origDescription: mod._origDescription || mod.description,
      description: translated[0] || mod.description,
    };
    state.modDescTranslated = true;
  } catch (e) {
    console.warn("Translate failed:", e);
  }
  state.modDescTranslating = false;
  if (box) box.innerHTML = renderModModal(state.selectedMod);
}

// ── Actions ────────────────────────────────────────────────────────────────
function switchView(view) {
  state.view = view;
  renderApp();
  if (view === "browse") fetchMods();
  if (view === "installed") loadInstalledMods();
  if (view === "profile") loadInstalledMods();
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
  state.tag = state.tag === tag ? "" : tag;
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
    // Some mods have latest_release=null but have releases[] — pick the last one
    const rel = mod.latest_release || (mod.releases?.length ? mod.releases[mod.releases.length - 1] : null);
    if (!rel) { alert(t("err_no_releases")); return; }
    const deps = rel.info_json?.dependencies || [];
    await downloadWithDepCheck(mod.title || modName, modName, rel.download_url, rel.file_name, rel.sha1, rel.version, deps);
  } catch (e) { alert(t("err_generic", e)); }
}

async function downloadRelease(modName, downloadUrl, fileName, sha1, version) {
  // Find deps from already-loaded mod details
  const deps = (() => {
    if (!state.selectedMod) return [];
    const releases = state.selectedMod.releases || (state.selectedMod.latest_release ? [state.selectedMod.latest_release] : []);
    const rel = releases.find(r => r.version === version);
    return rel?.info_json?.dependencies || [];
  })();
  const title = state.selectedMod?.title || modName;
  await downloadWithDepCheck(title, modName, downloadUrl, fileName, sha1, version, deps);
}

async function downloadWithDepCheck(modTitle, modName, downloadUrl, fileName, sha1, version, deps) {
  if (deps.length > 0) {
    try {
      const missing = await invoke("check_mod_dependencies", { dependencies: deps });
      if (missing.length > 0) {
        // "download_all" = true → fetch dep releases then download; false = skip; null = cancel
        const choice = await showDepWarning(modTitle, missing);
        if (choice === null) return; // cancelled
        if (choice === true) {
          // Download missing required deps first (optional ones skipped unless user wants)
          await downloadDependencies(missing);
        }
      }
    } catch (e) {
      console.warn("Dep check failed:", e);
    }
  }
  await startDownload(modName, downloadUrl, fileName, sha1, version);
}

// Returns true (download all), false (skip deps), null (cancel)
function showDepWarning(modTitle, missing) {
  return new Promise(resolve => {
    document.getElementById("dep-modal")?.remove();

    const required = missing.filter(d => !d.is_optional);
    const optional = missing.filter(d => d.is_optional);

    const modal = document.createElement("div");
    modal.id = "dep-modal";
    modal.className = "modal-overlay";
    modal.innerHTML = `
      <div class="modal-box dep-modal-box">
        <h3 class="dep-modal-title">⚠ ${t("dep_missing_title")}</h3>
        <p class="dep-modal-desc">${escapeHtml(t("dep_missing_desc", modTitle))}</p>
        <ul class="dep-list">
          ${required.map(d => `
            <li class="dep-item dep-required">
              <span class="dep-name">${escapeHtml(d.name)}</span>
              ${d.required_version ? `<span class="dep-ver">${escapeHtml(t("dep_ver_required", d.required_version))}</span>` : ""}
              <span class="dep-status-icon">✗</span>
            </li>`).join("")}
          ${optional.map(d => `
            <li class="dep-item dep-optional">
              <span class="dep-name">${escapeHtml(d.name)}</span>
              <span class="dep-opt-label">${t("dep_optional_label")}</span>
              ${d.required_version ? `<span class="dep-ver">${escapeHtml(t("dep_ver_required", d.required_version))}</span>` : ""}
              <span class="dep-status-icon">✗</span>
            </li>`).join("")}
        </ul>
        <div class="dep-modal-actions">
          <button class="btn-secondary" id="dep-cancel">${t("dep_cancel")}</button>
          <button class="btn-secondary" id="dep-anyway">${t("dep_download_anyway")}</button>
          <button class="btn-primary" id="dep-all">⬇ ${t("dep_download_all")}</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.querySelector("#dep-cancel").onclick  = () => { modal.remove(); resolve(null); };
    modal.querySelector("#dep-anyway").onclick  = () => { modal.remove(); resolve(false); };
    modal.querySelector("#dep-all").onclick     = () => { modal.remove(); resolve(true); };
    modal.addEventListener("click", e => { if (e.target === modal) { modal.remove(); resolve(null); } });
  });
}

// Fetch latest release info for each missing dep and download it recursively (deduplicated)
async function downloadDependencies(missing, _visited = new Set()) {
  const toDownload = missing.filter(d => !d.is_optional && !_visited.has(d.name));
  if (!toDownload.length) return;

  showToast(t("dep_downloading_deps", toDownload.length));

  for (const dep of toDownload) {
    _visited.add(dep.name);
    try {
      const mod = await invoke("get_mod_details", { name: dep.name });
      // Always use latest available release (latest_release OR last in releases[])
      const rel = mod.latest_release
        || (mod.releases?.length ? mod.releases[mod.releases.length - 1] : null);
      if (!rel) { showToast(t("dep_dep_failed", dep.name, "no releases")); continue; }
      // Recursively check that dep's deps too
      const subDeps = rel.info_json?.dependencies || [];
      if (subDeps.length > 0) {
        try {
          const subMissing = await invoke("check_mod_dependencies", { dependencies: subDeps });
          if (subMissing.length > 0) await downloadDependencies(subMissing, _visited);
        } catch (_) {}
      }
      await startDownload(dep.name, rel.download_url, rel.file_name, rel.sha1, rel.version);
    } catch (err) {
      showToast(t("dep_dep_failed", dep.name, String(err)));
    }
  }
  // Refresh installed list after fetching deps
  invoke("scan_installed_mods").then(list => { state.installedMods = list; }).catch(() => {});
}

async function startDownload(modName, downloadUrl, fileName, sha1, version) {
  const vKey = version ? `${modName}::${version}` : modName;
  state.downloading[modName] = { percent: 0, status: "downloading", version };
  state.downloading[vKey] = { percent: 0, status: "downloading" };
  updateDownloadUI(modName);
  try {
    const path = await invoke("download_mod", {
      params: { mod_name: modName, download_url: downloadUrl, file_name: fileName, expected_sha1: sha1 || null },
    });
    state.downloading[modName] = { percent: 100, status: "done", version };
    state.downloading[vKey] = { percent: 100, status: "done" };
    // Refresh installed list so the ✓ badge appears immediately on the card
    invoke("scan_installed_mods").then(list => {
      state.installedMods = list;
      updateDownloadUI(modName);
      // If installed view is open, re-render it
      if (state.view === "installed") renderApp();
    }).catch(() => {});
    updateDownloadUI(modName);
    setTimeout(() => showToast(t("downloaded_toast", fileName), path), 300);
  } catch (err) {
    delete state.downloading[modName];
    delete state.downloading[vKey];
    updateDownloadUI(modName);
    alert(t("err_download", err));
  }
}

function updateDownloadUI(modName) {
  const dl = state.downloading[modName];
  if (state.selectedMod?.name === modName) {
    const box = document.getElementById("modal-box");
    if (box) box.innerHTML = renderModModal(state.selectedMod);
  }
  // Update deps page tree items
  if (state.view === "deps") {
    document.querySelectorAll(`[data-action="download-dep-item"][data-name="${CSS.escape(modName)}"]`).forEach(btn => {
      if (!dl) return;
      const row = btn.closest(".dep-row");
      if (dl.status === "downloading") {
        btn.textContent = `${Math.round(dl.percent)}%`;
        btn.classList.add("dep-dl-btn-active");
        if (row) {
          let pb = row.querySelector(".dep-progress-bar");
          if (!pb) {
            pb = document.createElement("div");
            pb.className = "dep-progress-bar";
            pb.innerHTML = `<div class="dep-progress-fill"></div>`;
            row.appendChild(pb);
          }
          pb.querySelector(".dep-progress-fill").style.width = `${dl.percent}%`;
        }
      } else if (dl.status === "done") {
        renderApp();
      }
    });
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

// ── Auth ───────────────────────────────────────────────────────────────────
async function loginFactorio() {
  const username = document.getElementById("login-username")?.value.trim() || "";
  const password = document.getElementById("login-password")?.value || "";
  const btn = document.getElementById("btn-login");
  const errEl = document.getElementById("login-error");

  if (!username || !password) {
    showLoginError(t("err_login_empty")); return;
  }

  if (btn) { btn.disabled = true; btn.textContent = t("login_loading"); }
  if (errEl) errEl.classList.add("hidden");

  try {
    const creds = await invoke("factorio_login", { username, password });
    state.credentials = creds;
    showToast(t("login_ok", creds.username));
    renderApp();
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = t("login_btn"); }
    const errStr = String(err);
    if (errStr.includes("email-auth-required")) {
      showLoginErrorHtml(t("err_email_auth", username));
    } else if (errStr.includes("login-failed")) {
      showLoginError(t("err_login_failed"));
    } else {
      showLoginError(errStr);
    }
  }
}

function showLoginError(msg) {
  const el = document.getElementById("login-error");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
}

function showLoginErrorHtml(html) {
  const el = document.getElementById("login-error");
  if (!el) return;
  el.innerHTML = html;
  el.classList.remove("hidden");
}

async function logoutFactorio() {
  try {
    await invoke("set_credentials", { creds: { username: "", token: "" } });
    state.credentials = { username: "", token: "" };
    showToast(t("logout_ok"));
    renderApp();
  } catch (e) { alert(t("err_generic", e)); }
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

// ── Path ───────────────────────────────────────────────────────────────────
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
        img.src = url; img.alt = ""; img.loading = "lazy";
        img.onerror = function() { this.style.display = "none"; fallback.style.display = "flex"; };
        fallback.style.display = "none";
        fallback.parentNode.insertBefore(img, fallback);
      }
    }
  } catch (e) { console.warn("Failed to load thumbnails:", e); }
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
    if (!state.translationCache[cacheKey]) { textsToTranslate.push(summary); indices.push(i); }
  }
  if (textsToTranslate.length > 0) {
    try {
      const translated = await invoke("translate_texts", { texts: textsToTranslate, targetLang: lang });
      for (let j = 0; j < indices.length; j++) {
        const i = indices[j];
        const cacheKey = `${mods[i].summary}|${lang}`;
        state.translationCache[cacheKey] = translated[j] || mods[i].summary;
      }
    } catch (e) { console.warn("Translation error:", e); }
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
  const cached = keys.map(k => state.translationCache[`${mod[k]}|${lang}`]);
  if (cached.every(Boolean)) {
    const result = { ...mod };
    keys.forEach((k, i) => { result[k] = cached[i]; });
    return result;
  }
  const uncachedTexts = [], uncachedKeys = [];
  keys.forEach((k, i) => { if (!cached[i]) { uncachedTexts.push(mod[k]); uncachedKeys.push(k); } });
  try {
    const translated = await invoke("translate_texts", { texts: uncachedTexts, targetLang: lang });
    uncachedKeys.forEach((k, i) => {
      state.translationCache[`${mod[k]}|${lang}`] = translated[i] || mod[k];
    });
  } catch (e) { console.warn("Translation error:", e); return mod; }
  const result = { ...mod };
  keys.forEach(k => {
    const c = state.translationCache[`${mod[k]}|${lang}`];
    if (c) result[k] = c;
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
function formatBytes(bytes) {
  if (!bytes) return "—";
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  if (bytes >= 1024) return (bytes / 1024).toFixed(0) + " KB";
  return bytes + " B";
}
function formatDate(iso) {
  try { return new Date(iso).toLocaleDateString(getLang() === "ru" ? "ru-RU" : "en-US",
    {year:"numeric",month:"short",day:"numeric"}); }
  catch { return iso?.slice(0,10) || ""; }
}

function timeAgo(iso) {
  if (!iso) return null;
  try {
    const diff = Date.now() - new Date(iso).getTime();
    const isRu = getLang() === "ru";
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    const months = Math.floor(days / 30);
    const years = Math.floor(days / 365);
    if (isRu) {
      if (years >= 1) return `${years} ${years === 1 ? "год" : years < 5 ? "года" : "лет"} назад`;
      if (months >= 1) return `${months} ${months === 1 ? "месяц" : months < 5 ? "месяца" : "месяцев"} назад`;
      if (days >= 1) return `${days} ${days === 1 ? "день" : days < 5 ? "дня" : "дней"} назад`;
      if (hours >= 1) return `${hours} ч. назад`;
      return `${mins} мин. назад`;
    } else {
      if (years >= 1) return `${years} year${years > 1 ? "s" : ""} ago`;
      if (months >= 1) return `${months} month${months > 1 ? "s" : ""} ago`;
      if (days >= 1) return `${days} day${days > 1 ? "s" : ""} ago`;
      if (hours >= 1) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
      return `${mins} minute${mins > 1 ? "s" : ""} ago`;
    }
  } catch { return null; }
}

// Parse Factorio mod description: supports **bold**, *italic*, [url=...]text[/url],
// [img=url], ## headings, --- separator, plain markdown-ish **bold** and bullet lists
function formatDescriptionMd(text) {
  if (!text) return "";
  const lines = text.split("\n");
  const out = [];
  let inPara = false;
  let inList = false;

  const closePara = () => { if (inPara) { out.push("</p>"); inPara = false; } };
  const closeList = () => { if (inList) { out.push("</ul>"); inList = false; } };

  const inlineFormat = (s) => {
    // escape HTML first
    s = s
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    // BBcode [url=...]text[/url]
    s = s.replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, url, text) =>
      `<a href="#" class="desc-link" data-action="open-external" data-val="${url.replace(/"/g,"&quot;")}">${text}</a>`);
    // [img=url]
    s = s.replace(/\[img=([^\]]+)\]/gi, (_, url) =>
      `<img class="desc-img" src="${url.replace(/"/g,"&quot;")}" alt="" loading="lazy"/>`);
    // **bold** or __bold__
    s = s.replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => `<strong>${a||b}</strong>`);
    // *italic* or _italic_
    s = s.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)|(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, (_, a, b) => `<em>${a||b}</em>`);
    // `code`
    s = s.replace(/`([^`]+)`/g, (_, c) => `<code class="desc-code">${c}</code>`);
    // bare http/https links not in tags
    s = s.replace(/(?<![">=])(https?:\/\/[^\s<>"]+)/g, url =>
      `<a href="#" class="desc-link" data-action="open-external" data-val="${url.replace(/"/g,"&quot;")}">${url}</a>`);
    return s;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    // Heading ## or ###
    if (/^#{1,3}\s+/.test(line)) {
      closePara(); closeList();
      const level = line.match(/^(#{1,3})/)[1].length;
      const text = line.replace(/^#{1,3}\s+/, "");
      out.push(`<h${level + 2} class="desc-heading">${inlineFormat(text)}</h${level + 2}>`);
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(line.trim())) {
      closePara(); closeList();
      out.push(`<hr class="desc-hr"/>`);
      continue;
    }

    // Bullet list
    if (/^[*\-•]\s+/.test(line)) {
      closePara();
      if (!inList) { out.push("<ul class=\"desc-list\">"); inList = true; }
      out.push(`<li>${inlineFormat(line.replace(/^[*\-•]\s+/, ""))}</li>`);
      continue;
    }

    // Empty line = paragraph break
    if (line.trim() === "") {
      closePara(); closeList();
      continue;
    }

    // Regular text
    closeList();
    if (!inPara) { out.push("<p>"); inPara = true; }
    else out.push("<br>");
    out.push(inlineFormat(line));
  }
  closePara(); closeList();
  return out.join("");
}

function formatDescription(text) {
  return escapeHtml(text).replace(/\n\n/g,"</p><p>").replace(/\n/g,"<br>");
}

init();
