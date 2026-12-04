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

    // Auth notice
    notice_no_auth: "Без аккаунта — сортировка по скачиваниям и фильтры недоступны.",
    notice_login: "Войти →",

    // Grid
    mods_count: (n) => `${n.toLocaleString("ru-RU")} модов`,
    per_page: "На странице:",
    no_mods: "Моды не найдены",
    no_mods_hint: "Попробуйте изменить параметры поиска",
    error_retry: "Повторить",

    // Settings
    settings_title: "Настройки",
    download_method: "Метод скачивания",
    method_hint: "Выберите способ скачивания модов.",
    method_factorio_label: "Factorio аккаунт",
    method_factorio_desc: "Официальный мод-портал",
    method_steam_label: "SteamCMD",
    method_steam_desc: "Поиск в Steam Workshop + скачивание",

    // Factorio account
    factorio_account: "Аккаунт Factorio",
    factorio_hint: "Нужен аккаунт на factorio.com (бесплатно). Token находится в файле",
    factorio_hint2: "Windows:",
    username_label: "Username",
    username_placeholder: "Ваш username на factorio.com",
    token_label: "Token",
    token_placeholder: "service-token из player-data.json",
    save: "Сохранить",

    // SteamCMD
    steamcmd_title: "SteamCMD",
    steamcmd_hint: "SteamCMD скачивает моды через Steam Workshop анонимно (login anonymous). Если получаете ошибку \"No subscription\" — укажите Steam логин с купленной игрой.",
    steamcmd_installed: "✓ SteamCMD установлен",
    steamcmd_not_installed: "⚠ SteamCMD не установлен",
    steamcmd_install: "Скачать и установить SteamCMD",
    steamcmd_reinstall: "Переустановить SteamCMD",
    steamcmd_installing: "Устанавливается...",


    // Download path
    download_folder: "Папка загрузки",
    download_folder_hint: "Куда сохранять скачанные моды.",
    download_folder_default: "По умолчанию: %APPDATA%\\Factorio\\mods",
    browse: "Обзор...",
    save_path: "Сохранить путь",
    reset_path: "Сбросить",
    reset_path_ok: "✓ Путь сброшен к умолчанию",
    open_folder: "Открыть папку",

    // Modal
    mod_page: "🔗 Страница мода",
    source_code: "💻 Исходный код",
    website: "🌐 Сайт проекта",
    versions_title: "Версии для скачивания",
    no_releases: "Нет доступных релизов",
    download: "↓ Скачать",
    downloaded: "✓ Скачано",
    downloading: (p) => `↓ ${p}%`,
    factorio_ver: "Factorio",

    // Toast / alerts
    saved_credentials: "✓ Данные аккаунта сохранены",
    saved_path: "✓ Путь сохранён",

    steamcmd_ok: "✓ SteamCMD установлен",
    downloaded_toast: (f) => `✓ ${f} скачан`,
    err_no_releases: "Нет доступных релизов.",
    err_no_steamcmd: "SteamCMD не установлен. Установите его в настройках.",
    err_no_credentials: "Укажите username и token в настройках.",
    err_steam_not_supported: "Factorio моды недоступны через Steam Workshop.\nИспользуйте метод «Factorio аккаунт» в настройках.",
    err_steam_search: (e) => `Ошибка поиска в Steam Workshop: ${e}`,
    err_steam_not_found: (n) => `Мод «${n}» не найден в Steam Workshop.`,
    steam_searching: "Поиск в Steam Workshop...",
    steam_found_id: (id) => `Найден Workshop ID: ${id}. Запуск SteamCMD...`,
    steam_pick_title: (n) => `Выберите мод для «${n}»`,
    steam_pick_hint: "Найдено несколько результатов в Steam Workshop. Выберите нужный:",
    steam_manual_title: (n) => `Workshop ID для «${n}»`,
    steam_manual_hint: "Автопоиск не дал результатов. Найдите мод в Steam Workshop и скопируйте числовой ID из URL страницы (например: ?id=2688049656).",
    steam_manual_open: "Открыть Steam Workshop в браузере",
    steam_manual_label: "Workshop ID",
    steam_manual_example: "Числа из URL: steamcommunity.com/sharedfiles/filedetails/?id=XXXXXXXXXX",
    steam_manual_confirm: "Скачать",
    steam_manual_skip: "Отмена",
    steam_manual_invalid: "Введите числовой ID",
    err_download: (e) => `Ошибка скачивания: ${e}`,
    err_steamcmd: (e) => `Ошибка SteamCMD: ${e}`,
    err_install_steamcmd: (e) => `Ошибка установки SteamCMD: ${e}`,
    err_generic: (e) => `Ошибка: ${e}`,

    // Lang switcher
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

    // Auth notice
    notice_no_auth: "Without an account, sort by downloads and filters are unavailable.",
    notice_login: "Sign in →",

    mods_count: (n) => `${n.toLocaleString("en-US")} mods`,
    per_page: "Per page:",
    no_mods: "No mods found",
    no_mods_hint: "Try adjusting your search filters",
    error_retry: "Retry",

    settings_title: "Settings",
    download_method: "Download method",
    method_hint: "Choose how to download mods.",
    method_factorio_label: "Factorio account",
    method_factorio_desc: "Official mod portal",
    method_steam_label: "SteamCMD",
    method_steam_desc: "Search Steam Workshop + download",

    factorio_account: "Factorio Account",
    factorio_hint: "Requires a free factorio.com account. Token is located in",
    factorio_hint2: "Windows:",
    username_label: "Username",
    username_placeholder: "Your factorio.com username",
    token_label: "Token",
    token_placeholder: "service-token from player-data.json",
    save: "Save",

    steamcmd_title: "SteamCMD",
    steamcmd_hint: "SteamCMD downloads mods via Steam Workshop anonymously (login anonymous). If you get a \"No subscription\" error — provide a Steam account with the game purchased.",
    steamcmd_installed: "✓ SteamCMD installed",
    steamcmd_not_installed: "⚠ SteamCMD not installed",
    steamcmd_install: "Download & Install SteamCMD",
    steamcmd_reinstall: "Reinstall SteamCMD",
    steamcmd_installing: "Installing...",


    download_folder: "Download folder",
    download_folder_hint: "Where to save downloaded mods.",
    download_folder_default: "Default: %APPDATA%\\Factorio\\mods",
    browse: "Browse...",
    save_path: "Save path",
    reset_path: "Reset",
    reset_path_ok: "✓ Path reset to default",
    open_folder: "Open folder",

    mod_page: "🔗 Mod page",
    source_code: "💻 Source code",
    website: "🌐 Website",
    versions_title: "Download versions",
    no_releases: "No releases available",
    download: "↓ Download",
    downloaded: "✓ Downloaded",
    downloading: (p) => `↓ ${p}%`,
    factorio_ver: "Factorio",

    saved_credentials: "✓ Account saved",
    saved_path: "✓ Path saved",

    steamcmd_ok: "✓ SteamCMD installed",
    downloaded_toast: (f) => `✓ ${f} downloaded`,
    err_no_releases: "No releases available.",
    err_no_steamcmd: "SteamCMD not installed. Install it in Settings.",
    err_no_credentials: "Set your username and token in Settings.",
    err_steam_not_supported: "Factorio mods are not available via Steam Workshop.\nUse the 'Factorio account' method in Settings.",
    err_steam_search: (e) => `Steam Workshop search error: ${e}`,
    err_steam_not_found: (n) => `Mod "${n}" not found in Steam Workshop.`,
    steam_searching: "Searching Steam Workshop...",
    steam_found_id: (id) => `Found Workshop ID: ${id}. Starting SteamCMD...`,
    steam_pick_title: (n) => `Select mod for "${n}"`,
    steam_pick_hint: "Multiple results found in Steam Workshop. Choose one:",
    steam_manual_title: (n) => `Workshop ID for "${n}"`,
    steam_manual_hint: "Auto-search returned no results. Find the mod on Steam Workshop and copy the numeric ID from the page URL (e.g. ?id=2688049656).",
    steam_manual_open: "Open Steam Workshop in browser",
    steam_manual_label: "Workshop ID",
    steam_manual_example: "Numbers from URL: steamcommunity.com/sharedfiles/filedetails/?id=XXXXXXXXXX",
    steam_manual_confirm: "Download",
    steam_manual_skip: "Cancel",
    steam_manual_invalid: "Enter a numeric ID",
    err_download: (e) => `Download error: ${e}`,
    err_steamcmd: (e) => `SteamCMD error: ${e}`,
    err_install_steamcmd: (e) => `SteamCMD install error: ${e}`,
    err_generic: (e) => `Error: ${e}`,

    lang_ru: "RU",
    lang_en: "EN",
  },
};

// Detect saved lang or browser lang (default: Russian)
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
