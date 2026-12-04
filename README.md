# Factorio Mod Manager

> A fast, lightweight desktop app to browse, download and manage Factorio mods — without opening a browser.

![Build Check](https://github.com/YOUR_USERNAME/YOUR_REPO/actions/workflows/build-check.yml/badge.svg)

---

## English

### What it does

Factorio Mod Manager lets you:

- **Browse** the full Factorio mod portal (mods.factorio.com) with search, filters by category, tag, and game version
- **Download mods** in one click — always the latest version by default, or choose any specific version from the mod page
- **Dependency detection** — before downloading, the app checks which required mods are missing and offers to download them all automatically
- **Installed mods panel** — scan your local mods folder and see every installed mod with its version, Factorio version, file size, and dependency status (✓ installed / ✗ missing)
- **Visual install status** — mod cards show a ✓ badge when a mod is already installed, and a ↑ badge when an update is available
- **Factorio account login** — sign in with your factorio.com username and password (or enter a token manually) to unlock direct downloads from the official server
- **Multilingual** — Russian and English interface

### How downloads work

The app downloads mod `.zip` files using two methods depending on your login status:

| Method | Requires | Source |
|--------|----------|--------|
| **Official (authenticated)** | Factorio account (free) | `mods.factorio.com` — official Factorio mod portal |
| **Mirror (anonymous)** | Nothing | `mods-storage.re146.dev` — a community mirror by re146 |

**Authenticated download** is always preferred when you are logged in. It downloads directly from the official Factorio servers using your account token.

**Anonymous download** uses the community mirror at `mods-storage.re146.dev`. This mirror is not affiliated with Wube Software. Very new mod versions may not yet be available there — in that case, log in to your Factorio account to download from the official source.

> **Note:** A Factorio account is **free** — you do not need to own the game to create one. Register at [factorio.com](https://factorio.com/signup).

### Download folder

By default, mods are saved to `%APPDATA%\Factorio\mods` on Windows — the same folder Factorio reads automatically. You can change this in Settings.

### Installation

Download the installer for your platform from the [Releases](../../releases) page:

| Platform | File |
|----------|------|
| Windows | `Factorio.Mod.Manager_x.x.x_x64-setup.exe` |
| Linux | `factorio-mod-manager_x.x.x_amd64.deb` or `.AppImage` |
| macOS | `Factorio.Mod.Manager_x.x.x_x64.dmg` |

### Building from source

Requirements: [Node.js 20+](https://nodejs.org), [pnpm 9+](https://pnpm.io), [Rust stable](https://rustup.rs)

**Linux only** — install system dependencies first:
```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

Then:
```bash
pnpm install
pnpm tauri build
```

The compiled installer will be in `src-tauri/target/release/bundle/`.

---

## Русский

### Что делает программа

Factorio Mod Manager — это десктопное приложение для просмотра, скачивания и управления модами Factorio.

**Возможности:**

- **Браузер модов** — поиск по всему порталу mods.factorio.com с фильтрами по категории, тегу и версии игры
- **Скачивание одним кликом** — по умолчанию скачивается последняя версия; со страницы мода можно выбрать любую конкретную версию
- **Проверка зависимостей** — перед скачиванием приложение проверяет, какие необходимые моды отсутствуют, и предлагает скачать их все автоматически одной кнопкой
- **Раздел «Установлено»** — сканирует папку модов и показывает все установленные моды с версией, версией Factorio, размером файла и статусом зависимостей (✓ установлена / ✗ отсутствует)
- **Визуальный статус** — на карточках отображается значок ✓ если мод уже установлен, и ↑ если доступно обновление
- **Вход в аккаунт Factorio** — войдите через логин/пароль или токен для прямого скачивания с официального сервера
- **Два языка** — русский и английский интерфейс

### Как работает скачивание

Моды скачиваются в формате `.zip` двумя способами в зависимости от того, вошли ли вы в аккаунт:

| Способ | Нужно | Источник |
|--------|-------|----------|
| **Официальный (с авторизацией)** | Аккаунт Factorio (бесплатный) | `mods.factorio.com` — официальный портал Factorio |
| **Зеркало (без авторизации)** | Ничего | `mods-storage.re146.dev` — сообщественное зеркало от re146 |

**Авторизованное скачивание** используется приоритетно, если вы вошли в аккаунт. Файлы загружаются напрямую с официальных серверов Factorio по токену вашего аккаунта.

**Анонимное скачивание** использует зеркало `mods-storage.re146.dev`. Это зеркало не является официальным и не связано с Wube Software. Очень свежие версии модов могут там ещё отсутствовать — в таком случае войдите в аккаунт Factorio.

> **Важно:** Аккаунт Factorio **бесплатный** — покупать игру не нужно. Зарегистрироваться можно на [factorio.com](https://factorio.com/signup).

### Альтернативные способы управления модами

Помимо этого приложения, существуют другие инструменты:

- **Встроенный менеджер Factorio** — в самой игре есть раздел «Моды» для поиска и установки через официальный клиент
- **[Factorio Mod Manager (fmm)](https://github.com/Factorio-Just-For-Fun/fmm)** — CLI-инструмент для управления профилями модов
- **Браузер** — прямая загрузка через [mods.factorio.com](https://mods.factorio.com) с ручной установкой `.zip` в папку `mods`

### Папка загрузки

По умолчанию моды сохраняются в `%APPDATA%\Factorio\mods` — ту самую папку, из которой Factorio читает моды автоматически. Путь можно изменить в настройках.

### Установка

Скачайте установщик для вашей платформы со страницы [Releases](../../releases):

| Платформа | Файл |
|-----------|------|
| Windows | `Factorio.Mod.Manager_x.x.x_x64-setup.exe` |
| Linux | `factorio-mod-manager_x.x.x_amd64.deb` или `.AppImage` |
| macOS | `Factorio.Mod.Manager_x.x.x_x64.dmg` |

### Сборка из исходников

Требования: [Node.js 20+](https://nodejs.org), [pnpm 9+](https://pnpm.io), [Rust stable](https://rustup.rs)

**Только для Linux** — установите системные зависимости:
```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

Затем:
```bash
pnpm install
pnpm tauri build
```

Скомпилированный установщик появится в `src-tauri/target/release/bundle/`.

---

## License / Лицензия

MIT — see [LICENSE](LICENSE)
