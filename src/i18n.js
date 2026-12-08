// ── Translations ───────────────────────────────────────────────────────────
const translations = {
  ru: {
    // Nav
    nav_mods: "Моды",
    nav_settings: "Настройки",
    not_authorized: "Не авторизован",

    // Sidebar
    search_placeholder: "Поиск модов...",
    sort_label: "Сортировка",
    sort_downloads: "По скачиваниям",
    sort_new: "По дате обновления",
    sort_created: "По дате добавления",
    version_label: "Версия Factorio",
    version_all: "Все версии",
    category_label: "Категория",

    // Categories
    cat_all: "Все",
    cat_no_category: "Без категории",
    cat_content: "Контент",
    cat_overhaul: "Оверхол",
    cat_tweaks: "Твики",
    cat_utilities: "Утилиты",
    cat_scenarios: "Сценарии",
    cat_mod_packs: "Мод-паки",
    cat_localizations: "Локализации",
    cat_internal: "Внутренние",

    // Tags
    tags_label: "Теги",

    // Grid
    mods_count: (n) => `${n.toLocaleString("ru-RU")} модов`,
    per_page: "На странице:",
    no_mods: "Моды не найдены",
    no_mods_hint: "Попробуйте изменить параметры поиска",
    error_retry: "Повторить",

    // Settings — account
    settings_title: "Настройки",
    factorio_account: "Аккаунт Factorio",
    factorio_hint_free: "Если у вас есть аккаунт на factorio.com и лицензия игры, вы можете войти для прямой загрузки с официального сервера.",

    // Login tabs
    login_tab_password: "Войти по паролю",
    login_tab_token:    "Токен вручную",

    // Login form
    login_username_label:       "Логин или email",
    login_username_placeholder: "Ваш логин на factorio.com",
    login_password_label:       "Пароль",
    login_password_placeholder: "Пароль от аккаунта",
    login_btn:      "Войти",
    login_loading:  "Вход...",
    login_register: "Создать бесплатный аккаунт →",
    login_ok:   (u) => `✓ Вы вошли как ${u}`,
    logged_in_as: "Вы вошли как",
    logout:     "Выйти",
    logout_ok:  "Вы вышли из аккаунта",

    // Token form
    username_label:       "Username",
    username_placeholder: "Ваш username на factorio.com",
    token_label:          "Token",
    token_placeholder:    "Вставьте токен из профиля",
    token_hint:           "Файл: %APPDATA%\\Factorio\\player-data.json → поле service-token",
    token_where:          "Или скопируйте токен со страницы профиля →",
    token_profile_link:   "factorio.com/profile",
    save:                 "Сохранить",
    saved_credentials:    "✓ Данные сохранены",

    // Download path
    download_folder:         "Папка загрузки",
    download_folder_hint:    "Куда сохранять скачанные моды.",
    download_folder_default: "По умолчанию: %APPDATA%\\Factorio\\mods",
    browse:       "Обзор...",
    save_path:    "Сохранить путь",
    reset_path:   "Сбросить",
    reset_path_ok:"✓ Путь сброшен к умолчанию",
    open_folder:  "Открыть папку",
    saved_path:   "✓ Путь сохранён",

    // Modal
    mod_page:      "🔗 Страница мода",
    source_code:   "💻 Исходный код",
    website:       "🌐 Сайт проекта",
    versions_title:"Версии для скачивания",
    no_releases:   "Нет доступных релизов",
    download:      "Скачать",
    downloaded:    "Скачано",
    downloading:   (p) => `↓ ${p}%`,
    factorio_ver:  "Factorio",
    downloaded_toast: (f) => `✓ ${f} скачан`,

    // Modal info table
    modal_owner:           "Автор:",
    modal_source:          "Исходники:",
    modal_homepage:        "Страница:",
    modal_license:         "Лицензия:",
    modal_created:         "Создан:",
    modal_latest_version:  "Версия:",
    modal_factorio_version:"Factorio:",
    modal_downloaded_by:   "Скачан:",
    modal_users:           "пользователями",
    modal_latest_label:    "Последняя версия",
    modal_description_title: "Описание",
    modal_translate_to:    (lang) => `Перевести на ${lang}`,
    modal_translate_original: "Оригинал",

    // Errors
    err_no_releases:    "Нет доступных релизов.",
    err_no_credentials: "Войдите в аккаунт Factorio в настройках.",
    err_login_empty:    "Введите логин и пароль.",
    err_login_failed:   "Неверный логин или пароль.",
    err_email_auth: (u) =>
      `Для аккаунта <b>${u}</b> включена двухфакторная аутентификация по email.<br>` +
      `Войдите вручную через браузер и скопируйте токен:<br>` +
      `<a href="#" class="login-err-link" data-action="open-external" data-val="https://factorio.com/profile">` +
      `🔗 factorio.com/profile</a> → поле <b>Token</b><br>` +
      `Затем вставьте его на вкладке «Токен вручную».`,
    err_download:   (e) => `Ошибка скачивания: ${e}`,
    err_generic:    (e) => `Ошибка: ${e}`,

    // Mod card install status
    installed_badge_tip: (v) => `Установлен v${v}`,
    installed_hint: (v) => `✓ Установлен v${v}`,
    installed_update_hint: (cur, latest) => `↑ v${cur} → v${latest}`,
    btn_download_tip: "Скачать последнюю версию",
    btn_installed_tip: "Уже установлен",
    btn_update_tip: (v) => `Обновить до v${v}`,

    // Installed mods
    nav_installed: "Установлено",
    installed_title: "Установленные моды",
    installed_empty: "Папка модов пуста",
    installed_empty_hint: "Скачайте моды во вкладке «Моды»",
    installed_count: (n) => `${n} мод${n === 1 ? "" : n < 5 ? "а" : "ов"} установлено`,
    installed_scan_error: "Не удалось прочитать папку модов",
    installed_col_name: "Название",
    installed_col_version: "Версия",
    installed_col_factorio: "Factorio",
    installed_col_size: "Размер",
    installed_col_author: "Автор",
    installed_deps: "Зависимости",
    installed_refresh: "Обновить",

    // Dependency warnings
    dep_missing_title: "Отсутствующие зависимости",
    dep_missing_desc: (mod) => `Для мода «${mod}» не установлены зависимости:`,
    dep_optional_label: "(необязательная)",
    dep_ver_required: (v) => `версия ≥ ${v}`,
    dep_download_anyway: "Скачать без них",
    dep_download_all: "Скачать всё",
    dep_cancel: "Отмена",
    dep_downloading_deps: (n) => `Скачиваем зависимости (${n})...`,
    dep_dep_failed: (name, err) => `Не удалось скачать ${name}: ${err}`,

    // Dependency tree page
    view_deps: "Зависимости",
    deps_page_title: "Зависимости:",
    deps_loading: "Загружаем дерево зависимостей...",
    deps_none: "У этого мода нет зависимостей",
    deps_total: (n) => `Всего: ${n}`,
    deps_missing_count: (n) => `Не установлено: ${n}`,
    deps_all_ok: "Все установлены",
    deps_download_missing: (n) => `Скачать недостающие (${n})`,
    dep_installed: (v) => `✓ Установлен${v ? ` v${v}` : ""}`,
    dep_latest: (v) => `Доступна v${v}`,
    back: "Назад",

    // Bulk deps check
    check_all_deps: "Проверить зависимости",
    checking_all_deps: "Проверяем зависимости...",
    bulk_download_missing: (n) => `⬇ Скачать недостающие (${n})`,
    found_missing: (n) => `Найдено ${n} недостающих зависимостей`,

    // Delete mod
    delete_mod: "Удалить мод",
    delete_confirm_title: "Удалить мод?",
    delete_confirm_desc: (name) => `Вы уверены, что хотите удалить «${name}»?`,
    delete_has_dependents: (n) => `${n} установленных мода зависят от этого:`,
    delete_only: "Удалить только этот",
    delete_with_deps: (n) => `Удалить вместе с ${n} зависимыми`,
    deleted_toast: (n) => `✓ Удалено модов: ${n}`,
    delete_failed: (names) => `Не удалось удалить: ${names}`,

    // App update
    update_available_title: "Доступно обновление",
    update_available_desc: (v) => `Доступна новая версия приложения: ${v}`,
    update_download_btn: "Скачать обновление",
    update_skip_btn: "Пропустить",
    update_current: (v) => `Текущая версия: ${v}`,

    // Mod profile tab
    nav_profile: "Профиль",
    profile_title: "Профиль модов",
    profile_desc: "Скопируйте JSON-список установленных модов. На другом ПК вставьте его для синхронизации.",
    profile_copy: "Копировать JSON",
    profile_copied: "✓ Скопировано",
    profile_import_title: "Импорт профиля",
    profile_import_placeholder: "Вставьте JSON профиля...",
    profile_import_btn: "Анализировать",
    profile_import_clear: "Очистить",
    profile_diff_to_download: (n) => `Нужно скачать (${n}):`,
    profile_diff_to_update: (n) => `Нужно обновить (${n}):`,
    profile_diff_up_to_date: (n) => `Уже установлены (${n})`,
    profile_diff_empty: "Нет изменений — все моды из профиля уже установлены ✓",
    profile_download_all: (n) => `⬇ Скачать всё (${n})`,
    profile_import_error: "Неверный формат JSON",
    profile_mods_count: (n) => `${n} мод${n === 1 ? "" : n < 5 ? "а" : "ов"}`,
    profile_empty: "Нет установленных модов",
    profile_empty_hint: "Установите моды, чтобы создать профиль",
    profile_ver_arrow: (from, to) => `v${from} → v${to}`,

    // Lang
    lang_ru: "RU",
    lang_en: "EN",
  },

  en: {
    nav_mods: "Mods",
    nav_settings: "Settings",
    not_authorized: "Not signed in",

    search_placeholder: "Search mods...",
    sort_label: "Sort by",
    sort_downloads: "By downloads",
    sort_new: "By update date",
    sort_created: "By added date",
    version_label: "Factorio version",
    version_all: "All versions",
    category_label: "Category",

    cat_all: "All",
    cat_no_category: "No category",
    cat_content: "Content",
    cat_overhaul: "Overhaul",
    cat_tweaks: "Tweaks",
    cat_utilities: "Utilities",
    cat_scenarios: "Scenarios",
    cat_mod_packs: "Mod packs",
    cat_localizations: "Localizations",
    cat_internal: "Internal",

    tags_label: "Tags",

    mods_count: (n) => `${n.toLocaleString("en-US")} mods`,
    per_page: "Per page:",
    no_mods: "No mods found",
    no_mods_hint: "Try adjusting your search filters",
    error_retry: "Retry",

    settings_title: "Settings",
    factorio_account: "Factorio Account",
    factorio_hint_free: "If you have a factorio.com account and a game license, you can sign in to download mods directly from the official server.",

    login_tab_password: "Sign in with password",
    login_tab_token:    "Enter token manually",

    login_username_label:       "Username or email",
    login_username_placeholder: "Your factorio.com username",
    login_password_label:       "Password",
    login_password_placeholder: "Your account password",
    login_btn:      "Sign in",
    login_loading:  "Signing in...",
    login_register: "Create an account →",
    login_ok:   (u) => `✓ Signed in as ${u}`,
    logged_in_as: "Signed in as",
    logout:     "Sign out",
    logout_ok:  "Signed out",

    username_label:       "Username",
    username_placeholder: "Your factorio.com username",
    token_label:          "Token",
    token_placeholder:    "Paste token from your profile",
    token_hint:           "File: %APPDATA%\\Factorio\\player-data.json → service-token field",
    token_where:          "Or copy the token from your profile page →",
    token_profile_link:   "factorio.com/profile",
    save:                 "Save",
    saved_credentials:    "✓ Credentials saved",

    download_folder:         "Download folder",
    download_folder_hint:    "Where to save downloaded mods.",
    download_folder_default: "Default: %APPDATA%\\Factorio\\mods",
    browse:       "Browse...",
    save_path:    "Save path",
    reset_path:   "Reset",
    reset_path_ok:"✓ Path reset to default",
    open_folder:  "Open folder",
    saved_path:   "✓ Path saved",

    mod_page:      "🔗 Mod page",
    source_code:   "💻 Source code",
    website:       "🌐 Website",
    versions_title:"Download versions",
    no_releases:   "No releases available",
    download:      "Download",
    downloaded:    "Downloaded",
    downloading:   (p) => `↓ ${p}%`,
    factorio_ver:  "Factorio",
    downloaded_toast: (f) => `✓ ${f} downloaded`,

    // Modal info table
    modal_owner:           "Owner:",
    modal_source:          "Source:",
    modal_homepage:        "Homepage:",
    modal_license:         "License:",
    modal_created:         "Created:",
    modal_latest_version:  "Latest Version:",
    modal_factorio_version:"Factorio version:",
    modal_downloaded_by:   "Downloaded by:",
    modal_users:           "users",
    modal_latest_label:    "Latest version",
    modal_description_title: "Description",
    modal_translate_to:    (lang) => `Translate to ${lang}`,
    modal_translate_original: "Show original",

    err_no_releases:    "No releases available.",
    err_no_credentials: "Sign in to your Factorio account in Settings.",
    err_login_empty:    "Enter your username and password.",
    err_login_failed:   "Incorrect username or password.",
    err_email_auth: (u) =>
      `Account <b>${u}</b> has email two-factor authentication enabled.<br>` +
      `Sign in via browser and copy your token:<br>` +
      `<a href="#" class="login-err-link" data-action="open-external" data-val="https://factorio.com/profile">` +
      `🔗 factorio.com/profile</a> → <b>Token</b> field<br>` +
      `Then paste it on the "Enter token manually" tab.`,
    err_download:   (e) => `Download error: ${e}`,
    err_generic:    (e) => `Error: ${e}`,

    // Installed mods
    nav_installed: "Installed",
    installed_title: "Installed Mods",
    installed_empty: "Mods folder is empty",
    installed_empty_hint: "Download mods from the Mods tab",
    installed_count: (n) => `${n} mod${n === 1 ? "" : "s"} installed`,
    installed_scan_error: "Could not read mods folder",
    installed_col_name: "Name",
    installed_col_version: "Version",
    installed_col_factorio: "Factorio",
    installed_col_size: "Size",
    installed_col_author: "Author",
    installed_deps: "Dependencies",
    installed_refresh: "Refresh",

    // Dependency warnings
    dep_missing_title: "Missing dependencies",
    dep_missing_desc: (mod) => `Mod "${mod}" requires these dependencies:`,
    dep_optional_label: "(optional)",
    dep_ver_required: (v) => `version ≥ ${v}`,
    dep_download_anyway: "Download without them",
    dep_download_all: "Download all",
    dep_cancel: "Cancel",
    dep_downloading_deps: (n) => `Downloading dependencies (${n})...`,
    dep_dep_failed: (name, err) => `Failed to download ${name}: ${err}`,

    // Dependency tree page
    view_deps: "Dependencies",
    deps_page_title: "Dependencies:",
    deps_loading: "Loading dependency tree...",
    deps_none: "This mod has no dependencies",
    deps_total: (n) => `Total: ${n}`,
    deps_missing_count: (n) => `Missing: ${n}`,
    deps_all_ok: "All installed",
    deps_download_missing: (n) => `Download missing (${n})`,
    dep_installed: (v) => `✓ Installed${v ? ` v${v}` : ""}`,
    dep_latest: (v) => `Latest v${v}`,
    back: "Back",

    // Bulk deps check
    check_all_deps: "Check dependencies",
    checking_all_deps: "Checking dependencies...",
    bulk_download_missing: (n) => `⬇ Download missing (${n})`,
    found_missing: (n) => `Found ${n} missing dependencies`,

    // Delete mod
    delete_mod: "Delete mod",
    delete_confirm_title: "Delete mod?",
    delete_confirm_desc: (name) => `Are you sure you want to delete "${name}"?`,
    delete_has_dependents: (n) => `${n} installed mod(s) depend on this:`,
    delete_only: "Delete only this",
    delete_with_deps: (n) => `Delete with ${n} dependent(s)`,
    deleted_toast: (n) => `✓ Deleted ${n} mod(s)`,
    delete_failed: (names) => `Failed to delete: ${names}`,

    // Mod card install status
    installed_badge_tip: (v) => `Installed v${v}`,
    installed_hint: (v) => `✓ Installed v${v}`,
    installed_update_hint: (cur, latest) => `↑ v${cur} → v${latest}`,
    btn_download_tip: "Download latest version",
    btn_installed_tip: "Already installed",
    btn_update_tip: (v) => `Update to v${v}`,

    // App update
    update_available_title: "Update Available",
    update_available_desc: (v) => `A new version of the app is available: ${v}`,
    update_download_btn: "Download update",
    update_skip_btn: "Skip",
    update_current: (v) => `Current version: ${v}`,

    // Mod profile tab
    nav_profile: "Profile",
    profile_title: "Mod Profile",
    profile_desc: "Copy the JSON list of installed mods. On another PC, paste it to sync your mods.",
    profile_copy: "Copy JSON",
    profile_copied: "✓ Copied",
    profile_import_title: "Import Profile",
    profile_import_placeholder: "Paste profile JSON here...",
    profile_import_btn: "Analyze",
    profile_import_clear: "Clear",
    profile_diff_to_download: (n) => `Need to download (${n}):`,
    profile_diff_to_update: (n) => `Need to update (${n}):`,
    profile_diff_up_to_date: (n) => `Already installed (${n})`,
    profile_diff_empty: "No changes — all mods from profile are already installed ✓",
    profile_download_all: (n) => `⬇ Download all (${n})`,
    profile_import_error: "Invalid JSON format",
    profile_mods_count: (n) => `${n} mod${n === 1 ? "" : "s"}`,
    profile_empty: "No mods installed",
    profile_empty_hint: "Install mods to create a profile",
    profile_ver_arrow: (from, to) => `v${from} → v${to}`,

    lang_ru: "RU",
    lang_en: "EN",
  },
};

function detectLang() {
  const saved = localStorage.getItem("lang");
  if (saved && translations[saved]) return saved;
  const browser = navigator.language?.slice(0, 2).toLowerCase();
  return translations[browser] ? browser : "ru";
}

let currentLang = detectLang();

export function t(key, ...args) {
  const val = translations[currentLang]?.[key] ?? translations["en"]?.[key] ?? key;
  return typeof val === "function" ? val(...args) : val;
}

export function setLang(lang) {
  if (!translations[lang]) return;
  currentLang = lang;
  localStorage.setItem("lang", lang);
}

export function getLang() { return currentLang; }

export function getAvailableLangs() {
  return [
    { code: "ru", label: "Русский" },
    { code: "en", label: "English" },
  ];
}
