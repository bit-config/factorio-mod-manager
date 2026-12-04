# Сборка под Windows

## Вариант 1: Собрать на Windows напрямую (рекомендуется)

1. Установить [Rust](https://rustup.rs/)
2. Установить [Node.js](https://nodejs.org/) (v18+)
3. Установить [pnpm](https://pnpm.io/): `npm i -g pnpm`
4. Установить [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (обычно уже есть в Windows 10/11)
5. Установить Microsoft C++ Build Tools (Visual Studio Build Tools 2022)

```powershell
# Клонировать/скопировать проект
cd factorio-mod-manager

# Установить зависимости
pnpm install

# Собрать установщик (.msi + .exe)
pnpm tauri build
```

Артефакты появятся в `src-tauri/target/release/bundle/`:
- `msi/Factorio Mod Manager_1.0.0_x64_en-US.msi`
- `nsis/Factorio Mod Manager_1.0.0_x64-setup.exe`

## Вариант 2: Cross-compilation с Linux (сложнее)

Требует mingw-w64 и дополнительной настройки:

```bash
# Установить target
rustup target add x86_64-pc-windows-gnu

# Установить mingw
sudo apt install gcc-mingw-w64-x86-64

# Собрать (только бинарник, без installer)
cargo build --release --target x86_64-pc-windows-gnu
```

> **Примечание**: Cross-compile Tauri под Windows с Linux очень сложен из-за WebView2.
> Рекомендуется собирать прямо на Windows.

## Разработка (Linux/Windows)

```bash
pnpm tauri dev
```

## Получение Token для скачивания модов

1. Запустить Factorio хотя бы раз (или зарегистрироваться на factorio.com)
2. Найти файл `player-data.json`:
   - Windows: `%APPDATA%\Factorio\player-data.json`
   - Linux: `~/.factorio/player-data.json`
3. Открыть файл и найти поля `"service-username"` и `"service-token"`
4. Вставить эти значения в настройки приложения
