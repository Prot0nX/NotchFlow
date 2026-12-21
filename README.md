# NotchFlow

**English** | [فارسی (Persian)](README.fa.md)

**A dynamic, real-time hardware monitoring notch and dual-skin analytics studio for Windows 10 & 11.**

Built with **Rust + Tauri 2 + Win32 + Tokio + SQLite** and **React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Recharts**, NotchFlow reimagines the Dynamic Notch concept (inverse edge fillets and crisp telemetry rings) to monitor **CPU, RAM, GPU, VRAM, FPS, Fan RPM, Power, Ping, Storage, and Battery** with zero administrator privileges required.

---

## Screenshots

### Studio Analytics — English Dark (`Syntrix` Skin)
![NotchFlow Studio Analytics Overview (English Dark - Syntrix)](assets/screenshots/studio-en-dark-syntrix.png)

### Dynamic Notch (Compact & Expanded)
| Compact Notch (Right Edge) | Expanded Hardware Dashboard |
| :---: | :---: |
| ![Dynamic Notch Compact](assets/screenshots/notch-compact.png) | ![Dynamic Notch Expanded](assets/screenshots/notch-expanded.png) |

### Second Skin, Persian RTL Light Mode & Layout Studio
| `Carbon Amber` Skin (English Dark) | Persian RTL Light Mode (`Syntrix`) |
| :---: | :---: |
| ![Carbon Amber Skin](assets/screenshots/studio-en-dark-carbon.png) | ![Persian RTL Light Mode](assets/screenshots/studio-fa-light-syntrix.png) |

| Design & Layout Studio (Persian RTL Dark) |
| :---: |
| ![Design Studio Persian RTL](assets/screenshots/studio-design-fa.png) |

---

## Key Features (`v1.1.0`)

- **Win32 Dynamic Notch Engine**
  - 9 anchor positions (`top_left`, `top_center`, `top_right`, `left_edge`, `right_edge`, `bottom_left`, `bottom_center`, `bottom_right`, `custom_floating`) with mixed-DPI multi-monitor support (`100%–200%`).
  - True `Always on Top` Win32 watchdog (`HWND_NOTOPMOST` / `HWND_TOPMOST`), **Auto-Hide (Show on Hover)** with temporary alert reveal, fullscreen app auto-hide, adaptive click-through (`30ms/120ms`), System Tray, non-admin Autostart (`HKCU`), and single-instance guard.
- **Zero-Admin Hardware Telemetry**
  - Real-time CPU (total & per-core load, clocks, temperature, package temp, power), RAM (usage, available, pressure), multi-GPU via **DXGI** + dynamic **`nvml.dll`** (load, temp, VRAM, core/mem clocks, fan, power), Storage (capacity, R/W throughput, activity, temp), FPS, Fan RPM, and Battery (%, charge/discharge rate, Wh, remaining time).
  - Accurate network throughput from **B/bps up to GB/s & Gbps** plus multi-mode **Ping** (`Auto / ICMP / HTTP Proxy / TCP`) that keeps working through Proxifier & VPNs.
  - Optional loopback-only **LibreHardwareMonitor** bridge (`127.0.0.1` / `localhost` only, SSRF-guarded), **Demo Mode**, and honest `N/A` reporting (never fabricates missing sensors).
- **Unified 3-Page, Dual-Skin Studio**
  - Maximized single-window workspace combining **Analytics**, **Design** (`Layout Editor` + `Appearance` + `Position`), and **System** (`Profiles` + `Alerts` + `Monitoring` + `Behavior`).
  - Two complete skins (**Syntrix** Emerald-Obsidian / Architectural Alabaster & **Carbon Amber** Matte Carbon / Warm Sand), each with independent **Dark / Light** workspace theming, offline bundled **Vazirmatn** font, and full **English / Persian (RTL)** localization.
- **Interactive Analytics & 3D ATX Hardware Topology**
  - Anatomically accurate **3D isometric animated ATX motherboard** with spinning dual GPU fans driven by live load/RPM, seamless looping data/power pulses on PCB traces, Cat6A network cable, and 24-pin ATX harness, plus `prefers-reduced-motion` support.
  - 3 comprehensive customizable views:
    - **Overview:** Capacity gauge, live KPIs, 3D topology, live sensor ruler, telemetry chart, live status baselines, per-core CPU breakdown, and RAM/VRAM/Drive breakdown.
    - **Charts:** 12-column chart matrix with **Min / Avg / Max** stats and single-chart **Expand** mode across `1m`, `5m`, `30m`, `1h`, and `24h` SQLite-aggregated windows.
    - **Sensors:** Hardware profile summary, searchable & category-filterable HWiNFO-style sensor monitor (with source & availability badges), detailed drives/network interfaces tables, and recent alerts log.
  - **Customize Layout Mode:** Drag & Drop reordering, RTL/LTR-aware move arrows, per-widget **Width (`1/3`, `1/2`, `2/3`, `Full`)** & **Height (`S`, `M`, `L`)** resizing, hide/restore tray, Reset to Default, and **smart 12-column row auto-fill** persisted in **SQLite (`AppSettings.analytics_layout`)**.
- **Visual Layout Editor, Alerts & 7 Built-in Profiles**
  - **17 customizable widgets** with Drag & Drop reordering, `Ring / Value / Bar` styles, `SM / MD / LG` sizes, multiple layouts, and auto-fit **Live Preview**.
  - **6 alert rules** with warning/critical escalation, cooldown suppression, native `MessageBeep` sound, Windows Toast notifications, and temporary notch expand.
  - **7 built-in profiles** (`Minimal`, `Gaming`, `Productivity`, `Performance`, `Temperature`, `Network`, `Custom`) with safe JSON Import/Export.
- **Adaptive Click-to-Clean RAM & Optional Auto-Clean**
  - Single-click directly on the **RAM** widget in the compact notch (or via the **Clean RAM** button inside the expanded dashboard) to safely trim idle user working sets without UAC — and automatically flush the modified page list & low-priority standby list when running elevated.
  - Protects critical Windows processes and NotchFlow itself, enforces anti-spam cooldowns (`5s` manual, `30–3600s` auto), displays a 3-second freed-memory feedback badge (e.g., `-1.2 GB`), and includes optional **RAM Auto-Clean** threshold controls inside Studio → Behavior.

---

## Release `v1.1.0` (Windows x64)

Download the installer from the **[GitHub Releases](https://github.com/Prot0nX/NotchFlow/releases/tag/v1.1.0)** page.

| Artifact | Size | SHA-256 |
| --- | --- | --- |
| `src-tauri/target/release/bundle/nsis/NotchFlow_1.1.0_x64-setup.exe` | `3.54 MiB` (`3,714,095` bytes) | `5EB354D26E0473A99B4063B7ABE0D74113DF2865C2B55A8ACFEE6E4653476B6E` |
| `src-tauri/target/release/notchflow.exe` | `10.21 MiB` (`10,704,896` bytes) | `493BE6CC7ED7A41B92D6A81475C75316708FBF7427E5508DAF81C616540C617A` |

> **Note:** The NSIS installer runs in `currentUser` mode and does **not** require Administrator privileges. Because this local build is not signed with a commercial EV code-signing certificate, Windows SmartScreen may display a confirmation prompt on first install.

---

## Quick Start & Build

```powershell
# Install frontend dependencies
npm install

# Run in development mode (hot reload)
npm run tauri:dev

# Typecheck & run frontend unit tests (39 tests)
npm run typecheck
npm test

# Lint & test Rust backend (51 tests)
Push-Location src-tauri
cargo clippy --tests -- -D warnings
cargo test
Pop-Location

# Build optimized release binary & NSIS x64 installer
npm run tauri:build
```

---

## License & Attributions

Released under the **MIT License** — see [LICENSE](LICENSE).  
Win32 notch design patterns inspired by `vinzdg/codenotch` and `Im-Midi/codenotch-windows` are documented in [NOTICE.md](NOTICE.md).
