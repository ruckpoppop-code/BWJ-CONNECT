import React, { useRef, useState } from 'react';
import { ImagePlus, Palette, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import {
  CUSTOMIZABLE_MENU_ORDER,
  CustomizableMenuId,
  DEFAULT_MENU_COLORS,
  DEFAULT_TABLE_GRADIENT,
  MENU_ACCENT_PRESETS,
  MenuThemeColorMap,
  TABLE_GRADIENT_PRESETS,
  TableColorGradientConfig,
  getTableGradientCellStyle,
} from '../utils/themeColors';
import {
  CustomBackgroundConfig,
  CustomBackgroundMode,
  DEFAULT_CUSTOM_BACKGROUND,
  processUploadedLogoFile,
} from '../utils/customBackground';

interface MenuThemeCustomizerPanelProps {
  activeMenuId: CustomizableMenuId;
  menuColors: MenuThemeColorMap;
  onChangeMenuColor: (menuId: CustomizableMenuId, hex: string) => void;
  onApplyColorToAll: (hex: string) => void;
  onResetAllColors: () => void;
  onClose?: () => void;
}

export const MenuThemeCustomizerPanel: React.FC<MenuThemeCustomizerPanelProps> = ({
  activeMenuId,
  menuColors,
  onChangeMenuColor,
  onApplyColorToAll,
  onResetAllColors,
  onClose,
}) => {
  const [targetMenuId, setTargetMenuId] = useState<CustomizableMenuId>(activeMenuId);
  const selectedHex = menuColors[targetMenuId] ?? DEFAULT_MENU_COLORS[targetMenuId];
  const selectedMeta =
    CUSTOMIZABLE_MENU_ORDER.find((m) => m.id === targetMenuId) ??
    CUSTOMIZABLE_MENU_ORDER[0];

  return (
    <section
      aria-label="กำหนดสีหัวข้อ 1-5"
      className="carbon-panel rounded-2xl border border-emerald-500/35 p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="h-4 w-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-white truncate">
              กำหนดสีแต่ละหัวข้อเอง (หน้าหลัก &amp; เมนู 1–5)
            </h3>
            <p className="text-[11px] text-neutral-400 truncate">
              เลือกหัวข้อแล้วแตะสีที่ชอบ หรือกดเลือกสีอิสระ ระบบจะบันทึกสีแยกให้ทุกหัวข้อ
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างเลือกสี"
            className="rounded-lg border border-emerald-500/25 bg-[#05080a] p-1.5 text-neutral-300 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Menu 0-6 Selector Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CUSTOMIZABLE_MENU_ORDER.map((item) => {
          const itemHex = menuColors[item.id] ?? DEFAULT_MENU_COLORS[item.id];
          const isEditing = targetMenuId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTargetMenuId(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                isEditing
                  ? 'border-white bg-[#0a0d12] text-white font-bold'
                  : 'border-white/15 bg-[#05070a]/90 text-neutral-300 hover:border-white/35 hover:text-white'
              }`}
            >
              <span
                className="h-3 w-3 rounded-sm shrink-0 border border-white/25"
                style={{ backgroundColor: itemHex }}
                aria-hidden="true"
              />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Selected Menu Color Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-neutral-300">
            <span>กำลังตั้งสี:</span>
            <strong className="text-white">{selectedMeta.title}</strong>
            <span className="font-mono-num text-[11px] text-neutral-400 uppercase">
              {selectedHex}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {MENU_ACCENT_PRESETS.map((preset) => {
              const isChosen =
                selectedHex.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeMenuColor(targetMenuId, preset.hex)}
                  title={preset.label}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                    isChosen
                      ? 'border-white bg-white/10 text-white font-bold'
                      : 'border-white/15 bg-[#05070a] text-neutral-300 hover:border-white/40 hover:text-white'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-sm shrink-0 border border-white/20"
                    style={{ backgroundColor: preset.hex }}
                    aria-hidden="true"
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}

            <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg border border-white/20 bg-[#05070a] px-2.5 py-1 text-xs font-semibold text-neutral-200 hover:border-white/45 min-h-[36px] whitespace-nowrap shrink-0">
              <input
                type="color"
                aria-label={`เลือกสีอิสระสำหรับ ${selectedMeta.title}`}
                value={selectedHex}
                onChange={(e) => onChangeMenuColor(targetMenuId, e.target.value)}
                className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span>กำหนดสีเอง</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onApplyColorToAll(selectedHex)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>ใช้สีนี้ทุกหัวข้อ (1–5)</span>
          </button>

          <button
            type="button"
            onClick={onResetAllColors}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#05070a] hover:border-white/35 px-3 py-2 text-xs font-semibold text-neutral-300 hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>คืนค่าเดิม</span>
          </button>
        </div>
      </div>
    </section>
  );
};

interface TableGradientCustomizerPanelProps {
  config: TableColorGradientConfig;
  onChange: (next: TableColorGradientConfig) => void;
  onClose?: () => void;
}

const PREVIEW_POSITIONS = [-1, -0.65, -0.32, 0, 0.32, 0.65, 1];
const PREVIEW_LABELS = ['หนาสุด', 'หนา', 'ค่อนหนา', 'พอดี', 'ค่อนบาง', 'บาง', 'บางสุด'];

export const TableGradientCustomizerPanel: React.FC<
  TableGradientCustomizerPanelProps
> = ({ config, onChange, onClose }) => {
  return (
    <div className="border-t border-purple-500/25 bg-[#050409]/95 px-3.5 py-3 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-purple-300 shrink-0" />
          <span className="font-bold text-white">
            กำหนดสีตารางเอง · ไล่เฉดสี หนา – พอดี – บาง
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_TABLE_GRADIENT })}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#09080f] px-2.5 py-1 text-[11px] font-semibold text-neutral-300 hover:text-white whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3 w-3" />
            <span>คืนค่ามาตรฐาน</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-white/15 bg-[#09080f] px-2 py-1 text-[11px] text-neutral-300 hover:text-white"
            >
              ปิด
            </button>
          )}
        </div>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {TABLE_GRADIENT_PRESETS.map((preset) => {
          const isActive =
            config.richColor.toLowerCase() === preset.richColor.toLowerCase() &&
            config.idealColor.toLowerCase() === preset.idealColor.toLowerCase() &&
            config.leanColor.toLowerCase() === preset.leanColor.toLowerCase();
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                onChange({
                  presetId: preset.id,
                  richColor: preset.richColor,
                  idealColor: preset.idealColor,
                  leanColor: preset.leanColor,
                  intensityPct: preset.intensityPct,
                })
              }
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-white bg-white/10 text-white font-bold'
                  : 'border-white/15 bg-[#09080f] text-neutral-300 hover:border-white/35 hover:text-white'
              }`}
            >
              <span
                className="h-2.5 w-8 rounded-sm border border-white/20 shrink-0"
                style={{
                  background: `linear-gradient(to right, ${preset.richColor}, ${preset.idealColor}, ${preset.leanColor})`,
                }}
                aria-hidden="true"
              />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3 Stop Color Pickers (Rich / Ideal / Lean) + Intensity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <label className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-[#09080f] px-3 py-2 cursor-pointer">
          <div>
            <span className="block text-[11px] font-bold text-white">
              สีฝั่งหนา (+ / Rich)
            </span>
            <span className="block font-mono-num text-[10px] text-neutral-400 uppercase">
              {config.richColor}
            </span>
          </div>
          <input
            type="color"
            aria-label="สีฝั่งหนา"
            value={config.richColor}
            onChange={(e) =>
              onChange({ ...config, presetId: 'custom', richColor: e.target.value })
            }
            className="h-8 w-10 cursor-pointer rounded border border-white/20 bg-transparent p-0"
          />
        </label>

        <label className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-[#09080f] px-3 py-2 cursor-pointer">
          <div>
            <span className="block text-[11px] font-bold text-white">
              สีโซนพอดี (0 / Ideal)
            </span>
            <span className="block font-mono-num text-[10px] text-neutral-400 uppercase">
              {config.idealColor}
            </span>
          </div>
          <input
            type="color"
            aria-label="สีโซนพอดี"
            value={config.idealColor}
            onChange={(e) =>
              onChange({ ...config, presetId: 'custom', idealColor: e.target.value })
            }
            className="h-8 w-10 cursor-pointer rounded border border-white/20 bg-transparent p-0"
          />
        </label>

        <label className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-[#09080f] px-3 py-2 cursor-pointer">
          <div>
            <span className="block text-[11px] font-bold text-white">
              สีฝั่งบาง (- / Lean)
            </span>
            <span className="block font-mono-num text-[10px] text-neutral-400 uppercase">
              {config.leanColor}
            </span>
          </div>
          <input
            type="color"
            aria-label="สีฝั่งบาง"
            value={config.leanColor}
            onChange={(e) =>
              onChange({ ...config, presetId: 'custom', leanColor: e.target.value })
            }
            className="h-8 w-10 cursor-pointer rounded border border-white/20 bg-transparent p-0"
          />
        </label>

        <div className="flex flex-col justify-center gap-1 rounded-lg border border-white/15 bg-[#09080f] px-3 py-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-neutral-200">ความเข้มสีตาราง</span>
            <span className="font-mono-num font-bold text-white">
              {config.intensityPct}%
            </span>
          </div>
          <input
            type="range"
            min={35}
            max={100}
            step={2}
            value={config.intensityPct}
            onChange={(e) =>
              onChange({
                ...config,
                intensityPct: parseInt(e.target.value, 10),
              })
            }
            className="w-full accent-purple-400 cursor-pointer"
          />
        </div>
      </div>

      {/* Live 7-Step Shading Preview */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-neutral-400">
          <span>ตัวอย่างการไล่เฉดสีในช่องตารางจริง</span>
          <span>หนา → พอดี → บาง</span>
        </div>
        <div className="grid grid-cols-7 gap-1 font-mono-num text-[10px] font-bold">
          {PREVIEW_POSITIONS.map((pos, idx) => {
            const st = getTableGradientCellStyle(pos, config);
            return (
              <div
                key={idx}
                className="rounded-md border px-1 py-1.5 text-center truncate"
                style={{
                  backgroundColor: st.backgroundColor,
                  color: st.color,
                  borderColor: st.borderColor,
                }}
              >
                {PREVIEW_LABELS[idx]}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface BackgroundLogoCustomizerPanelProps {
  config: CustomBackgroundConfig;
  onChange: (next: CustomBackgroundConfig) => void;
  onClose?: () => void;
}

const BG_MODE_OPTIONS: { id: CustomBackgroundMode; label: string }[] = [
  { id: 'contain', label: 'ตรงกลาง (พอดีโลโก้)' },
  { id: 'cover', label: 'เต็มพื้นหลัง' },
  { id: 'tile', label: 'เรียงลายพื้นหลัง' },
];

export const BackgroundLogoCustomizerPanel: React.FC<
  BackgroundLogoCustomizerPanelProps
> = ({ config, onChange, onClose }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setIsProcessing(true);
    try {
      const dataUrl = await processUploadedLogoFile(file);
      onChange({
        ...config,
        imageDataUrl: dataUrl,
        fileName: file.name,
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปภาพได้'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <section
      aria-label="ใส่โลโก้พื้นหลังตัวเอง"
      className="carbon-panel rounded-2xl border border-emerald-500/35 p-4 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <ImagePlus className="h-4 w-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-white truncate">
              โลโก้พื้นหลังร้าน / พื้นหลังตัวเอง
            </h3>
            <p className="text-[11px] text-neutral-400 truncate">
              อัปโหลดรูปโลโก้ของลูกค้ามาแสดงเป็นพื้นหลังแอป พร้อมปรับขนาดและความชัดได้ทันที
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างตั้งค่าพื้นหลัง"
            className="rounded-lg border border-emerald-500/25 bg-[#05080a] p-1.5 text-neutral-300 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-14 w-20 shrink-0 rounded-xl border border-emerald-500/25 bg-[#040709] flex items-center justify-center overflow-hidden">
            {config.imageDataUrl ? (
              <img
                src={config.imageDataUrl}
                alt={config.fileName || 'โลโก้พื้นหลังของลูกค้า'}
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <ImagePlus className="h-5 w-5 text-neutral-500" />
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <span className="block text-xs font-bold text-white truncate">
              {config.imageDataUrl
                ? config.fileName || 'ใช้งานโลโก้พื้นหลังส่วนตัว'
                : 'ยังไม่ได้ใส่โลโก้พื้นหลัง (ใช้ลายคาร์บอนเริ่มต้น)'}
            </span>
            <span className="block text-[11px] text-neutral-400">
              รองรับไฟล์ PNG พื้นใส, JPG, WEBP หรือ SVG · บันทึกติดเครื่องอัตโนมัติ
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-[#030605] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isProcessing
                ? 'กำลังประมวลผลรูป...'
                : config.imageDataUrl
                ? 'เปลี่ยนรูปโลโก้พื้นหลัง'
                : 'เลือกรูปโลโก้ตัวเอง'}
            </span>
          </button>

          {config.imageDataUrl && (
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_CUSTOM_BACKGROUND })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 px-3 py-2 text-xs font-semibold text-red-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>ลบพื้นหลัง</span>
            </button>
          )}
        </div>
      </div>

      {uploadError && (
        <div className="rounded-lg border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200">
          {uploadError}
        </div>
      )}

      {config.imageDataUrl && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-emerald-500/20">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-neutral-300">
              รูปแบบการจัดวาง
            </span>
            <div className="flex flex-wrap gap-1.5">
              {BG_MODE_OPTIONS.map((opt) => {
                const active = config.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange({ ...config, mode: opt.id })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 font-bold'
                        : 'border-white/15 bg-[#05070a] text-neutral-300 hover:border-white/35'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-center gap-1.5 rounded-lg border border-white/15 bg-[#05070a] px-3 py-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-neutral-200">ความชัดโลโก้พื้นหลัง</span>
              <span className="font-mono-num font-bold text-white">
                {config.opacityPct}%
              </span>
            </div>
            <input
              type="range"
              aria-label="ความชัดโลโก้พื้นหลัง"
              min={10}
              max={85}
              step={1}
              value={config.opacityPct}
              onChange={(e) =>
                onChange({
                  ...config,
                  opacityPct: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </div>

          <div className="flex flex-col justify-center gap-1.5 rounded-lg border border-white/15 bg-[#05070a] px-3 py-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-neutral-200">
                {config.mode === 'cover' ? 'ขยายพื้นหลัง' : 'ขนาดโลโก้'}
              </span>
              <span className="font-mono-num font-bold text-white">
                {config.scalePct}%
              </span>
            </div>
            <input
              type="range"
              aria-label="ขนาดโลโก้พื้นหลัง"
              min={35}
              max={140}
              step={5}
              value={config.scalePct}
              onChange={(e) =>
                onChange({
                  ...config,
                  scalePct: parseInt(e.target.value, 10),
                })
              }
              className="w-full accent-emerald-400 cursor-pointer"
            />
          </div>
        </div>
      )}
    </section>
  );
};

