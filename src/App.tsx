import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Cable,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  FileCode2,
  Home,
  KeyRound,
  Link2,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { AccessExpiredScreen } from './components/AccessExpiredScreen';
import { AccessGateScreen } from './components/AccessGateScreen';
import { useAccess } from './components/AccessProvider';
import { AdminCodeConsolePage } from './components/AdminCodeConsolePage';
import { NotificationCenterPage } from './components/NotificationCenterPage';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  LoadedBinEntry,
  Menu1Vault,
  Menu2Dtc,
  Menu3Sensors,
  Menu4Tuning,
} from './components/RemapMenus';
import {
  HONDA_MODEL_FAMILIES,
  INITIAL_DTC_CODES_BY_MODEL,
  MENU_DEFINITIONS,
  getHondaFamilyFromCode,
} from './data/seedData';
import { useBwjTelemetry } from './hooks/useBwjTelemetry';
import { useKlineAutoConnect } from './hooks/useKlineAutoConnect';
import {
  HondaTuneSpec,
  findHondaTuneSpec,
  generateTunableHondaRom,
} from './lib/hondaBinLibrary';
import { AttachInfoResult } from './lib/hondaEcuFlash';
import {
  evaluateXdfEquation,
  invertXdfEquation,
  readNumberFromBin,
  writeNumberToBin,
  writeXdfTableCell,
} from './lib/xdfParser';
import {
  BwjSatelliteRun,
  DtcFaultCode,
  EcuProfile,
  FuelMixUnit,
  MapTableData,
  MenuId,
  ModelBinXdfWorkspace,
  SensorDisableFlags,
  TuneFileItem,
} from './types/remap';
import {
  createEmptyBinWorkspace,
  formatDistance,
  getModelFlagsFallback,
  getModelMapFallback,
  loadActiveEcuCode,
  loadBwjRuns,
  loadDtcCodesByModel,
  loadEcuProfiles,
  loadFuelMixUnit,
  loadMapTablesByModel,
  loadSensorFlagsByModel,
  loadTuneFiles,
  saveActiveEcuCode,
  saveBwjRuns,
  saveDtcCodesByModel,
  saveEcuProfiles,
  saveFuelMixUnit,
  saveMapTablesByModel,
  saveSensorFlagsByModel,
  saveTuneFiles,
  scaleRpmBinsForRevLimit,
} from './utils/storage';

const MENU_SIMPLE_HINTS: Record<MenuId, string> = {
  home: 'หน้าหลัก & จับระยะ GPS',
  menu4_tuning: 'ปรับน้ำมัน-ไฟ ปลดรอบ และอัดไฟล์ลงกล่อง',
  menu2_dtc: 'สแกนดูอาการเสียและลบไฟโชว์รูปเครื่อง',
  menu3_sensors: 'ตารางช่อง AF และดูค่ารอบ คันเร่ง ความร้อน สดๆ',
  menu1_vault: 'เลือกไฟล์ .bin แล้วกดอัดเข้ากล่องได้เลย',
  admin_console: 'สร้างรหัส 10 วันส่งให้ลูกค้าที่ทักเข้ามาและตรวจสอบเวลาใช้งาน',
  notifications: 'ศูนย์แจ้งเตือนรหัส 10 วัน ประกาศแอดมิน และสถานะกล่อง ECU',
};

export default function App() {
  const { session, accessState } = useAccess();

  return (
    <>
      {!session ? (
        <AccessGateScreen />
      ) : !accessState.isAccessAllowed ? (
        <AccessExpiredScreen />
      ) : (
        <UnlockedRemapApp />
      )}
      <OfflineIndicator />
    </>
  );
}

function UnlockedRemapApp() {
  const { session, systemConfig, shareUrl, accessState, signOut } = useAccess();
  const [activeMenu, setActiveMenu] = useState<MenuId>('home');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [acknowledgedAnnouncementKey, setAcknowledgedAnnouncementKey] = useState<string>('');

  const currentAnnouncementKey = useMemo(() => {
    const text = systemConfig?.announcement?.trim() || '';
    if (!text) return '';
    return `${systemConfig?.updatedAtMs ?? 0}:${text}`;
  }, [systemConfig]);

  useEffect(() => {
    if (!session?.code) {
      setAcknowledgedAnnouncementKey('');
      return;
    }
    try {
      const saved = window.localStorage.getItem(`bwj_ack_notice_${session.code}`) || '';
      setAcknowledgedAnnouncementKey(saved);
    } catch {
      setAcknowledgedAnnouncementKey('');
    }
  }, [session?.code]);

  const hasUnreadAnnouncement =
    Boolean(currentAnnouncementKey) &&
    currentAnnouncementKey !== acknowledgedAnnouncementKey;

  const markAnnouncementRead = useCallback(() => {
    if (!session?.code || !currentAnnouncementKey) return;
    setAcknowledgedAnnouncementKey(currentAnnouncementKey);
    try {
      window.localStorage.setItem(`bwj_ack_notice_${session.code}`, currentAnnouncementKey);
    } catch {
      // Ignore storage errors
    }
  }, [session?.code, currentAnnouncementKey]);

  const unreadNotificationCount = useMemo(() => {
    let count = 0;
    if (hasUnreadAnnouncement) count += 1;
    if (!accessState.isAdmin && accessState.remainingDays <= 2) count += 1;
    return count;
  }, [hasUnreadAnnouncement, accessState.isAdmin, accessState.remainingDays]);
  const [landscapePref, setLandscapePref] = useState<'AUTO' | 'FORCE_90' | 'OFF'>('AUTO');
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth && window.innerWidth < 768 : false
  );

  useEffect(() => {
    const checkViewport = () => {
      setIsPortraitMobile(window.innerHeight > window.innerWidth && window.innerWidth < 768);
    };
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
    };
  }, []);

  const isHorizontalScreen = activeMenu === 'menu4_tuning' || activeMenu === 'menu3_sensors';

  const isTuningRotated90 =
    isHorizontalScreen &&
    (landscapePref === 'FORCE_90' || (landscapePref === 'AUTO' && isPortraitMobile));

  const toggleTuningRotate90 = () => {
    setLandscapePref((prev) => {
      if (isTuningRotated90) return 'OFF';
      return prev === 'OFF' && isPortraitMobile ? 'AUTO' : 'FORCE_90';
    });
  };

  const [ecuProfiles, setEcuProfiles] = useState<EcuProfile[]>(loadEcuProfiles);
  const [activeEcuCode, setActiveEcuCode] = useState<string>(loadActiveEcuCode);
  const [hasManualEcuSelection, setHasManualEcuSelection] = useState<boolean>(false);
  const [fuelUnit, setFuelUnit] = useState<FuelMixUnit>(loadFuelMixUnit);
  const [tuneFiles, setTuneFiles] = useState<TuneFileItem[]>(loadTuneFiles);
  const [dtcByModel, setDtcByModel] = useState<Record<string, DtcFaultCode[]>>(
    loadDtcCodesByModel
  );
  const [sensorFlagsByModel, setSensorFlagsByModel] = useState<
    Record<string, SensorDisableFlags>
  >(loadSensorFlagsByModel);
  const [mapTablesByModel, setMapTablesByModel] = useState<
    Record<string, MapTableData>
  >(loadMapTablesByModel);
  const [binWorkspaces, setBinWorkspaces] = useState<
    Record<string, ModelBinXdfWorkspace>
  >({});
  const [flasherBinsByModel, setFlasherBinsByModel] = useState<
    Record<string, LoadedBinEntry>
  >({});
  const [bwjRuns, setBwjRuns] = useState<BwjSatelliteRun[]>(loadBwjRuns);
  const [skipNotice, setSkipNotice] = useState(false);

  useEffect(() => saveEcuProfiles(ecuProfiles), [ecuProfiles]);
  useEffect(() => saveActiveEcuCode(activeEcuCode), [activeEcuCode]);
  useEffect(() => saveFuelMixUnit(fuelUnit), [fuelUnit]);
  useEffect(() => saveTuneFiles(tuneFiles), [tuneFiles]);
  useEffect(() => saveDtcCodesByModel(dtcByModel), [dtcByModel]);
  useEffect(() => saveSensorFlagsByModel(sensorFlagsByModel), [sensorFlagsByModel]);
  useEffect(() => saveMapTablesByModel(mapTablesByModel), [mapTablesByModel]);
  useEffect(() => saveBwjRuns(bwjRuns), [bwjRuns]);

  const activeEcuProfile = useMemo(
    () => ecuProfiles.find((e) => e.code === activeEcuCode) ?? ecuProfiles[0],
    [ecuProfiles, activeEcuCode]
  );

  const activeDtcCodes = useMemo(
    () => dtcByModel[activeEcuProfile.code] ?? [],
    [dtcByModel, activeEcuProfile.code]
  );

  const activeSensorFlags = useMemo(
    () =>
      sensorFlagsByModel[activeEcuProfile.code] ??
      getModelFlagsFallback(activeEcuProfile.code),
    [sensorFlagsByModel, activeEcuProfile.code]
  );

  const activeMapTable = useMemo(
    () =>
      mapTablesByModel[activeEcuProfile.code] ??
      getModelMapFallback(activeEcuProfile.code),
    [mapTablesByModel, activeEcuProfile.code]
  );

  const activeModelFilesCount = useMemo(
    () => tuneFiles.filter((f) => f.ecuCode === activeEcuProfile.code).length,
    [tuneFiles, activeEcuProfile.code]
  );

  const activeBinWorkspace = useMemo(
    () => binWorkspaces[activeEcuProfile.code] ?? createEmptyBinWorkspace(),
    [binWorkspaces, activeEcuProfile.code]
  );

  const loadedBinsByModel = useMemo(() => {
    const result: Record<string, LoadedBinEntry[]> = {};
    ecuProfiles.forEach((ecu) => {
      const entries: LoadedBinEntry[] = [];
      const ws = binWorkspaces[ecu.code];
      if (ws?.binBytes) {
        entries.push({
          fileName: ws.binFileName || `${ecu.code}.bin`,
          sizeBytes: ws.binBytes.length,
        });
      }
      const flashBin = flasherBinsByModel[ecu.code];
      if (
        flashBin &&
        !entries.some((e) => e.fileName === flashBin.fileName)
      ) {
        entries.push(flashBin);
      }
      if (entries.length > 0) {
        result[ecu.code] = entries;
      }
    });
    return result;
  }, [ecuProfiles, binWorkspaces, flasherBinsByModel]);

  const openedBinSummary = useMemo(() => {
    const { binBytes, binFileName, xdfDoc, revHexAddress, revEndian } =
      activeBinWorkspace;
    if (!binBytes) {
      return {
        isOpen: false,
        fileName: '',
        revLimitRpm: null as number | null,
      };
    }

    let binRev: number | null = null;
    const revScalar = xdfDoc?.scalars.find((sc) => sc.id === 'rev_limit');
    if (revScalar) {
      const raw = readNumberFromBin(
        binBytes,
        revScalar.embedded.address,
        revScalar.embedded.bits,
        revScalar.embedded.signed,
        revScalar.embedded.littleEndian
      );
      const val = Math.round(evaluateXdfEquation(revScalar.equation, raw));
      if (Number.isFinite(val) && val > 0) binRev = val;
    }

    if (binRev === null) {
      const cleanHex = revHexAddress.trim().replace(/^0x/i, '');
      if (cleanHex && /^[0-9a-f]+$/i.test(cleanHex)) {
        const addr = parseInt(cleanHex, 16);
        if (Number.isFinite(addr) && addr >= 0 && addr + 1 < binBytes.length) {
          const val = readNumberFromBin(
            binBytes,
            addr,
            16,
            false,
            revEndian === 'LE'
          );
          if (val >= 4000 && val <= 16000) binRev = val;
        }
      }
    }

    return {
      isOpen: true,
      fileName: binFileName,
      revLimitRpm: binRev ?? activeEcuProfile.revLimitRpm,
    };
  }, [activeBinWorkspace, activeEcuProfile.revLimitRpm]);

  const updateActiveBinWorkspace = useCallback(
    (
      updater:
        | ModelBinXdfWorkspace
        | ((prev: ModelBinXdfWorkspace) => ModelBinXdfWorkspace)
    ) => {
      const code = activeEcuProfile.code;
      setBinWorkspaces((prev) => {
        const current = prev[code] ?? createEmptyBinWorkspace();
        const next = typeof updater === 'function' ? updater(current) : updater;
        return { ...prev, [code]: next };
      });
    },
    [activeEcuProfile.code]
  );

  const handleSaveRun = useCallback((run: BwjSatelliteRun) => {
    setBwjRuns((prev) => [run, ...prev]);
  }, []);

  const handleSkipEmptyRun = useCallback(() => {
    setSkipNotice(true);
    window.setTimeout(() => setSkipNotice(false), 3500);
  }, []);

  const telemetry = useBwjTelemetry({
    activeEcuCode: activeEcuProfile.code,
    revLimitRpm: activeEcuProfile.revLimitRpm,
    onSaveRun: handleSaveRun,
    onSkipEmptyRun: handleSkipEmptyRun,
  });

  const handleEcmInfoRead = useCallback(
    (info: AttachInfoResult) => {
      setHasManualEcuSelection(false);
      const normalized = info.ecmId.toUpperCase();
      const matched =
        ecuProfiles.find((ecu) => {
          const codeUpper = ecu.code.toUpperCase();
          const partOnly = codeUpper.replace(/^(KEIHIN|SHINDENGEN)-/, '');
          return normalized.includes(codeUpper) || normalized.includes(partOnly);
        }) ??
        ecuProfiles.find((ecu) => {
          const parts = ecu.code.toUpperCase().split('-');
          const subCode = parts.length >= 2 ? parts.slice(-2).join('-') : parts[parts.length - 1];
          return subCode.length >= 4 && normalized.includes(subCode);
        }) ??
        ecuProfiles.find((ecu) => {
          const parts = ecu.code.toUpperCase().split('-');
          const seriesCode = parts.length >= 3 ? parts[parts.length - 2] : parts[parts.length - 1];
          return seriesCode.length >= 3 && normalized.includes(seriesCode);
        });

      if (matched) {
        setActiveEcuCode(matched.code);
        setEcuProfiles((prev) =>
          prev.map((ecu) =>
            ecu.code === matched.code
              ? { ...ecu, flashCount: info.flashCount }
              : ecu
          )
        );
      } else {
        setEcuProfiles((prev) =>
          prev.map((ecu) =>
            ecu.code === activeEcuProfile.code
              ? { ...ecu, flashCount: info.flashCount }
              : ecu
          )
        );
      }
    },
    [activeEcuProfile.code, ecuProfiles]
  );

  const kline = useKlineAutoConnect({
    onEcmInfoRead: handleEcmInfoRead,
    onHardwareConnectionChange: telemetry.setOtgConnected,
    onLiveTelemetry: telemetry.pushHardwareTelemetry,
  });

  const navigateTo = (id: MenuId) => {
    setActiveMenu(id);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentMenuMeta =
    MENU_DEFINITIONS.find((m) => m.id === activeMenu) ?? MENU_DEFINITIONS[0];

  const menuIcons: Record<MenuId, React.ReactNode> = {
    home: <Home className="h-4 w-4" />,
    menu1_vault: <FileCode2 className="h-4 w-4" />,
    menu2_dtc: <AlertTriangle className="h-4 w-4" />,
    menu3_sensors: <Activity className="h-4 w-4" />,
    menu4_tuning: <Sliders className="h-4 w-4" />,
    admin_console: <KeyRound className="h-4 w-4" />,
    notifications: <Bell className="h-4 w-4" />,
  };

  const handleFlashFile = (file: TuneFileItem) => {
    setEcuProfiles((prev) =>
      prev.map((ecu) =>
        ecu.code === file.ecuCode
          ? { ...ecu, flashCount: ecu.flashCount + 1 }
          : ecu
      )
    );
  };

  const patchWorkspaceForRevAndAxes = useCallback(
    (
      ws: ModelBinXdfWorkspace,
      newRev: number,
      nextRpmBins: number[],
      nextShiftRpmBins: number[]
    ): ModelBinXdfWorkspace => {
      if (!ws.binBytes) return ws;
      const nextBytes = new Uint8Array(ws.binBytes);
      const revClamped = Math.max(4000, Math.min(16000, Math.round(newRev)));

      // 1. Patch manual revHexAddress if configured
      const cleanHex = ws.revHexAddress.trim().replace(/^0x/i, '');
      if (cleanHex && /^[0-9a-f]+$/i.test(cleanHex)) {
        const revAddr = parseInt(cleanHex, 16);
        if (Number.isFinite(revAddr) && revAddr >= 0 && revAddr + 1 < nextBytes.length) {
          writeNumberToBin(nextBytes, revAddr, revClamped, 16, ws.revEndian === 'LE');
        }
      }

      // 2. Patch XDF rev_limit scalar & table X-axis RPM bins if present
      if (ws.xdfDoc) {
        ws.xdfDoc.scalars.forEach((sc) => {
          if (sc.id === 'rev_limit') {
            const rawInt = invertXdfEquation(
              sc.equation,
              revClamped,
              sc.embedded.bits,
              sc.embedded.signed
            );
            writeNumberToBin(
              nextBytes,
              sc.embedded.address,
              rawInt,
              sc.embedded.bits,
              sc.embedded.littleEndian
            );
          }
        });

        ws.xdfDoc.tables.forEach((tbl) => {
          const xEmb = tbl.xAxis?.embedded;
          if (!xEmb || tbl.xAxis?.unit?.toUpperCase() !== 'RPM') return;
          const binsToWrite =
            tbl.id === 'shift_ign_map' || tbl.id === 'shift_fuel_map'
              ? nextShiftRpmBins
              : nextRpmBins;
          const stepBytes = Math.max(1, Math.round(xEmb.bits / 8));
          const count = Math.min(tbl.xAxis!.indexCount, binsToWrite.length);
          for (let i = 0; i < count; i++) {
            const rawInt = invertXdfEquation(
              tbl.xAxis!.equation,
              binsToWrite[i],
              xEmb.bits,
              xEmb.signed
            );
            writeNumberToBin(
              nextBytes,
              xEmb.address + i * stepBytes,
              rawInt,
              xEmb.bits,
              xEmb.littleEndian
            );
          }
        });
      }

      return { ...ws, binBytes: nextBytes };
    },
    []
  );

  const handleUpdateRevLimit = (rpm: number) => {
    const code = activeEcuProfile.code;
    const baseFallback = getModelMapFallback(code);
    const curMap = mapTablesByModel[code] ?? baseFallback;
    const baseMainBins =
      baseFallback.rpmBins.length > 0 ? baseFallback.rpmBins : curMap.rpmBins;
    const baseShiftBins =
      baseFallback.shiftRpmBins && baseFallback.shiftRpmBins.length > 0
        ? baseFallback.shiftRpmBins
        : curMap.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600];

    const nextRpmBins = scaleRpmBinsForRevLimit(baseMainBins, rpm, false);
    const nextShiftRpmBins = scaleRpmBinsForRevLimit(baseShiftBins, rpm, true);

    setEcuProfiles((prev) =>
      prev.map((ecu) => (ecu.code === code ? { ...ecu, revLimitRpm: rpm } : ecu))
    );
    setMapTablesByModel((prev) => {
      const current = prev[code] ?? baseFallback;
      return {
        ...prev,
        [code]: {
          ...current,
          rpmBins: nextRpmBins,
          shiftRpmBins: nextShiftRpmBins,
        },
      };
    });
    setBinWorkspaces((prev) => {
      const curWs = prev[code];
      if (!curWs?.binBytes) return prev;
      return {
        ...prev,
        [code]: patchWorkspaceForRevAndAxes(
          curWs,
          rpm,
          nextRpmBins,
          nextShiftRpmBins
        ),
      };
    });
  };

  const handleResetFlashCount = (code: string) => {
    setEcuProfiles((prev) =>
      prev.map((ecu) => (ecu.code === code ? { ...ecu, flashCount: 0 } : ecu))
    );
  };

  const handleToggleLock = (code: string) => {
    setEcuProfiles((prev) =>
      prev.map((ecu) =>
        ecu.code === code ? { ...ecu, isLocked: !ecu.isLocked } : ecu
      )
    );
  };

  const patchWorkspaceWithMapData = useCallback(
    (ws: ModelBinXdfWorkspace, nextMap: MapTableData): ModelBinXdfWorkspace => {
      if (!ws.binBytes || !ws.xdfDoc) return ws;
      const nextBytes = new Uint8Array(ws.binBytes);

      const fuelTbl = ws.xdfDoc.tables.find((t) => t.id === 'fuel_map');
      if (fuelTbl) {
        nextMap.fuelTrimPct.forEach((row, r) => {
          row.forEach((val, c) => {
            writeXdfTableCell(nextBytes, fuelTbl, r, c, val);
          });
        });
      }

      const ignTbl = ws.xdfDoc.tables.find((t) => t.id === 'ign_map');
      if (ignTbl) {
        nextMap.ignOffsetDeg.forEach((row, r) => {
          row.forEach((offsetVal, c) => {
            const totalDeg = Math.max(0, Math.min(60, 12 + c * 2.5 + offsetVal));
            writeXdfTableCell(nextBytes, ignTbl, r, c, totalDeg);
          });
        });
      }

      const shiftIgnTbl = ws.xdfDoc.tables.find((t) => t.id === 'shift_ign_map');
      if (shiftIgnTbl && nextMap.shiftIgnDeg) {
        nextMap.shiftIgnDeg.forEach((row, r) => {
          row.forEach((val, c) => {
            writeXdfTableCell(nextBytes, shiftIgnTbl, r, c, val);
          });
        });
      }

      const shiftFuelTbl = ws.xdfDoc.tables.find((t) => t.id === 'shift_fuel_map');
      if (shiftFuelTbl && nextMap.shiftFuelPct) {
        nextMap.shiftFuelPct.forEach((row, r) => {
          row.forEach((val, c) => {
            writeXdfTableCell(nextBytes, shiftFuelTbl, r, c, val);
          });
        });
      }

      return { ...ws, binBytes: nextBytes };
    },
    []
  );

  const handleUpdateMapData = useCallback(
    (nextMap: MapTableData) => {
      const code = activeEcuProfile.code;
      setMapTablesByModel((prev) => ({
        ...prev,
        [code]: nextMap,
      }));
      setBinWorkspaces((prev) => {
        const curWs = prev[code];
        if (!curWs?.binBytes || !curWs.xdfDoc) return prev;
        return {
          ...prev,
          [code]: patchWorkspaceWithMapData(curWs, nextMap),
        };
      });
    },
    [activeEcuProfile.code, patchWorkspaceWithMapData]
  );

  const handleUpdateSensorFlags = useCallback(
    (nextFlags: SensorDisableFlags) => {
      const code = activeEcuProfile.code;
      setSensorFlagsByModel((prev) => ({
        ...prev,
        [code]: nextFlags,
      }));
    },
    [activeEcuProfile.code]
  );

  const handleLoadHondaSpecIntoWorkspace = useCallback(
    (spec: HondaTuneSpec, targetEcuCode?: string, navigateToTuning = false) => {
      const code = targetEcuCode ?? spec.ecuCode;
      const pkg = generateTunableHondaRom(spec);
      const xdfName = spec.fileName.replace(/\.bin$/i, '.xdf');
      const baseFallback = getModelMapFallback(code);
      const nextRpmBins = scaleRpmBinsForRevLimit(
        baseFallback.rpmBins,
        spec.revLimitRpm,
        false
      );
      const nextShiftRpmBins = scaleRpmBinsForRevLimit(
        baseFallback.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600],
        spec.revLimitRpm,
        true
      );

      const syncedMap: MapTableData = {
        ...baseFallback,
        rpmBins: nextRpmBins,
        shiftRpmBins: nextShiftRpmBins,
        fuelTrimPct: baseFallback.fuelTrimPct.map((row) =>
          row.map((v) =>
            spec.isStock ? 0 : Math.max(-25, Math.min(35, v + spec.fuelBiasPct))
          )
        ),
        ignOffsetDeg: baseFallback.ignOffsetDeg.map((row) =>
          row.map((v) =>
            spec.isStock
              ? 0
              : Number(Math.max(-8, Math.min(12, v + spec.ignBiasDeg)).toFixed(1))
          )
        ),
        shiftIgnDeg: (baseFallback.shiftIgnDeg ?? []).map((row) =>
          row.map((v) => (spec.isStock ? 0 : v))
        ),
        shiftFuelPct: (baseFallback.shiftFuelPct ?? []).map((row) =>
          row.map((v) => (spec.isStock ? 0 : v))
        ),
      };

      setActiveEcuCode(code);
      setEcuProfiles((prev) =>
        prev.map((ecu) =>
          ecu.code === code ? { ...ecu, revLimitRpm: spec.revLimitRpm } : ecu
        )
      );
      setMapTablesByModel((prev) => ({
        ...prev,
        [code]: syncedMap,
      }));
      setBinWorkspaces((prev) => {
        const nextWs: ModelBinXdfWorkspace = {
          ...(prev[code] ?? createEmptyBinWorkspace()),
          binBytes: pkg.binBytes,
          binFileName: spec.fileName,
          binEcuType: pkg.ecuType,
          binModelLabel: spec.modelHeader,
          startOffsetHex: pkg.startOffsetHex,
          checksumOffsetHex: pkg.checksumOffsetHex,
          revHexAddress: pkg.revHexAddress,
          revEndian: 'BE',
          xdfDoc: pkg.xdfDoc,
          xdfFileName: xdfName,
          xdfError: null,
          activeXdfTableId: pkg.xdfDoc.tables[0]?.id ?? '',
          xdfSelectedCell: { r: 0, c: 0 },
          binNotice: `โหลดไฟล์จูน ${spec.fileName} (${Math.round(pkg.binBytes.length / 1024)} KB · ${pkg.binBytes.length.toLocaleString()} bytes) + ${xdfName} (${spec.ccLabel} · Checksum ${pkg.checksumHex}) พร้อมแก้ไขแล้ว`,
        };
        return {
          ...prev,
          [code]: patchWorkspaceForRevAndAxes(
            nextWs,
            spec.revLimitRpm,
            nextRpmBins,
            nextShiftRpmBins
          ),
        };
      });

      if (navigateToTuning) {
        setActiveMenu('menu4_tuning');
        setMobileNavOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [patchWorkspaceForRevAndAxes]
  );

  const handleOpenTuneFileInEditor = useCallback(
    (file: TuneFileItem) => {
      const spec = findHondaTuneSpec(file.id, file.ecuCode);
      if (!spec) return;
      handleLoadHondaSpecIntoWorkspace(spec, file.ecuCode, true);
    },
    [handleLoadHondaSpecIntoWorkspace]
  );

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0E1015] border-r border-[#252A34]">
      <div className="p-4 space-y-5 overflow-y-auto">
        <div className="flex items-center justify-between px-2 pt-1">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="text-left focus:outline-none flex items-center gap-2.5"
          >
            <img
              src="/assets/aistudio/39114_0a5ea63f.jpg"
              alt="BWJ REMAP"
              className="h-9 w-auto rounded-lg object-contain border border-cyan-500/40 shadow"
            />
            <div>
              <span className="font-display text-base font-bold tracking-tight text-white block leading-tight">
                BWJ REMAP
              </span>
              <span className="block text-[10px] font-mono-num text-neutral-400">
                Performance Tuning
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="ปิดเมนู"
            className="lg:hidden rounded-lg p-2 text-neutral-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Friendly Bike & Unit Selector */}
        <div className="rounded-xl border border-[#252A34] bg-[#12141A] p-3 space-y-3">
          <div>
            <label
              htmlFor="ecu-selector"
              className="flex items-center gap-1.5 text-xs font-medium text-neutral-300 mb-1.5"
            >
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              <span>เลือกรุ่นรถ / กล่อง</span>
            </label>
            <select
              id="ecu-selector"
              value={activeEcuProfile.code}
              onChange={(e) => setActiveEcuCode(e.target.value)}
              className="w-full rounded-lg border border-[#252A34] bg-[#0A0B0E] px-2.5 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            >
              {ecuProfiles.map((ecu) => (
                <option key={ecu.code} value={ecu.code}>
                  {ecu.modelName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-neutral-400">หน่วยน้ำมัน</span>
            <div className="flex rounded-md border border-[#252A34] bg-[#0A0B0E] p-0.5">
              <button
                type="button"
                onClick={() => setFuelUnit('AFR')}
                className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded transition-colors ${
                  fuelUnit === 'AFR'
                    ? 'bg-[#252A34] text-emerald-300'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                AFR
              </button>
              <button
                type="button"
                onClick={() => setFuelUnit('LAMBDA')}
                className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded transition-colors ${
                  fuelUnit === 'LAMBDA'
                    ? 'bg-[#252A34] text-emerald-300'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                Lambda λ
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Links: Home + Menus 1–6 */}
        <nav aria-label="เมนูหลัก" className="space-y-1">
          {MENU_DEFINITIONS.map((item) => {
            const isActive = activeMenu === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors min-h-[44px] ${
                  isActive
                    ? 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-300'
                    : 'border border-transparent text-neutral-300 hover:bg-[#161922] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0 opacity-90">{menuIcons[item.id]}</span>
                  <span className="block truncate text-xs font-semibold">
                    {item.id === 'home'
                      ? 'หน้าหลัก'
                      : `${item.numberLabel}. ${item.title}`}
                  </span>
                </div>

                {item.id === 'menu2_dtc' && activeDtcCodes.length > 0 && (
                  <span className="font-mono-num text-[11px] text-red-400 shrink-0">
                    {activeDtcCodes.length}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => navigateTo('notifications')}
            className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors min-h-[44px] mt-1 ${
              activeMenu === 'notifications'
                ? 'bg-cyan-500/15 border border-cyan-500/40 text-cyan-300'
                : 'border border-transparent text-neutral-300 hover:bg-[#161922] hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="h-4 w-4 shrink-0 text-cyan-400" />
              <span className="block truncate text-xs font-semibold">
                แจ้งเตือน &amp; สถานะรหัส
              </span>
            </div>
            {(unreadNotificationCount > 0 || activeDtcCodes.length > 0) && (
              <span className="rounded-full bg-red-500 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-white shrink-0">
                {unreadNotificationCount + activeDtcCodes.length}
              </span>
            )}
          </button>

          {accessState.isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('admin_console')}
              className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors min-h-[44px] mt-2 ${
                activeMenu === 'admin_console'
                  ? 'bg-amber-500/20 border border-amber-500/50 text-amber-200'
                  : 'border border-amber-500/25 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <KeyRound className="h-4 w-4 shrink-0 text-amber-300" />
                <span className="block truncate text-xs font-bold">
                  ระบบ Admin · ออกรหัส 10 วัน
                </span>
              </div>
              <span className="text-[10px] font-mono-num uppercase text-amber-300 shrink-0">
                ADMIN
              </span>
            </button>
          )}
        </nav>
      </div>

      {/* Passive OTG Cable Auto-Connect Status & New Tab Open for Web Serial */}
      <div className="border-t border-[#252A34] p-4 space-y-2">
        <div
          className={`w-full flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-xs font-semibold min-h-[44px] ${
            kline.isConnected
              ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
              : kline.isAutoScanning
              ? 'border-cyan-500/40 bg-cyan-950/25 text-cyan-300'
              : 'border-[#252A34] bg-[#12141A] text-neutral-300'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap truncate">
            {kline.isAutoScanning ? (
              <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-cyan-400" />
            ) : (
              <Cable className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate">
              {kline.isConnected
                ? 'เชื่อมสายจริง 10400 bps'
                : kline.isAutoScanning
                ? 'กำลังเชื่อมอัตโนมัติ...'
                : 'รอเสียบสาย OTG (ออโต้)'}
            </span>
          </span>
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              kline.isConnected
                ? 'bg-emerald-400'
                : kline.isAutoScanning
                ? 'bg-cyan-400 animate-pulse'
                : 'bg-neutral-600'
            }`}
          />
        </div>

        <button
          type="button"
          onClick={async () => {
            await kline.disconnect();
            await kline.connectAuto();
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-2 text-xs font-bold text-cyan-300 transition-colors min-h-[38px]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>รีเซ็ตการเชื่อมต่อ</span>
        </button>

        <button
          type="button"
          onClick={() => window.open(window.location.href, '_blank')}
          className="w-full rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-2 text-xs font-bold text-cyan-300 transition-colors flex items-center justify-center gap-2 min-h-[38px]"
        >
          <span>เปิดแอปในแท็บใหม่ (รองรับสาย USB OTG)</span>
        </button>

        <PWAInstallButton variant="card" />

        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(shareUrl).catch(() => {});
            setCopiedShareLink(true);
            window.setTimeout(() => setCopiedShareLink(false), 2000);
          }}
          className="w-full rounded-lg border border-[#252A34] bg-[#12141A] hover:border-cyan-500/40 px-3 py-2 text-xs font-semibold text-neutral-200 transition-colors flex items-center justify-center gap-1.5 min-h-[38px]"
        >
          {copiedShareLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-300">คัดลอกลิงก์ดาวน์โหลดแล้ว</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-cyan-400" />
              <span>คัดลอกลิงก์ส่งให้เพื่อน</span>
            </>
          )}
        </button>

        <div className="pt-2 border-t border-[#252A34] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-white truncate">
                {accessState.isAdmin ? 'Admin (ผู้ออกรหัส)' : session?.customerName || session?.code}
              </p>
              <p className="text-[10px] text-neutral-400 truncate font-mono-num">
                {accessState.isAdmin
                  ? 'สิทธิ์แอดมิน · ไม่จำกัดวัน'
                  : `${session?.code ?? ''} · เหลือ ${accessState.remainingDays} วัน ${accessState.remainingHours} ชม.`}
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              title="ออกจากรหัสนี้"
              className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ออก</span>
            </button>
          </div>
          {accessState.isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('admin_console')}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1.5 text-xs font-bold text-amber-200 transition-colors"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>ออกรหัส 10 วันให้ลูกค้า</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-screen bg-[#0A0B0E] text-[#F3F4F6] flex ${
        isHorizontalScreen ? 'pb-16 landscape:pb-0 lg:pb-0' : 'pb-16 lg:pb-0'
      }`}
    >
      {/* Desktop Sidebar (auto-hidden in Tuning & AF screens so full horizontal width is available) */}
      <aside
        className={`w-[272px] shrink-0 sticky top-0 h-screen ${
          isHorizontalScreen ? 'hidden' : 'hidden lg:block'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-[285px] max-w-[85vw] h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Header with Always-Available Back to Home */}
        <header
          className={`sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#252A34] bg-[#0A0B0E]/95 backdrop-blur px-4 sm:px-6 ${
            isHorizontalScreen ? 'py-2' : 'py-3'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="เปิดเมนูทั้งหมด"
              className={`${
                isHorizontalScreen ? 'inline-flex' : 'lg:hidden inline-flex'
              } items-center justify-center rounded-lg border border-[#252A34] bg-[#12141A] p-2 text-neutral-300 hover:text-white min-h-[40px] min-w-[40px]`}
            >
              <Menu className="h-5 w-5" />
            </button>

            {activeMenu !== 'home' ? (
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#252A34] bg-[#12141A] px-3 py-1.5 text-xs font-semibold text-white hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-cyan-400" />
                <span>กลับหน้าหลัก</span>
              </button>
            ) : (
              <span className="font-display text-base font-bold text-white whitespace-nowrap shrink-0">
                BWJ REMAP
              </span>
            )}

            <span className="hidden sm:inline text-neutral-600" aria-hidden="true">/</span>
            <span className="hidden sm:inline text-sm text-neutral-300 truncate">
              {activeMenu === 'admin_console'
                ? 'ระบบแอดมิน · ออกรหัส 10 วัน'
                : activeMenu === 'notifications'
                ? 'แจ้งเตือนระบบ & สถานะรหัส'
                : currentMenuMeta.id === 'home'
                ? 'หน้าหลัก'
                : `${currentMenuMeta.numberLabel}. ${currentMenuMeta.title}`}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" />

            <button
              type="button"
              onClick={() => navigateTo('notifications')}
              aria-label="เปิดหน้าแจ้งเตือน"
              className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                activeMenu === 'notifications'
                  ? 'border-cyan-400 bg-cyan-500 text-[#0A0B0E]'
                  : unreadNotificationCount > 0 || activeDtcCodes.length > 0
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                  : 'border-[#252A34] bg-[#12141A] text-neutral-300 hover:border-cyan-500/40 hover:text-white'
              }`}
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">แจ้งเตือน</span>
              {(unreadNotificationCount > 0 || activeDtcCodes.length > 0) && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                    activeMenu === 'notifications'
                      ? 'bg-[#0A0B0E] text-cyan-300'
                      : 'bg-red-500 text-white'
                  }`}
                >
                  {unreadNotificationCount + activeDtcCodes.length}
                </span>
              )}
            </button>

            {accessState.isAdmin ? (
              <button
                type="button"
                onClick={() => navigateTo('admin_console')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[36px] ${
                  activeMenu === 'admin_console'
                    ? 'border-amber-400 bg-amber-500 text-[#0A0B0E]'
                    : 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                <span>ออกรหัส 10 วัน</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('notifications')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                  accessState.remainingDays <= 2
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20'
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono-num">
                  เหลือ {accessState.remainingDays} วัน
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#252A34] bg-[#12141A] hover:border-red-500/40 hover:text-red-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-300 transition-colors min-h-[36px]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ออก</span>
            </button>
          </div>
        </header>

        {activeMenu !== 'notifications' &&
          !isHorizontalScreen &&
          unreadNotificationCount > 0 && (
            <div className="mx-4 sm:mx-8 mt-3 rounded-xl border border-cyan-500/45 bg-cyan-950/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-100">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-cyan-300 shrink-0" />
                <span>
                  คุณมี <strong className="text-white">{unreadNotificationCount} การแจ้งเตือน</strong>{' '}
                  {hasUnreadAnnouncement ? '(ประกาศใหม่จากแอดมิน)' : '(รหัส 10 วันใกล้หมดอายุ)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('notifications')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3 py-1 font-bold text-[#0A0B0E] transition-colors shrink-0"
              >
                <span>เปิดหน้าจอแจ้งเตือน</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        {/* Run Summary Confirmation Banner */}
        {telemetry.lastSavedNotice && (
          <div className="mx-4 sm:mx-8 mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                สรุปรอบล่าสุดเรียบร้อย:{' '}
                <span className="font-mono-num text-emerald-300">
                  ระยะ {formatDistance(telemetry.lastSavedNotice.run.distanceMeters)} · Top{' '}
                  {telemetry.lastSavedNotice.run.topSpeedKmh.toFixed(1)} km/h
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={telemetry.dismissNotice}
              aria-label="ปิดการแจ้งเตือน"
              className="p-1.5 text-emerald-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {skipNotice && (
          <div className="mx-4 sm:mx-8 mt-4 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-200">
            กดหยุดเร็วเกินไป (ยังไม่ทันออกตัว) ระบบจึงไม่ได้บันทึกรอบนี้
          </div>
        )}

        {/* Viewport Content */}
        <main
          className={`flex-1 w-full mx-auto ${
            isHorizontalScreen
              ? 'p-1.5 sm:p-2.5 max-w-none'
              : 'p-4 sm:p-6 xl:p-8 max-w-[1440px]'
          }`}
        >
          {activeMenu === 'home' && (
            <div className="space-y-6">
              {/* Atmospheric Motorsport Calibration Banner */}
              <div className="rounded-2xl border border-cyan-500/40 bg-[#12141A] shadow-xl overflow-hidden">
                <div className="relative w-full h-36 sm:h-48 bg-[#0A0B0E] flex items-center justify-center p-3 border-b border-[#252A34]">
                  <img
                    src="/assets/aistudio/39114_0a5ea63f.jpg"
                    alt="BWJ REMAP Performance Tuning"
                    className="max-h-full max-w-full object-contain rounded-xl shadow-lg border border-cyan-500/30"
                  />
                </div>
                <div className="p-5 sm:p-6 bg-gradient-to-r from-[#0A0B0E] via-[#12141A] to-[#0A0B0E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 max-w-xl">
                    <p
                      className={`text-xs font-medium ${
                        kline.isConnected && kline.ecmInfo
                          ? 'text-emerald-400'
                          : kline.isConnected || kline.isAutoScanning
                          ? 'text-amber-300'
                          : 'text-cyan-400'
                      }`}
                    >
                      {kline.isConnected && kline.isBusyReading
                        ? 'กำลังรอการตอบสนองของกล่อง ECU...'
                        : kline.isConnected && kline.ecmInfo
                        ? `เชื่อมต่อ ECU แล้ว · รหัสกล่อง: ${kline.ecmInfo.ecmId}${
                            kline.ecmInfo.ecmId !== '-'
                              ? ` · อัดแล้ว ${kline.ecmInfo.flashCount} ครั้ง`
                              : ''
                          }`
                        : hasManualEcuSelection
                        ? `RemapOTG · ${activeEcuProfile.manufacturer}`
                        : 'RemapOTG · รอการตอบสนองของกล่อง ECU'}
                    </p>
                    <select
                      aria-label="เลือกรุ่นรถ"
                      value={
                        (kline.isConnected && kline.ecmInfo) || hasManualEcuSelection
                          ? activeEcuProfile.code
                          : ''
                      }
                      onChange={(e) => {
                        setHasManualEcuSelection(true);
                        setActiveEcuCode(e.target.value);
                      }}
                      className={`block w-full max-w-md rounded-lg border px-3 py-2 font-display text-lg sm:text-xl font-bold tracking-tight focus:border-cyan-500 focus:outline-none cursor-pointer ${
                        kline.isConnected && kline.ecmInfo?.ecmId && kline.ecmInfo.ecmId !== '-'
                          ? 'border-emerald-400/70 bg-emerald-950/50 text-white'
                          : (kline.isConnected && kline.ecmInfo) || hasManualEcuSelection
                          ? 'border-white/15 bg-[#0A0B0E]/85 text-white'
                          : 'border-amber-400/40 bg-[#0A0B0E]/85 text-amber-200'
                      }`}
                    >
                      <option value="" disabled className="bg-[#0A0B0E] text-amber-200">
                        {kline.isConnected && kline.isBusyReading
                          ? 'กำลังรอการตอบสนองของกล่อง ECU...'
                          : 'รอการตอบสนองของกล่อง ECU...'}
                      </option>
                      {HONDA_MODEL_FAMILIES.map((family) => {
                        const items = ecuProfiles.filter(
                          (ecu) => getHondaFamilyFromCode(ecu.code) === family.id
                        );
                        if (items.length === 0) return null;
                        return (
                          <optgroup key={family.id} label={family.label} className="bg-[#0A0B0E] text-cyan-300">
                            {items.map((ecu) => {
                              const detectedId =
                                kline.isConnected &&
                                kline.ecmInfo?.ecmId &&
                                kline.ecmInfo.ecmId !== '-' &&
                                ecu.code === activeEcuProfile.code
                                  ? kline.ecmInfo.ecmId
                                  : null;
                              return (
                                <option key={ecu.code} value={ecu.code} className="bg-[#0A0B0E] text-white">
                                  {detectedId ? `รหัส ECU: ${detectedId} · ${ecu.modelName}` : ecu.modelName}
                                </option>
                              );
                            })}
                          </optgroup>
                        );
                      })}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 font-mono-num text-xs shrink-0">
                    <div className="rounded-xl border border-white/10 bg-[#0A0B0E]/80 backdrop-blur px-4 py-2.5">
                      <span className="block text-[11px] text-neutral-400">
                        Rev Limit (ไฟล์ .BIN ที่เปิด)
                      </span>
                      <span className="text-base font-bold text-cyan-400">
                        {openedBinSummary.isOpen && openedBinSummary.revLimitRpm !== null
                          ? `${openedBinSummary.revLimitRpm.toLocaleString()} RPM`
                          : 'รอเปิดไฟล์ .BIN'}
                      </span>
                      {openedBinSummary.isOpen && (
                        <span className="block text-[10px] text-neutral-400 truncate max-w-[190px]">
                          {openedBinSummary.fileName}
                        </span>
                      )}
                    </div>
                    <div
                      className={`rounded-xl border px-4 py-2.5 backdrop-blur ${
                        kline.isConnected
                          ? 'border-emerald-500/45 bg-emerald-950/60'
                          : kline.isAutoScanning
                          ? 'border-cyan-500/40 bg-cyan-950/50'
                          : 'border-white/10 bg-[#0A0B0E]/80'
                      }`}
                    >
                      <span className="block text-[11px] text-neutral-400">
                        สถานะสาย OTG
                      </span>
                      <span
                        className={`text-base font-bold ${
                          kline.isConnected
                            ? 'text-emerald-300'
                            : kline.isAutoScanning
                            ? 'text-cyan-300'
                            : 'text-neutral-400'
                        }`}
                      >
                        {kline.isConnected
                          ? 'เชื่อมต่อแล้ว · 10400 bps'
                          : kline.isAutoScanning
                          ? 'กำลังเชื่อมต่อสาย...'
                          : 'ยังไม่เชื่อมต่อสาย'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <section aria-label="เมนูหลัก 4 หัวข้อ" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-white">
                    เลือกเมนูที่ต้องการใช้งาน (4 เมนูหลัก)
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                  {MENU_DEFINITIONS.filter((m) => m.id !== 'home').map((item) => {
                    let badgeText = '';
                    if (item.id === 'menu1_vault') {
                      badgeText = `${activeModelFilesCount} ไฟล์`;
                    } else if (item.id === 'menu2_dtc') {
                      badgeText =
                        activeDtcCodes.length > 0 ? `${activeDtcCodes.length} โค้ด` : 'ปกติ';
                    } else if (item.id === 'menu4_tuning') {
                      badgeText = `${activeEcuProfile.revLimitRpm.toLocaleString()} RPM`;
                    }

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className="group rounded-xl border border-[#252A34] bg-[#12141A] hover:border-cyan-500/50 p-4 text-left transition-colors flex flex-col justify-between gap-3 min-h-[124px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-mono-num text-xs font-bold text-cyan-400">
                            {menuIcons[item.id]}
                            <span>เมนู {item.numberLabel}</span>
                          </span>
                          {badgeText && (
                            <span className="font-mono-num text-xs text-neutral-400 truncate">
                              {badgeText}
                            </span>
                          )}
                        </div>

                        <div>
                          <h3 className="font-display text-base font-bold text-white">
                            {item.title}
                          </h3>
                          <p className="mt-1 text-xs text-neutral-400 leading-relaxed">
                            {MENU_SIMPLE_HINTS[item.id]}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 text-xs font-semibold text-neutral-300 group-hover:text-cyan-300 transition-colors">
                          <span>เปิดเมนูนี้</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {accessState.isAdmin && (
                <section className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-950/35 via-[#12141A] to-[#12141A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <ShieldCheck className="h-4 w-4" />
                      <span>ADMIN CODE SYSTEM · ระบบออกรหัส 10 วันให้ลูกค้า</span>
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-bold text-white">
                      สร้างรหัส 10 วันส่งแชทให้ลูกค้าที่ทักเข้ามา &amp; ตรวจสอบวันใช้งาน
                    </h3>
                    <p className="text-xs text-neutral-300">
                      กดออกรหัสใน 1 คลิก ต่ออายุ (+วัน / รีเซ็ต 10 วัน) ระงับรหัส และแก้ไขข้อความช่องทางทักขอรหัสได้ทันที
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('admin_console')}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-xs font-bold text-[#0A0B0E] transition-colors shrink-0"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>ออกรหัส 10 วันให้ลูกค้า</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </section>
              )}
            </div>
          )}

          {activeMenu === 'admin_console' && <AdminCodeConsolePage />}

          {activeMenu === 'notifications' && (
            <NotificationCenterPage
              hasUnreadAnnouncement={hasUnreadAnnouncement}
              onMarkAnnouncementRead={markAnnouncementRead}
              ecuProfile={activeEcuProfile}
              dtcCodes={activeDtcCodes}
              klineConnected={kline.isConnected}
              liveTelemetry={telemetry.liveTelemetry}
              onBackHome={() => navigateTo('home')}
              onNavigateDtc={() => navigateTo('menu2_dtc')}
              onNavigateTuning={() => navigateTo('menu4_tuning')}
              onNavigateAdmin={() => navigateTo('admin_console')}
            />
          )}

          {activeMenu === 'menu1_vault' && (
            <Menu1Vault
              files={tuneFiles}
              ecuProfiles={ecuProfiles}
              activeEcuCode={activeEcuProfile.code}
              otgConnected={telemetry.otgConnected}
              kline={kline}
              onSelectEcuCode={setActiveEcuCode}
              onAddFile={(file) => setTuneFiles((prev) => [file, ...prev])}
              onDeleteFile={(id) =>
                setTuneFiles((prev) => prev.filter((f) => f.id !== id))
              }
              onFlashFile={handleFlashFile}
              onOpenInTuning={handleOpenTuneFileInEditor}
              onBinFileLoaded={({ ecuCode, fileName, sizeBytes }) =>
                setFlasherBinsByModel((prev) => ({
                  ...prev,
                  [ecuCode]: { fileName, sizeBytes },
                }))
              }
            />
          )}

          {activeMenu === 'menu2_dtc' && (
            <Menu2Dtc
              codes={activeDtcCodes}
              activeEcuCode={activeEcuProfile.code}
              otgConnected={telemetry.otgConnected}
              onClearCodes={() =>
                setDtcByModel((prev) => ({ ...prev, [activeEcuProfile.code]: [] }))
              }
              onRescanCodes={() =>
                setDtcByModel((prev) => {
                  const cur = prev[activeEcuProfile.code] ?? [];
                  if (cur.length > 0) return prev;
                  const seed =
                    INITIAL_DTC_CODES_BY_MODEL[activeEcuProfile.code] ?? [];
                  return {
                    ...prev,
                    [activeEcuProfile.code]: seed.length > 0 ? seed : [],
                  };
                })
              }
            />
          )}

          {activeMenu === 'menu3_sensors' && (
            isTuningRotated90 ? (
              <div
                className="fixed top-0 left-0 z-50 bg-[#0A0B0E] text-[#F3F4F6] overflow-y-auto overflow-x-hidden p-1.5"
                style={{
                  width: '100dvh',
                  height: '100dvw',
                  transform: 'rotate(90deg) translateY(-100%)',
                  transformOrigin: 'top left',
                }}
              >
                <Menu3Sensors
                  live={telemetry.liveTelemetry}
                  history={telemetry.sensorHistory}
                  mapData={activeMapTable}
                  fuelUnit={fuelUnit}
                  revLimitRpm={activeEcuProfile.revLimitRpm}
                  isRotated90={true}
                  onToggleRotate90={toggleTuningRotate90}
                  onBackHome={() => navigateTo('home')}
                />
              </div>
            ) : (
              <Menu3Sensors
                live={telemetry.liveTelemetry}
                history={telemetry.sensorHistory}
                mapData={activeMapTable}
                fuelUnit={fuelUnit}
                revLimitRpm={activeEcuProfile.revLimitRpm}
                isRotated90={false}
                onToggleRotate90={toggleTuningRotate90}
                onBackHome={() => navigateTo('home')}
              />
            )
          )}

          {activeMenu === 'menu4_tuning' && (
            isTuningRotated90 ? (
              <div
                className="fixed top-0 left-0 z-50 bg-[#0A0B0E] text-[#F3F4F6] overflow-y-auto overflow-x-hidden p-1.5"
                style={{
                  width: '100dvh',
                  height: '100dvw',
                  transform: 'rotate(90deg) translateY(-100%)',
                  transformOrigin: 'top left',
                }}
              >
                <Menu4Tuning
                  mapData={activeMapTable}
                  ecuProfile={activeEcuProfile}
                  ecuProfiles={ecuProfiles}
                  workspace={activeBinWorkspace}
                  liveTelemetry={telemetry.liveTelemetry}
                  sensorHistory={telemetry.sensorHistory}
                  fuelUnit={fuelUnit}
                  kline={kline}
                  sensorFlags={activeSensorFlags}
                  isRotated90={true}
                  onToggleRotate90={toggleTuningRotate90}
                  onBackHome={() => navigateTo('home')}
                  onSelectEcuCode={setActiveEcuCode}
                  onUpdateWorkspace={updateActiveBinWorkspace}
                  onUpdateMap={handleUpdateMapData}
                  onUpdateRevLimit={handleUpdateRevLimit}
                  onUpdateSensorFlags={handleUpdateSensorFlags}
                />
              </div>
            ) : (
              <Menu4Tuning
                mapData={activeMapTable}
                ecuProfile={activeEcuProfile}
                ecuProfiles={ecuProfiles}
                workspace={activeBinWorkspace}
                liveTelemetry={telemetry.liveTelemetry}
                sensorHistory={telemetry.sensorHistory}
                fuelUnit={fuelUnit}
                kline={kline}
                sensorFlags={activeSensorFlags}
                isRotated90={false}
                onToggleRotate90={toggleTuningRotate90}
                onBackHome={() => navigateTo('home')}
                onSelectEcuCode={setActiveEcuCode}
                onUpdateWorkspace={updateActiveBinWorkspace}
                onUpdateMap={handleUpdateMapData}
                onUpdateRevLimit={handleUpdateRevLimit}
                onUpdateSensorFlags={handleUpdateSensorFlags}
              />
            )
          )}
        </main>
      </div>

      {/* Mobile Bottom Quick Thumb Bar */}
      <nav
        aria-label="เมนูด่วนมือถือ"
        className={`fixed bottom-0 inset-x-0 z-40 lg:hidden grid grid-cols-4 border-t border-[#252A34] bg-[#0E1015]/95 backdrop-blur h-14 ${
          isHorizontalScreen ? 'landscape:hidden' : ''
        }`}
      >
        {[
          { id: 'home' as const, label: 'หน้าหลัก', icon: <Home className="h-4 w-4" /> },
          { id: 'menu4_tuning' as const, label: '1. จูนเครื่อง', icon: <Sliders className="h-4 w-4" /> },
          { id: 'menu1_vault' as const, label: '4. อัดไฟล์', icon: <FileCode2 className="h-4 w-4" /> },
          { id: 'menu2_dtc' as const, label: '2. เช็คโค้ด', icon: <AlertTriangle className="h-4 w-4" /> },
        ].map((tab) => {
          const active = activeMenu === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTo(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-cyan-400' : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab.icon}
              <span className="truncate max-w-full px-1">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
