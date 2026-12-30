# Latch

[![CI](https://github.com/ismimberkay/latch/actions/workflows/ci.yml/badge.svg)](https://github.com/ismimberkay/latch/actions/workflows/ci.yml)
[![Stack](https://img.shields.io/badge/Tauri%20v2-Rust%20%C2%B7%20React%20%C2%B7%20TS-DEA584?style=flat-square)](#features)
[![Local-Only](https://img.shields.io/badge/Storage-Local--Only-2EA44F?style=flat-square)](#data--privacy)
[![Version: v1.0.1](https://img.shields.io/badge/Version-v1.0.1-2563EB?style=flat-square)](https://github.com/ismimberkay/latch/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-475569?style=flat-square)](#license)

<p align="center">
  <a href="https://berkaymanci.cloud/"><img src="https://img.shields.io/badge/WEB-berkaymanci.cloud-0F172A?style=for-the-badge&labelColor=1E293B" alt="berkaymanci.cloud" /></a>
  <a href="mailto:contact@berkaymanci.cloud"><img src="https://img.shields.io/badge/MAIL-contact%40berkaymanci.cloud-2563EB?style=for-the-badge&labelColor=1E293B" alt="contact@berkaymanci.cloud" /></a>
</p>

**A 64-bit Windows reminder and to-do desktop utility that closes to the system tray with zero idle WebView2 RAM—keeping scheduled reminders active in a ~5 MB native binary.**

Latch is built with **Tauri v2**, **Rust**, **React**, and **TypeScript**. It runs locally on 64-bit Windows: the 5-second reminder scheduler, bilingual shorthand parser, embedded chime playback, and atomic JSON store all work completely offline with no backend or background network traffic, connecting to GitHub Releases only when you trigger a manual update check.

> **Quick Start:** Download the portable `latch.exe`, the NSIS setup installer (`Latch_*_x64-setup.exe`), or the MSI package (`Latch_*_x64_en-US.msi`) from [GitHub Releases](https://github.com/ismimberkay/latch/releases/latest), launch Latch, and press `Alt+Space` to add your first reminder.

---

## Quick Navigation

**For Users:** [Why This App?](#why-this-app) · [Screenshots](#screenshots) · [Download & Setup](#download--setup) · [Features](#features) · [Data & Privacy](#data--privacy)
**For Developers:** [Local Development](#local-development) · [Project Layout](#scripts--project-layout) · [Known Limitations](#known-limitations) · [License](#license)

---

## Why This App?

* **Zero idle WebView2 footprint:** Closing the main window tears down the WebView2 process while keeping only the Rust tray icon, global shortcut listener, and 5-second `tokio` scheduler resident (~5.1 MiB / 5.36 MB release executable).
* **Bilingual keyboard-first capture:** Pressing `Alt+Space` opens a frameless 580×258 capsule (580×524 when the date picker is expanded) horizontally centered at 22% of the active cursor monitor's work-area height, parsing English and Turkish dates, relative offsets, priorities, tags, and recurrence tokens in a single line.
* **Non-intrusive desktop alerts:** Due reminders render in a custom curved 388×182 `WS_EX_NOACTIVATE` bottom-right card that does not steal focus, paired with an embedded MP3 chime and an orange Windows taskbar flash (`FlashWindowEx`).

---

## Screenshots

**Main Window & Date/Time Picker**

![Latch Main Window](docs/screenshots/main-window.jpg)

**Global Quick-Add Capsule (`Alt+Space`)**

![Latch Quick-Add Capsule](docs/screenshots/quick-add.jpg)

**Settings**

![Latch Settings](docs/screenshots/settings.jpg)

---

## Download & Setup

**Requirements:** 64-bit Windows 10 or Windows 11 with Microsoft Edge WebView2 Runtime (pre-installed on Windows 11 and modern Windows 10). No administrator rights required for the portable binary.

1. Open [GitHub Releases](https://github.com/ismimberkay/latch/releases/latest).
2. Download the standalone portable `latch.exe`, the NSIS installer (`Latch_*_x64-setup.exe`), or the Windows Installer package (`Latch_*_x64_en-US.msi`).
3. Launch Latch. Double-click the system tray icon to open the main window, or press `Alt+Space` (default shortcut) from any app to open Quick-Add.

### Local Development

**Requirements:** Node.js 22+ (with `pnpm` or `npm`), Rust toolchain (edition 2021), and Microsoft C++ Build Tools (MSVC) on Windows.

```bash
pnpm install   # uses committed pnpm-lock.yaml (or `npm install`)
npm run tauri dev
```

To build the release executable and Windows installer bundles (`--release` uses LTO, `opt-level = "s"`, `strip = true`, and `panic = "abort"`):

```bash
npm run tauri build
```

---

## Features

| Area | Capability |
| --- | --- |
| **Tray & Lifecycle** | Single-instance guard; closing the main window destroys the WebView2 instance and stays resident in the tray; double-click tray icon to reopen; optional Windows login autostart (`--silent`); right-click tray menu for Quick Capture, active task count, snooze last alert (`10m` / `1h`), and 1-hour Quiet Hours (DND). |
| **Quick-Add Capsule** | Default global shortcut `Alt+Space` (configurable via recorder or presets `Alt+Space`, `Ctrl+Shift+Space`, `Alt+Shift+L`); spawns horizontally centered at 22% work-area height on the cursor's monitor (`580×258` collapsed, `580×524` with date picker expanded); auto-dismisses on focus loss after 180 ms. |
| **EN / TR Shorthand Parser** | Parses `today` / `bugün`, `tomorrow` / `yarın`, `HH:MM` or `saat 14.30` / `at 14:30`, explicit dates (`DD.MM`, `DD.MM.YYYY`, `YYYY-MM-DD`), relative offsets (`+30m`, `+2h`, `+15dk`, `+2sa`, `+3g`), priorities (`!1`/`!high`/`!yüksek`, `!2`/`!med`/`!orta`, `!3`/`!low`/`!düşük`), `#tag`, and recurrence (`@daily`/`@günlük`, `@weekly`/`@haftalık`, `@weekdays`/`@haftaiçi`, `@monthly`/`@aylık`). |
| **Notification Overlay** | Curved frameless 388×182 bottom-right card (`WS_EX_NOACTIVATE`, `WS_EX_TOPMOST`, `WS_EX_TOOLWINDOW`) stacking up to 5 active alerts; auto-dismiss defaults to `2500 ms` (configurable: `2500 ms`, `4000 ms`, `8000 ms`, or persistent `0`); missed-reminder badge for alerts overdue by >120 s; inline complete, snooze, and dismiss actions. |
| **Audio & Taskbar Flash** | Embedded MP3 notification chime decoded and played locally via `rodio` on a dedicated thread (toggleable); triggers orange Windows taskbar flash (`UserAttentionType::Critical` / `FlashWindowEx` with 5 flashes when focused). |
| **UI & Accessibility** | Curved frameless dark interface (`960×660`, minimum `780×540`) with Win32 DWM border suppression; Turkish (default) and English UI locales; reduced-motion mode (`animations_enabled`); overdue banner with bulk snooze and delete undo. |
| **Storage & Backups** | Atomic writes to `data.json` (`write` -> `flush` -> `sync_all` -> `data.json.bak` copy -> `rename`) with automatic `.bak` fallback recovery on corruption; JSON export and schema-validated v1 backup import. |

---

## Data & Privacy

| Source | Data Provided | Cache TTL |
| --- | --- | --- |
| **Local JSON Store (`%APPDATA%\com.latch.app\data.json`)** | Tasks, notes, tags, recurrence metadata, and app settings | Persistent on disk |
| **Local Backup (`%APPDATA%\com.latch.app\data.json.bak`)** | Previous committed snapshot written before every atomic rename | Updated on every write |
| **Embedded Audio Asset (`src-tauri/assets/notification-sound.mp3`)** | Notification chime compiled into the binary via `include_bytes!` | Static binary resource |
| **GitHub Releases API** (`api.github.com/repos/ismimberkay/latch/releases/latest`) | Latest release tag and notes only on manual update check in Settings (`8 s` timeout, `512 KB` response cap; release URLs allowlisted to `https://github.com/ismimberkay/latch/releases/*`) | None (fetched on demand only) |

| Permission | Why it is needed |
| --- | --- |
| **Global Shortcut (`tauri-plugin-global-shortcut`)** | Listen for `Alt+Space` (or custom shortcut) while other apps are focused to open Quick-Add. |
| **Autostart (`tauri-plugin-autostart`)** | Optional toggle to start Latch silently (`--silent`) in the tray on Windows sign-in. |
| **Window Management (`core:window:*`, Win32 DWM/GDI/User32)** | Position frameless windows on the cursor's monitor, suppress DWM frame borders, prevent toast focus stealing, and flash the taskbar icon. |
| **Single Instance (`tauri-plugin-single-instance`)** | Focus the existing Latch window instead of launching duplicate background schedulers. |

All task data, settings, and backups stay strictly inside your local Windows application data folder. Latch works completely offline with no telemetry or background traffic; it contacts `api.github.com` only when you explicitly trigger a manual update check in Settings.

---

## Scripts & Project Layout

```bash
npm run dev          # Start Vite dev server
npm run build        # Type-check with tsc and build frontend bundle
npm run tauri dev    # Run desktop app in development mode
npm run tauri build  # Build release binary, NSIS setup, and MSI installer
```

Run Rust unit tests (parser, storage, recurrence, audio decode, and toast queue):

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

<details>
<summary><strong>Directory structure</strong></summary>

```text
latch/
├── docs/screenshots/           # README application screenshots
├── index.html                  # Single HTML entry for main, quick-add, and toast windows
├── package.json                # Frontend dependencies and Tauri CLI scripts
├── src/                        # React + TypeScript + Tailwind UI
│   ├── App.tsx                 # Window label router (main | quick-add | toast)
│   ├── components/             # Main window, Quick-Add capsule, Toast card, Settings
│   ├── copy/                   # EN and TR localization strings
│   ├── lib/                    # Tauri IPC wrappers and date/schedule helpers
│   ├── styles/                 # Tailwind base styles and dark curved theme
│   └── types/                  # Shared TypeScript models
└── src-tauri/                  # Rust backend and Tauri v2 configuration
    ├── assets/                 # Embedded notification chime MP3
    ├── capabilities/           # Tauri v2 window and plugin permissions
    ├── icons/                  # Application and tray icons
    ├── src/                    # Scheduler, storage, parser, audio, tray, Win32 windowing
    ├── Cargo.toml              # Rust dependencies and release size profile
    └── tauri.conf.json         # App metadata and bundle settings
```

</details>

---

## Known Limitations

* **Windows-first native styling:** Win32 DWM border suppression, cursor-monitor work-area placement, non-activating `WS_EX_NOACTIVATE` toast styling, and `FlashWindowEx` are implemented specifically for Windows (`cfg(windows)`).
* **5-second scheduler granularity:** Due reminders are evaluated on a 5-second `tokio` interval rather than sub-second precision.
* **Local-only storage:** There is no cloud sync or mobile companion; transfer data between machines via Settings -> Export/Import JSON (schema v1).

---

## License

MIT — see [LICENSE](LICENSE).
