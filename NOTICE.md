# Third-Party Notices and Attribution

**NotchFlow** is an independent Windows hardware monitoring desktop application licensed under the MIT License.

---

## Architectural Pattern Attribution

Selected Windows integration patterns used in NotchFlow were informed by and adapted from the following open-source MIT-licensed projects:

### 1. Codenotch (`vinzdg/codenotch`)
- **Repository:** https://github.com/vinzdg/codenotch
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 Vinz
- **Referenced Concepts:** Screen-edge inverse-rounded notch geometry (concave fillets), compact circular indicator ring language, hover/click expansion interaction model, and full-screen folding UX.

### 2. Codenotch for Windows (`Im-Midi/codenotch-windows`, under `vinzdg/codenotch/windows`)
- **Repository:** https://github.com/vinzdg/codenotch/tree/main/windows
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 Im-Midi (NG) and contributors
- **Adapted Patterns:**
  - Win32 topmost z-order verification and watchdog (`src-tauri/src/window/topmost.rs`) — direct `SetWindowPos(HWND_TOPMOST, ...)` with `GetWindowLongPtrW` + `EnumWindows` and `EVENT_SYSTEM_FOREGROUND` hook to overcome the `tao` `always_on_top` no-op behavior.
  - Full-screen application detection (`src-tauri/src/window/fullscreen.rs`) — filtering shell windows and maximized captioned windows so ordinary maximized apps do not hide the notch.
  - Mixed-DPI multi-monitor placement (`src-tauri/src/window/positions.rs`) — computing `PhysicalSize` directly from target monitor `scale_factor` and re-pinning when `outer_size` shifts across displays.
  - On-demand Windows 11 Mica settings window (`src-tauri/src/window/studio.rs`) — creating the Studio window on demand and destroying it on close to minimize idle RAM usage.
  - Per-user HKCU Run-key autostart (`src-tauri/src/window/autostart.rs`) — zero-admin startup registration.

---

## MIT License Text (Applies to referenced projects above)

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
