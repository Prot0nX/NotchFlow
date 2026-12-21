# NotchFlow

**ناچ پویای پایش بلادرنگ سخت‌افزار برای ویندوز ۱۰ و ۱۱**

**NotchFlow** یک اپلیکیشن دسکتاپ بومی با پشته **Rust + Tauri 2 + Win32 + SQLite** و **React + TypeScript + Tailwind CSS + Recharts** است که مفهوم بصری Dynamic Notch (قوس‌های معکوس متصل به لبه صفحه و حلقه‌های پیشرفت دایره‌ای) را برای پایش زنده **CPU، RAM، GPU، شبکه، حافظه ذخیره‌سازی و اطلاعات سیستم** بازطراحی می‌کند.

---

## قابلیت‌های کلیدی (نسخه `1.0.0`)

- **موتور پنجره ناچ Win32:** ۹ موقعیت صفحه (`top_left`, `top_center`, `top_right`, `left_edge`, `right_edge`, `bottom_left`, `bottom_center`, `bottom_right`, `custom_floating`)، پشتیبانی چندمانیتوره با DPI مختلط (`100%`–`200%`)، Watchdog واقعی `HWND_TOPMOST`، مخفی‌سازی خودکار در برنامه‌های تمام‌صفحه، `click-through` تطبیقی (`30ms/120ms`)، System Tray، Autostart بدون ادمین (`HKCU`) و Single-Instance.
- **پایش سخت‌افزار Zero-Admin First:** خواندن واقعی CPU/RAM/Network/Disk/Battery/Uptime، شمارش GPUهای NVIDIA/AMD/Intel با **DXGI**، بارگذاری پویا `nvml.dll`، شمارنده‌های **PDH**، پل اختیاری و ایمن **LibreHardwareMonitor** (`127.0.0.1` / `localhost` فقط)، حالت **Demo Mode** و نمایش صادقانه `N/A` بدون عددسازی جعلی.
- **ویرایشگر بصری چیدمان و ۱۵ ویجت:** Drag-and-Drop + جابه‌جایی کیبورد، سبک‌های `Ring / Value / Bar`، اندازه‌های `SM / MD / LG`، جهت‌گیری و هم‌ترازی سفارشی، چندین چیدمان همزمان و **Live Preview** دقیق هماهنگ با ناچ واقعی.
- **داشبورد تحلیلی تاریخچه (On-Demand):** پنجره مستقل با افکت Windows 11 Mica و نمودارهای Recharts در بازه‌های `1m`، `5m`، `30m`، `1h` و `24h` همراه با تجمیع سطلی SQLite و پاکسازی خودکار بر اساس Retention.
- **سیستم هشدار و ۷ پروفایل آماده:** ۶ قانون هشدار با Cooldown ضداسپم، عبور فوری تشدید شدت (`Warning → Critical`)، صدای بومی `MessageBeep`، اعلان Toast ویندوز، باز شدن موقت ناچ، ۷ پروفایل پیش‌فرض (`Minimal`, `Gaming`, `Productivity`, `Performance`, `Temperature`, `Network`, `Custom`) و Import/Export امن JSON.
- **دوزبانه (EN / فارسی با RTL):** پشتیبانی کامل RTL در پنجره‌های Studio و Analytics با نگه‌داشتن اعداد تله‌متری در قالب `dir="ltr"` و `tabular-nums`.

---

## بسته انتشار x64 (نسخه `1.0.0`)

| فایل | حجم | SHA-256 |
|---|---|---|
| `src-tauri/target/release/bundle/nsis/NotchFlow_1.0.0_x64-setup.exe` | `3.09 MiB` (`3,236,580` bytes) | `7E67D191C8A7FEED2863D0D76EB5366054B2A2783643F230E8B4F702296E1D44` |
| `src-tauri/target/release/notchflow.exe` | `9.69 MiB` (`10,159,104` bytes) | `5F0BED72C5C1CA93C06D077003B76EC8D9686B93339838FE6ACFDA205E6E96BA` |

> **نکته:** نصب و حذف با نصاب NSIS در حالت `currentUser` انجام می‌شود و نیازی به دسترسی Administrator ندارد.

---

## شروع سریع

```powershell
# نصب وابستگی‌های فرانت‌اند
npm install

# اجرای محیط توسعه
npm run tauri:dev

# بررسی تایپ و اجرای تمام تست‌های فرانت‌اند + پوشش
npm run typecheck
npm run test:coverage

# تحلیل ایستا و تست‌های بک‌اند Rust
Push-Location src-tauri
cargo clippy --tests -- -D warnings
cargo test
Pop-Location

# تولید باینری Release و نصاب NSIS (x64)
npm run tauri:build
```

---

## مستندات تخصصی

- [ارزیابی معماری و فنی (M1)](docs/01-architecture-assessment.md)
- [نقشه راه جامع M1–M9 و قرارداد طراحی UI](docs/02-master-plan.md)
- [خروجی Plan-Orchestrate](docs/03-plan-orchestrate.md)
- [گزارش ممیزی عملکرد و پوشش تست‌ها (M8)](docs/04-performance-and-test-audit.md)
- [راهنمای توسعه، بیلد (x64 / ARM64)، نصب و ارتقا](docs/05-build-and-install-guide.md)
- [عیب‌یابی و ماتریس سازگاری سخت‌افزاری](docs/06-troubleshooting-and-hardware-compatibility.md)

---

## مجوز و ارجاعات

این پروژه تحت مجوز **MIT** منتشر شده است — فایل [LICENSE](LICENSE) را ببینید.  
الگوهای Win32 اقتباس‌شده از `vinzdg/codenotch` و `Im-Midi/codenotch-windows` در [NOTICE.md](NOTICE.md) مستند شده‌اند.
