export type NotchPosition =
  | 'top_center'
  | 'top_left'
  | 'top_right'
  | 'bottom_center'
  | 'bottom_left'
  | 'bottom_right'
  | 'left_edge'
  | 'right_edge'
  | 'custom_floating';

export type ThemeMode = 'dark' | 'light' | 'system';
export type FullscreenBehavior = 'always_show' | 'auto_hide' | 'hide';
export type StudioSkin = 'syntrix' | 'carbon';
export type Language = 'en' | 'fa';
export type TempUnit = 'celsius' | 'fahrenheit';
export type NetworkUnit = 'bytes_per_sec' | 'bits_per_sec';
export type PingMode = 'auto' | 'icmp' | 'http_proxy' | 'tcp';
export type SensorAvailability =
  | 'available'
  | 'unsupported'
  | 'unavailable'
  | 'permission_denied'
  | 'temporarily_failed';

export type SensorSource =
  | 'sysinfo'
  | 'win32_api'
  | 'pdh'
  | 'dxgi'
  | 'nvml'
  | 'wmi'
  | 'libre_hardware_monitor'
  | 'demo';

export interface SensorReading<T> {
  value: T | null;
  unit: string;
  availability: SensorAvailability;
  source: SensorSource;
  updated_at_ms: number;
  error: string | null;
}

export interface CpuMetrics {
  model: string;
  physical_cores: number;
  logical_threads: number;
  total_usage: SensorReading<number>;
  per_core_usage: number[];
  temperature_c: SensorReading<number>;
  package_temperature_c: SensorReading<number>;
  clock_mhz: SensorReading<number>;
  base_clock_mhz: SensorReading<number>;
  max_clock_mhz: SensorReading<number>;
  power_watts: SensorReading<number>;
}

export type RamCleanTrigger = 'manual' | 'auto';

export interface RamCleanResult {
  before_used_bytes: number;
  after_used_bytes: number;
  freed_bytes: number;
  trimmed_processes: number;
  standby_purged: boolean;
  elevated: boolean;
  duration_ms: number;
  triggered_by: RamCleanTrigger;
  timestamp_ms: number;
}

export interface RamCleanUiState {
  cleaning: boolean;
  cooldownActive: boolean;
  lastResult: RamCleanResult | null;
}

export type NetworkPopoverDirection = 'download' | 'upload';
export type NetworkPopoverSortMode = 'total' | 'live';

export interface NetworkProcessEntry {
  app_key: string;
  display_name: string;
  exe_name: string;
  exe_path: string | null;
  pids: number[];
  download_bps: number;
  upload_bps: number;
  total_download_bytes: number;
  total_upload_bytes: number;
  active_connections: number;
  is_protected: boolean;
  is_blocked: boolean;
}

export interface NetworkProcessSnapshot {
  elevated: boolean;
  etw_active: boolean;
  processes: NetworkProcessEntry[];
  blocked_apps: NetworkProcessEntry[];
  timestamp_ms: number;
}

export interface NetworkActionResult {
  success: boolean;
  message: string;
  affected_pids: number;
  dropped_connections: number;
  firewall_applied: boolean;
}

export interface RamMetrics {
  total_bytes: number;
  used_bytes: number;
  available_bytes: number;
  utilization: SensorReading<number>;
  pressure: 'low' | 'medium' | 'high' | 'critical';
  temperature_c: SensorReading<number>;
}

export interface GpuMetrics {
  index: number;
  name: string;
  vendor: string;
  utilization: SensorReading<number>;
  temperature_c: SensorReading<number>;
  memory_utilization: SensorReading<number>;
  vram_used_bytes: SensorReading<number>;
  vram_total_bytes: SensorReading<number>;
  shared_memory_bytes: SensorReading<number>;
  core_clock_mhz: SensorReading<number>;
  memory_clock_mhz: SensorReading<number>;
  power_watts: SensorReading<number>;
  fan_speed_pct: SensorReading<number>;
}

export interface NetworkInterfaceMetrics {
  name: string;
  interface_type: string;
  connected: boolean;
  download_bps: SensorReading<number>;
  upload_bps: SensorReading<number>;
  total_downloaded_bytes: number;
  total_uploaded_bytes: number;
  utilization_pct: SensorReading<number>;
}

export interface StorageDriveMetrics {
  mount_point: string;
  name: string;
  file_system: string;
  total_bytes: number;
  used_bytes: number;
  free_bytes: number;
  usage_pct: SensorReading<number>;
  read_bps: SensorReading<number>;
  write_bps: SensorReading<number>;
  activity_pct: SensorReading<number>;
  temperature_c: SensorReading<number>;
}

export interface SystemInfoMetrics {
  os_version: string;
  uptime_seconds: number;
  battery_pct: SensorReading<number>;
  charging: SensorReading<boolean>;
  power_mode: string;
  fan_speed_rpm: SensorReading<number>;
  ping_ms: SensorReading<number>;
  fps: SensorReading<number>;
  battery_time_remaining_secs: SensorReading<number>;
  battery_rate_watts: SensorReading<number>;
  battery_remaining_wh: SensorReading<number>;
  battery_max_wh: SensorReading<number>;
}

export type WidgetType =
  | 'cpu_usage'
  | 'cpu_temp'
  | 'cpu_freq'
  | 'ram_usage'
  | 'gpu_usage'
  | 'gpu_temp'
  | 'vram_usage'
  | 'net_down'
  | 'net_up'
  | 'ping'
  | 'disk_usage'
  | 'disk_rw'
  | 'battery'
  | 'system_uptime'
  | 'fan_speed'
  | 'fps'
  | 'power_usage';

export type WidgetSize = 'sm' | 'md' | 'lg';
export type WidgetDisplayStyle = 'ring' | 'value' | 'bar';
export type LayoutAlignment = 'start' | 'center' | 'end' | 'space_between';
export type LayoutOrientation = 'auto' | 'horizontal' | 'vertical';

export interface WidgetItem {
  id: string;
  widget_type: WidgetType;
  size: WidgetSize;
  style: WidgetDisplayStyle;
  accent_color: string | null;
  show_icon: boolean;
  show_label: boolean;
  show_secondary: boolean;
}

export interface NotchLayout {
  id: string;
  name: string;
  is_builtin: boolean;
  orientation: LayoutOrientation;
  alignment: LayoutAlignment;
  widgets: WidgetItem[];
  updated_at_ms: number;
}

export type WidgetCategory = 'cpu' | 'ram' | 'gpu' | 'network' | 'storage' | 'system';

export interface WidgetCatalogEntry {
  type: WidgetType;
  category: WidgetCategory;
  defaultStyle: WidgetDisplayStyle;
  supportsRing: boolean;
  supportsSecondary: boolean;
  colorKey: keyof SensorColors;
}

export const WIDGET_CATALOG: WidgetCatalogEntry[] = [
  { type: 'cpu_usage', category: 'cpu', defaultStyle: 'ring', supportsRing: true, supportsSecondary: true, colorKey: 'cpu' },
  { type: 'cpu_temp', category: 'cpu', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'temperature' },
  { type: 'cpu_freq', category: 'cpu', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'cpu' },
  { type: 'ram_usage', category: 'ram', defaultStyle: 'ring', supportsRing: true, supportsSecondary: true, colorKey: 'ram' },
  { type: 'gpu_usage', category: 'gpu', defaultStyle: 'ring', supportsRing: true, supportsSecondary: true, colorKey: 'gpu' },
  { type: 'gpu_temp', category: 'gpu', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'temperature' },
  { type: 'vram_usage', category: 'gpu', defaultStyle: 'bar', supportsRing: true, supportsSecondary: false, colorKey: 'gpu' },
  { type: 'net_down', category: 'network', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'network' },
  { type: 'net_up', category: 'network', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'network' },
  { type: 'ping', category: 'network', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'network' },
  { type: 'disk_usage', category: 'storage', defaultStyle: 'ring', supportsRing: true, supportsSecondary: true, colorKey: 'disk' },
  { type: 'disk_rw', category: 'storage', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'disk' },
  { type: 'battery', category: 'system', defaultStyle: 'value', supportsRing: true, supportsSecondary: false, colorKey: 'gpu' },
  { type: 'system_uptime', category: 'system', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'cpu' },
  { type: 'fan_speed', category: 'system', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'temperature' },
  { type: 'fps', category: 'gpu', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'gpu' },
  { type: 'power_usage', category: 'system', defaultStyle: 'value', supportsRing: false, supportsSecondary: false, colorKey: 'network' },
];

export interface AppearanceStyle {
  custom_bg_color: string | null;
  accent_color: string;
  blur_intensity: number;
  border_radius: number;
  shadow_intensity: number;
  padding: number;
  spacing: number;
  font_size: number;
  icon_size: number;
  animation_duration_ms: number;
  notch_width_override: number | null;
  notch_height_override: number | null;
}

export interface HistoryPoint {
  timestamp_ms: number;
  cpu_pct: number | null;
  ram_pct: number | null;
  gpu_pct: number | null;
  cpu_temp_c: number | null;
  gpu_temp_c: number | null;
  net_down_bps: number | null;
  net_up_bps: number | null;
}

export type HistoryRange =
  | 'one_min'
  | 'five_min'
  | 'thirty_min'
  | 'one_hour'
  | 'twenty_four_hours';

export interface HistorySummary {
  sample_count: number;
  avg_cpu_pct: number | null;
  max_cpu_pct: number | null;
  avg_ram_pct: number | null;
  max_ram_pct: number | null;
  avg_gpu_pct: number | null;
  max_gpu_pct: number | null;
  max_cpu_temp_c: number | null;
  max_gpu_temp_c: number | null;
  peak_net_down_bps: number | null;
  peak_net_up_bps: number | null;
}

export interface AnalyticsPayload {
  range: HistoryRange;
  points: HistoryPoint[];
  summary: HistorySummary;
  retention_hours: number;
  history_enabled: boolean;
}

export interface HardwareSnapshot {
  timestamp_ms: number;
  demo_mode: boolean;
  lhm_connected: boolean;
  cpu: CpuMetrics;
  ram: RamMetrics;
  gpus: GpuMetrics[];
  network_interfaces: NetworkInterfaceMetrics[];
  drives: StorageDriveMetrics[];
  system: SystemInfoMetrics;
  recent_history: HistoryPoint[];
}

export interface SensorColors {
  cpu: string;
  ram: string;
  gpu: string;
  network: string;
  temperature: string;
  disk: string;
}

export interface CompactWidgets {
  cpu: boolean;
  ram: boolean;
  gpu: boolean;
  network: boolean;
  disk: boolean;
  show_temp_labels: boolean;
  show_icons: boolean;
}

export interface EdgeOffset {
  offset_x: number;
  offset_y: number;
  custom_x: number | null;
  custom_y: number | null;
  edge_ratio?: number | null;
}

export type AlertMetric =
  | 'cpu_temp'
  | 'gpu_temp'
  | 'ram_usage'
  | 'gpu_usage'
  | 'disk_low_space'
  | 'net_speed';

export type AlertSeverity = 'warning' | 'critical';

export interface AlertRule {
  id: string;
  metric: AlertMetric;
  enabled: boolean;
  warning_threshold: number;
  critical_threshold: number;
  sound_enabled: boolean;
  windows_notification: boolean;
  temp_expand_notch: boolean;
  duration_secs: number;
  cooldown_secs: number;
}

export interface AlertConfig {
  global_enabled: boolean;
  rules: AlertRule[];
}

export interface AlertEvent {
  id: string;
  rule_id: string;
  metric: AlertMetric;
  severity: AlertSeverity;
  current_value: number;
  threshold: number;
  unit: string;
  title: string;
  message: string;
  temp_expand_notch: boolean;
  duration_secs: number;
  triggered_at_ms: number;
}

export type ProfilePresetKind =
  | 'minimal'
  | 'gaming'
  | 'productivity'
  | 'performance'
  | 'temperature'
  | 'network'
  | 'custom';

export interface NotchProfile {
  id: string;
  name: string;
  description: string;
  preset_kind: ProfilePresetKind;
  is_builtin: boolean;
  position: NotchPosition;
  layout: NotchLayout;
  sensor_colors: SensorColors;
  appearance: AppearanceStyle;
  polling_interval_ms: number;
  ui_refresh_ms: number;
  temp_unit: TempUnit;
  network_unit: NetworkUnit;
  alerts: AlertConfig;
  updated_at_ms: number;
}

export type AnalyticsWidgetWidth = 'third' | 'half' | 'two_thirds' | 'full';
export type AnalyticsWidgetHeight = 'compact' | 'standard' | 'tall';

export interface AnalyticsWidgetPref {
  id: string;
  visible: boolean;
  width?: AnalyticsWidgetWidth;
  height?: AnalyticsWidgetHeight;
}

export interface AnalyticsDashboardLayout {
  overview: AnalyticsWidgetPref[];
  charts: AnalyticsWidgetPref[];
  sensors: AnalyticsWidgetPref[];
}

export const DEFAULT_ANALYTICS_LAYOUT: AnalyticsDashboardLayout = {
  overview: [
    { id: 'capacity', visible: true, width: 'third', height: 'tall' },
    { id: 'topology', visible: true, width: 'third', height: 'standard' },
    { id: 'live_sensors', visible: true, width: 'third', height: 'standard' },
    { id: 'telemetry_chart', visible: true, width: 'third', height: 'standard' },
    { id: 'status_alerts', visible: true, width: 'third', height: 'standard' },
    { id: 'cpu_cores', visible: true, width: 'half', height: 'standard' },
    { id: 'storage_memory', visible: true, width: 'half', height: 'standard' },
  ],
  charts: [
    { id: 'combined', visible: true, width: 'third', height: 'standard' },
    { id: 'cpu', visible: true, width: 'third', height: 'standard' },
    { id: 'ram', visible: true, width: 'third', height: 'standard' },
    { id: 'gpu', visible: true, width: 'third', height: 'standard' },
    { id: 'thermal', visible: true, width: 'third', height: 'standard' },
    { id: 'network', visible: true, width: 'third', height: 'standard' },
  ],
  sensors: [
    { id: 'hardware_specs', visible: true, width: 'full', height: 'compact' },
    { id: 'sensor_matrix', visible: true, width: 'two_thirds', height: 'standard' },
    { id: 'alerts_log', visible: true, width: 'third', height: 'standard' },
    { id: 'drives_network', visible: true, width: 'full', height: 'standard' },
  ],
};

export interface AppSettings {
  theme: ThemeMode;
  studio_theme: ThemeMode;
  studio_skin: StudioSkin;
  language: Language;
  position: NotchPosition;
  monitor_name: string | null;
  scale: number;
  opacity: number;
  lock_position: boolean;
  always_on_top: boolean;
  expand_on_hover: boolean;
  expand_on_click: boolean;
  keep_expanded: boolean;
  hide_on_fullscreen: boolean;
  fullscreen_behavior?: FullscreenBehavior;
  auto_hide: boolean;
  click_through_mode: boolean;
  start_with_windows: boolean;
  demo_mode: boolean;
  polling_interval_ms: number;
  ui_refresh_ms: number;
  temp_unit: TempUnit;
  network_unit: NetworkUnit;
  selected_gpu_index: number;
  selected_network_interface: string | null;
  selected_drive_mount: string | null;
  lhm_enabled: boolean;
  lhm_url: string;
  active_layout_id: string;
  active_profile_id: string;
  alerts: AlertConfig;
  ping_enabled: boolean;
  ping_target: string;
  ping_mode: PingMode;
  history_enabled: boolean;
  history_retention_hours: number;
  ram_auto_clean_enabled: boolean;
  ram_auto_clean_threshold_pct: number;
  ram_auto_clean_cooldown_secs: number;
  persist_network_blocks: boolean;
  appearance: AppearanceStyle;
  analytics_layout?: AnalyticsDashboardLayout;
  sensor_colors: SensorColors;
  compact_widgets: CompactWidgets;
  position_offsets: Record<string, EdgeOffset>;
}

export interface MonitorInfo {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  work_x: number;
  work_y: number;
  work_width: number;
  work_height: number;
  scale_factor: number;
  is_primary: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  studio_theme: 'dark',
  studio_skin: 'syntrix',
  language: 'en',
  position: 'right_edge',
  monitor_name: null,
  scale: 1.0,
  opacity: 0.94,
  lock_position: false,
  always_on_top: true,
  expand_on_hover: true,
  expand_on_click: true,
  keep_expanded: false,
  hide_on_fullscreen: true,
  fullscreen_behavior: 'auto_hide',
  auto_hide: false,
  click_through_mode: false,
  start_with_windows: false,
  demo_mode: false,
  polling_interval_ms: 1000,
  ui_refresh_ms: 1000,
  temp_unit: 'celsius',
  network_unit: 'bytes_per_sec',
  selected_gpu_index: 0,
  selected_network_interface: null,
  selected_drive_mount: null,
  lhm_enabled: false,
  lhm_url: 'http://127.0.0.1:8085/data.json',
  active_layout_id: 'default',
  active_profile_id: 'custom',
  alerts: {
    global_enabled: true,
    rules: [
      { id: 'rule-cpu-temp', metric: 'cpu_temp', enabled: true, warning_threshold: 80, critical_threshold: 92, sound_enabled: true, windows_notification: true, temp_expand_notch: true, duration_secs: 6, cooldown_secs: 60 },
      { id: 'rule-gpu-temp', metric: 'gpu_temp', enabled: true, warning_threshold: 78, critical_threshold: 88, sound_enabled: true, windows_notification: true, temp_expand_notch: true, duration_secs: 6, cooldown_secs: 60 },
      { id: 'rule-ram-usage', metric: 'ram_usage', enabled: true, warning_threshold: 85, critical_threshold: 95, sound_enabled: false, windows_notification: true, temp_expand_notch: true, duration_secs: 6, cooldown_secs: 90 },
      { id: 'rule-gpu-usage', metric: 'gpu_usage', enabled: false, warning_threshold: 90, critical_threshold: 98, sound_enabled: false, windows_notification: false, temp_expand_notch: false, duration_secs: 5, cooldown_secs: 120 },
      { id: 'rule-disk-low', metric: 'disk_low_space', enabled: true, warning_threshold: 15, critical_threshold: 5, sound_enabled: false, windows_notification: true, temp_expand_notch: true, duration_secs: 8, cooldown_secs: 300 },
      { id: 'rule-net-speed', metric: 'net_speed', enabled: false, warning_threshold: 50, critical_threshold: 100, sound_enabled: false, windows_notification: false, temp_expand_notch: false, duration_secs: 5, cooldown_secs: 60 },
    ],
  },
  ping_enabled: false,
  ping_target: '1.1.1.1:443',
  ping_mode: 'auto',
  history_enabled: true,
  history_retention_hours: 24,
  ram_auto_clean_enabled: false,
  ram_auto_clean_threshold_pct: 85,
  ram_auto_clean_cooldown_secs: 120,
  persist_network_blocks: false,
  appearance: {
    custom_bg_color: null,
    accent_color: '#38BDF8',
    blur_intensity: 16,
    border_radius: 20,
    shadow_intensity: 0.55,
    padding: 8,
    spacing: 10,
    font_size: 11,
    icon_size: 10,
    animation_duration_ms: 240,
    notch_width_override: null,
    notch_height_override: null,
  },
  analytics_layout: DEFAULT_ANALYTICS_LAYOUT,
  sensor_colors: {
    cpu: '#38BDF8',
    ram: '#A78BFA',
    gpu: '#34D399',
    network: '#FBBF24',
    temperature: '#FB7185',
    disk: '#60A5FA',
  },
  compact_widgets: {
    cpu: true,
    ram: true,
    gpu: true,
    network: true,
    disk: false,
    show_temp_labels: true,
    show_icons: true,
  },
  position_offsets: {},
};

export const DEFAULT_LAYOUTS: NotchLayout[] = [
  {
    id: 'default',
    name: 'Default Telemetry',
    is_builtin: true,
    orientation: 'auto',
    alignment: 'center',
    widgets: [
      { id: 'w-cpu', widget_type: 'cpu_usage', size: 'md', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: true },
      { id: 'w-ram', widget_type: 'ram_usage', size: 'md', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-gpu', widget_type: 'gpu_usage', size: 'md', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: true },
      { id: 'w-net-down', widget_type: 'net_down', size: 'sm', style: 'value', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-net-up', widget_type: 'net_up', size: 'sm', style: 'value', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
    ],
    updated_at_ms: 0,
  },
  {
    id: 'minimal',
    name: 'Minimal Pill',
    is_builtin: true,
    orientation: 'auto',
    alignment: 'center',
    widgets: [
      { id: 'w-min-cpu', widget_type: 'cpu_usage', size: 'sm', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-min-ram', widget_type: 'ram_usage', size: 'sm', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
    ],
    updated_at_ms: 0,
  },
  {
    id: 'full-vitals',
    name: 'Full System Vitals',
    is_builtin: true,
    orientation: 'auto',
    alignment: 'space_between',
    widgets: [
      { id: 'w-fv-cpu', widget_type: 'cpu_usage', size: 'sm', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-fv-cpu-t', widget_type: 'cpu_temp', size: 'sm', style: 'value', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-fv-ram', widget_type: 'ram_usage', size: 'sm', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-fv-gpu', widget_type: 'gpu_usage', size: 'sm', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-fv-gpu-t', widget_type: 'gpu_temp', size: 'sm', style: 'value', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-fv-disk', widget_type: 'disk_usage', size: 'sm', style: 'ring', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
      { id: 'w-fv-bat', widget_type: 'battery', size: 'sm', style: 'value', accent_color: null, show_icon: true, show_label: true, show_secondary: false },
    ],
    updated_at_ms: 0,
  },
];

export const DEFAULT_PROFILES: NotchProfile[] = (
  [
    ['minimal', 'Minimal', 'Ultra-slim pill showing only CPU and RAM rings.', 'minimal', 'right_edge', DEFAULT_LAYOUTS[1]],
    ['gaming', 'Gaming', 'Top Dynamic Island tracking GPU, CPU, VRAM, and thermals.', 'gaming', 'top_center', DEFAULT_LAYOUTS[0]],
    ['productivity', 'Productivity', 'Balanced side pill with CPU, RAM, Disk, and Battery.', 'productivity', 'right_edge', DEFAULT_LAYOUTS[0]],
    ['performance', 'Performance', 'High-frequency telemetry for CPU, clocks, RAM, GPU, and Disk R/W.', 'performance', 'top_center', DEFAULT_LAYOUTS[2]],
    ['temperature', 'Temperature Monitoring', 'Thermal-focused view for CPU, GPU, and fan speed monitoring.', 'temperature', 'right_edge', DEFAULT_LAYOUTS[2]],
    ['network', 'Network Monitoring', 'Live download, upload, and latency overview.', 'network', 'top_right', DEFAULT_LAYOUTS[0]],
    ['custom', 'Custom', 'Default customizable profile using your active telemetry layout.', 'custom', 'right_edge', DEFAULT_LAYOUTS[0]],
  ] as const
).map(([id, name, description, preset_kind, position, layout]) => ({
  id,
  name,
  description,
  preset_kind,
  is_builtin: true,
  position,
  layout,
  sensor_colors: DEFAULT_SETTINGS.sensor_colors,
  appearance: DEFAULT_SETTINGS.appearance,
  polling_interval_ms: preset_kind === 'gaming' || preset_kind === 'performance' ? 500 : 1000,
  ui_refresh_ms: preset_kind === 'gaming' || preset_kind === 'performance' ? 500 : 1000,
  temp_unit: 'celsius',
  network_unit: preset_kind === 'network' || preset_kind === 'gaming' ? 'bits_per_sec' : 'bytes_per_sec',
  alerts: DEFAULT_SETTINGS.alerts,
  updated_at_ms: 0,
}));
