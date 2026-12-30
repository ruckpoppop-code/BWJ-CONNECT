import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react';

const NY_BANNER_ACK_KEY = 'bwj_ny_2027_banner_ack_v1';

interface UpdateHighlight {
  title: string;
  detail: string;
}

const NEW_YEAR_UPDATES: UpdateHighlight[] = [
  {
    title: 'ตารางจูนเวลาฉีดน้ำมัน (ms) & โหมดจูนตอนสตาร์ท',
    detail: 'เพิ่มแท็บปรับเวลาเปิดหัวฉีด (ms) พร้อมโหมดตามรอบสด (Live Follow) ให้กด +/- ช่องที่เครื่องกำลังวิ่งได้ทันที',
  },
  {
    title: 'เกจ์ AFR / Lambda เรืองแสงตามโซน',
    detail: 'ไล่เฉดสีและกระพริบเรืองแสงนุ่มนวลอัตโนมัติเมื่อส่วนผสมเข้าโซนแรงบิดหรือสมดุลที่เหมาะสม',
  },
  {
    title: 'เกจ์ Defi คู่ & แสงเลเซอร์อัดไฟล์',
    detail: 'แสดงแรงดันแบต (V) และเปอร์เซ็นต์การอัดไฟล์พร้อมเข็มวิ่งแบบเรียลไทม์ทั้งสาย OTG และไร้สาย',
  },
  {
    title: 'รองรับการเชื่อมต่อ ESP32 BLE',
    detail: 'เชื่อมต่อและอัดไฟล์ผ่าน Bluetooth Low Energy (BWJ-FLASH-BLE) / Wi-Fi ได้คล่องตัวขึ้น',
  },
  {
    title: 'ปุ่มจดจำรหัสเข้าใช้งานอัตโนมัติ',
    detail: 'เปิดหรือปิดการจำคีย์/เบอร์โทรได้เองในหน้าล็อกอิน พร้อมปุ่มล้างข้อมูลที่จำไว้',
  },
  {
    title: 'ตัวตรวจสอบข้อมูลคีย์ระยะยาว (>15 วัน)',
    detail: 'บันทึกและติดตามคีย์ที่ออกหรือเปิดใช้งานเกิน 15 วันอัตโนมัติในหน้าผู้ดูแลระบบ',
  },
];

export interface NewYearAnnouncementBannerProps {
  variant?: 'full' | 'compact';
  forceOpen?: boolean;
  onDismiss?: () => void;
}

export const NewYearAnnouncementBanner: React.FC<NewYearAnnouncementBannerProps> = ({
  variant = 'full',
  forceOpen = false,
  onDismiss,
}) => {
  const [acknowledged, setAcknowledged] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(NY_BANNER_ACK_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [expanded, setExpanded] = useState<boolean>(variant === 'full');

  const isVisible = forceOpen || !acknowledged;
  if (!isVisible) return null;

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(NY_BANNER_ACK_KEY, 'true');
    } catch {
      // ignore
    }
    setAcknowledged(true);
    onDismiss?.();
  };

  if (variant === 'compact') {
    return (
      <section
        aria-label="ประกาศสวัสดีปีใหม่ 2570"
        className="relative overflow-hidden rounded-xl border border-amber-400/45 bg-[#070b09]"
      >
        <img
          src="/images/new-year-ecu-banner.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover object-right opacity-45"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#040907]/95 via-[#06100b]/85 to-[#06100b]/55"
          aria-hidden="true"
        />
        <div className="relative p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-semibold tracking-wider text-amber-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>สวัสดีปีใหม่ 2570 · 2027</span>
              </p>
              <h2 className="font-display text-sm font-bold text-white leading-snug">
                ขอให้ลูกค้าและช่างทุกท่านเฮงๆ รวยๆ งานล้นอู่ รถแรง จูนเนียน ปลอดภัยทุกเส้นทางครับ
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="ปิดประกาศปีใหม่"
              className="rounded-lg p-1 text-neutral-400 hover:text-white hover:bg-black/40 transition-colors shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 transition-colors"
          >
            <span>{expanded ? 'ซ่อนรายการอัปเดตล่าสุด' : `ดูสิ่งที่อัปเดตล่าสุด (${NEW_YEAR_UPDATES.length} รายการ)`}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {expanded && (
            <ul className="space-y-1.5 border-t border-amber-400/20 pt-2.5 text-[11px] text-neutral-200 leading-relaxed">
              {NEW_YEAR_UPDATES.map((item) => (
                <li key={item.title} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="text-amber-100">{item.title}</strong>
                    <span className="text-neutral-400"> · {item.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="ประกาศสวัสดีปีใหม่ 2570 และอัปเดตล่าสุด"
      className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-[#050807] shadow-[0_24px_60px_-18px_rgba(0,0,0,0.9)]"
    >
      <img
        src="/images/new-year-ecu-banner.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-right opacity-70"
      />
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#030705]/95 via-[#050c09]/88 to-[#050c09]/45"
        aria-hidden="true"
      />
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-amber-300/80 via-emerald-300/40 to-transparent"
        aria-hidden="true"
      />

      <div className="relative p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-amber-300 font-semibold">
              <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
              <span>สวัสดีปีใหม่ 2570</span>
              <span aria-hidden="true" className="text-amber-300/45">·</span>
              <span className="text-emerald-300">BWJ REMAP</span>
              <span aria-hidden="true" className="text-amber-300/45">·</span>
              <span className="text-neutral-300 font-normal">อัปเดตต้อนรับปี 2027</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
              Happy New Year 2027 — ขอบคุณลูกค้าและช่างทุกท่านที่ไว้วางใจกันตลอดมา
            </h2>
            <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
              ขออวยพรให้ปีใหม่นี้ทุกท่านสุขภาพแข็งแรง กิจการรุ่งเรือง งานล้นอู่ ขับขี่ปลอดภัยทุกเส้นทาง
              จูนรถคันไหนก็เนียน จบไว แรงทันใจตลอดปีครับ
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDismiss}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-bold text-[#090703] transition-colors min-h-[40px] whitespace-nowrap"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>รับทราบและปิดป้าย</span>
            </button>
          </div>
        </div>

        <div className="border-t border-amber-300/20 pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-amber-200">
              สิ่งที่อัปเดตใหม่ในรอบนี้
            </p>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-300 hover:text-white transition-colors"
            >
              <span>{expanded ? 'ย่อรายการ' : 'แสดงทั้งหมด'}</span>
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {expanded && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3">
              {NEW_YEAR_UPDATES.map((item, idx) => (
                <div
                  key={item.title}
                  className="border-l-2 border-amber-300/55 pl-3 space-y-0.5"
                >
                  <p className="text-xs font-bold text-white">
                    <span className="font-mono-num text-amber-300 mr-1.5">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    {item.title}
                  </p>
                  <p className="text-[11px] text-neutral-300 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
