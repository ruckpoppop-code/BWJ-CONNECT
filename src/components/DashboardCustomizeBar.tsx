import React, { useState } from 'react';
import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  LayoutGrid,
  RotateCcw,
  Rows3,
} from 'lucide-react';
import {
  DASHBOARD_WIDGET_META,
  DashboardDisplayMode,
  DashboardLayoutState,
  DashboardWidgetId,
  SENSOR_CHART_META,
  SensorChartId,
} from '../lib/dashboardLayout';

interface DashboardCustomizeBarProps {
  layout: DashboardLayoutState;
  isAdmin: boolean;
  isEditing: boolean;
  onToggleEditing: () => void;
  onSetDisplayMode: (mode: DashboardDisplayMode) => void;
  onSetGridColumns: (cols: 1 | 2) => void;
  onToggleWidgetVisibility: (id: DashboardWidgetId) => void;
  onToggleChartVisibility: (id: SensorChartId) => void;
  onResetLayout: () => void;
}

const DISPLAY_MODE_OPTIONS: Array<{ id: DashboardDisplayMode; label: string }> = [
  { id: 'standard', label: 'มาตรฐาน' },
  { id: 'compact', label: 'กะทัดรัด' },
  { id: 'wide', label: 'เต็มจอกราฟใหญ่' },
];

export const DashboardCustomizeBar: React.FC<DashboardCustomizeBarProps> = ({
  layout,
  isAdmin,
  isEditing,
  onToggleEditing,
  onSetDisplayMode,
  onSetGridColumns,
  onToggleWidgetVisibility,
  onToggleChartVisibility,
  onResetLayout,
}) => {
  const [manageTab, setManageTab] = useState<'widgets' | 'charts'>('widgets');

  const availableWidgets = layout.widgets.filter(
    (w) => w.id !== 'admin_banner' || isAdmin
  );
  const hiddenWidgetCount = availableWidgets.filter((w) => !w.visible).length;
  const hiddenChartCount = layout.sensorCharts.filter((c) => !c.visible).length;

  return (
    <div className="rounded-2xl border border-emerald-500/20 bg-[#05100b]/85 px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-neutral-200 whitespace-nowrap">
            โหมดการแสดงผล
          </span>
          <div
            role="group"
            aria-label="เลือกโหมดการแสดงผลแดชบอร์ด"
            className="inline-flex items-center gap-1 rounded-lg bg-black/50 p-1 border border-white/10"
          >
            {DISPLAY_MODE_OPTIONS.map((opt) => {
              const active = layout.displayMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSetDisplayMode(opt.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                    active
                      ? 'bg-emerald-500 text-[#030a06]'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="จำนวนคอลัมน์วิดเจ็ต"
            className="hidden lg:inline-flex items-center gap-1 rounded-lg bg-black/50 p-1 border border-white/10"
          >
            <button
              type="button"
              onClick={() => onSetGridColumns(1)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[34px] ${
                layout.gridColumns === 1
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="เรียงวิดเจ็ต 1 คอลัมน์"
            >
              <Rows3 className="h-3.5 w-3.5 shrink-0" />
              <span>1 แถว</span>
            </button>
            <button
              type="button"
              onClick={() => onSetGridColumns(2)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[34px] ${
                layout.gridColumns === 2
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="เรียงวิดเจ็ต 2 คอลัมน์"
            >
              <Columns2 className="h-3.5 w-3.5 shrink-0" />
              <span>2 คอลัมน์</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isEditing && (
            <button
              type="button"
              onClick={onResetLayout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-semibold text-neutral-200 transition-colors whitespace-nowrap min-h-[40px]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span>รีเซ็ตค่าเริ่มต้น</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleEditing}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap min-h-[40px] ${
              isEditing
                ? 'bg-emerald-500 hover:bg-emerald-400 text-[#030a06]'
                : 'border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-200'
            }`}
          >
            {isEditing ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>เสร็จสิ้นการจัดเรียง</span>
              </>
            ) : (
              <>
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                <span>จัดเรียงวิดเจ็ตและกราฟ</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isEditing && (
        <div className="border-t border-emerald-500/20 pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg bg-black/50 p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setManageTab('widgets')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[34px] ${
                  manageTab === 'widgets'
                    ? 'bg-white/15 text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                วิดเจ็ตหลัก
                {hiddenWidgetCount > 0 ? ` (ซ่อน ${hiddenWidgetCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setManageTab('charts')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[34px] ${
                  manageTab === 'charts'
                    ? 'bg-white/15 text-white'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                กราฟเซ็นเซอร์
                {hiddenChartCount > 0 ? ` (ซ่อน ${hiddenChartCount})` : ''}
              </button>
            </div>
            <p className="text-xs text-neutral-400">
              ลากวางที่แถบหัววิดเจ็ต หรือกดลูกศรขึ้น-ลงเพื่อสลับตำแหน่ง · บันทึกอัตโนมัติ
            </p>
          </div>

          {manageTab === 'widgets' ? (
            <div className="flex flex-wrap items-center gap-2">
              {availableWidgets.map((w) => {
                const meta = DASHBOARD_WIDGET_META[w.id];
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onToggleWidgetVisibility(w.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors min-h-[36px] ${
                      w.visible
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                        : 'border-white/10 bg-black/40 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {w.visible ? (
                      <Eye className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {layout.sensorCharts.map((c) => {
                const meta = SENSOR_CHART_META[c.id];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onToggleChartVisibility(c.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors min-h-[36px] ${
                      c.visible
                        ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                        : 'border-white/10 bg-black/40 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {c.visible ? (
                      <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
