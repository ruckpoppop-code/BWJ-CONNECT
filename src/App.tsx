import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Bell,
  Bluetooth,
  Box,
  Cable,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Gauge,
  GripVertical,
  Home,
  ImagePlus,
  KeyRound,
  Link2,
  LogOut,
  Maximize2,
  Megaphone,
  Menu,
  MessageCircle,
  Minimize2,
  Palette,
  QrCode,
  Radio,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Sliders,
  Wifi,
  X,
} from 'lucide-react';
import {
  SharedVaultFileRecord,
  HomepageContentVersion,
  adminDeleteVaultFile,
  fetchPublishedHomepageContent,
  fetchSharedVaultFileBin,
  fetchSharedVaultFileXdf,
  fetchSharedVaultFiles,
  getSafeLineGroupUrl,
} from './lib/accessClient';
import { buildHomepagePreviewDocument } from './lib/homepageContentPreview';
import { AccessExpiredScreen } from './components/AccessExpiredScreen';
import { AccessGateScreen } from './components/AccessGateScreen';
import { useAccess } from './components/AccessProvider';
import { AdminCodeConsolePage } from './components/AdminCodeConsolePage';
import { IssueReportGroupPanel } from './components/IssueReportGroupPanel';
import { KlineLogComparePanel } from './components/KlineLogComparePanel';
import { NotificationCenterPage } from './components/NotificationCenterPage';
import {
  DASHBOARD_WIDGET_META,
  DashboardDisplayMode,
  DashboardLayoutState,
  DashboardWidgetId,
  cloneDefaultDashboardLayout,
  loadDashboardLayout,
  moveItemByOffset,
  reorderItems,
  saveDashboardLayout,
} from './lib/dashboardLayout';
import {
  EcuStatusReadCard,
  LatestReadEcuSnapshot,
  buildLatestReadEcuSnapshot,
  hasRealEcmIdentity,
  loadLatestReadEcuSnapshot,
  saveLatestReadEcuSnapshot,
} from './components/EcuStatusReadCard';
import {
  PreFlashKeyCycleModal,
  PreFlashKeyCycleRequest,
} from './components/PreFlashKeyCycleModal';
import { FlashSafetyOverlay } from './components/FlashSafetyOverlay';
import { BwjAnimatedLogo, BwjMenuBannerLogo } from './components/BwjAnimatedLogo';
import { NewYearAnnouncementBanner } from './components/NewYearAnnouncementBanner';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { useHideSignatureMode } from './hooks/usePWAInstall';
import { Rotated90Viewport } from './components/Rotated90Viewport';
import { RunHistoryComparisonChart } from './components/RunHistoryComparisonChart';
import { WirelessConnectPanel } from './components/WirelessConnectPanel';
import { WirelessLogFlashModal } from './components/WirelessLogFlashModal';
import { GiornoLiveMonitorModal } from './components/GiornoLiveMonitorModal';
import { AdminSyncQrModal } from './components/AdminSyncQrModal';
import {
  BwjEcuSyncMessage,
  GIORNO_LIVE_CHANNEL_NAME,
  GiornoBroadcastPayload,
  getRoomCodeFromUrl,
  isStandaloneGiornoView,
} from './lib/giornoLiveChannel';
import { useCrossDeviceSync } from './lib/crossDeviceSync';
import {
  buildEsp32WifiEndpointUrl,
  loadEsp32WifiBoardConfig,
} from './lib/esp32WifiBuilder';
import { generateSimulatedWirelessSample } from './lib/wirelessTelemetrySim';
import {
  LoadedBinEntry,
  Menu1Vault,
  Menu2Dtc,
  Menu3Sensors,
  Menu4Tuning,
} from './components/RemapMenus';
import { Tuning3DGraphSurface } from './components/Tuning3DGraphSurface';
import { MENU_DEFINITIONS } from './data/seedData';
import { useBwjTelemetry } from './hooks/useBwjTelemetry';
import {
  UseKlineAutoConnectReturn,
  useKlineAutoConnect,
} from './hooks/useKlineAutoConnect';
import {
  HONDA_110_160_TUNE_SPECS,
  HondaTuneSpec,
  findHondaTuneSpec,
  generateTunableHondaRom,
} from './lib/hondaBinLibrary';
import {
  ActiveKlineHeader,
  AttachInfoResult,
  FlashProgressEvent,
  HondaEcuFlasher,
  resolveAutoFlashParams,
} from './lib/hondaEcuFlash';
import {
  evaluateXdfEquation,
  invertXdfEquation,
  readNumberFromBin,
  writeNumberToBin,
  writeXdfTableCell,
} from './lib/xdfParser';
import {
  findXdfTableForLayer,
  resolveHondaSpecForProfile,
  resolveXdfForWorkspace,
  writeSensorFlagsToBin,
} from './lib/romCodeSync';
import { parseXdfItemDocument } from './lib/xdfMatcher';
import {
  BwjSatelliteRun,
  DtcFaultCode,
  EcuProfile,
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
  MenuId,
  ModelBinXdfWorkspace,
  SensorDisableFlags,
  TuneFileItem,
  XdfLibraryItem,
} from './types/remap';
import {
  createEmptyBinWorkspace,
  formatDistance,
  getModelFlagsFallback,
  getModelMapFallback,
  loadActiveEcuCode,
  loadBwjRuns,
  loadCustomXdfItems,
  loadDtcCodesByModel,
  loadEcuProfiles,
  loadFuelMixUnit,
  loadMapTablesByModel,
  loadSensorFlagsByModel,
  loadTuneFiles,
  saveActiveEcuCode,
  saveBwjRuns,
  saveCustomXdfItems,
  saveDtcCodesByModel,
  saveEcuProfiles,
  saveFuelMixUnit,
  saveMapTablesByModel,
  saveSensorFlagsByModel,
  saveTuneFiles,
  sanitizeMapTable,
  sanitizeSensorFlags,
  scaleRpmBinsForRevLimit,
} from './utils/storage';
import { applyIdleLopeToMapData, getIdleLopePreset } from './utils/tuningHelpers';
import { deleteBinBlob, loadAllBinBlobs, loadBinBlob, saveBinBlob } from './utils/binBlobStore';
import {
  BackgroundLogoCustomizerPanel,
  MenuThemeCustomizerPanel,
} from './components/ThemeColorControls';
import {
  CustomBackgroundConfig,
  loadCustomBackground,
  saveCustomBackground,
} from './utils/customBackground';
import {
  CustomizableMenuId,
  DEFAULT_MENU_COLORS,
  MenuThemeColorMap,
  TableColorGradientConfig,
  buildAccentThemeCssVars,
  hexToRgb,
  loadMenuThemeColors,
  loadTableGradientConfig,
  resolveCustomizableMenuId,
  saveMenuThemeColors,
  saveTableGradientConfig,
} from './utils/themeColors';

const MENU_SIMPLE_HINTS: Record<MenuId, string> = {
  home: 'หน้าหลัก & จับระยะ GPS',
  menu4_tuning: 'ปรับน้ำมัน-ไฟ ปลดรอบ ปิดเซ็นเซอร์ และอัดไฟล์ลงกล่อง',
  menu2_dtc: 'สแกนดูอาการเสียและลบไฟโชว์รูปเครื่อง',
  menu3_sensors: 'ตารางช่อง AF และดูค่ารอบ คันเร่ง ความร้อน สดๆ',
  menu1_vault: 'เลือกไฟล์ .bin แล้วกดอัดเข้ากล่องได้เลย',
  menu5_graph: 'กราฟ Top Speed & Max RPM แสดงข้อมูลเมื่อลูกค้าใช้งานจริง',
  menu6_3d: 'ดูและดึงจุดตารางน้ำมัน/ไฟแบบ 3D เต็มจอ (แยกออกจากหน้าจูนหลัก)',
  admin_console: 'สร้างรหัสเข้าใช้งานส่งให้ลูกค้าที่ทักเข้ามาและตรวจสอบเวลาใช้งาน',
  notifications: 'ศูนย์แจ้งเตือนรหัสใช้งาน ประกาศแอดมิน และสถานะกล่อง ECU',
};

export default function App() {
  const { session, isBootstrapping, accessState } = useAccess();

  if (isBootstrapping) {
    return (
      <>
        <div className="min-h-screen text-[#F3F4F6] flex flex-col items-center justify-center p-6">
          <div className="carbon-panel w-full max-w-sm rounded-2xl border border-emerald-500/35 px-6 py-8 flex flex-col items-center text-center gap-5 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)]">
            <BwjAnimatedLogo size="md" />
            <div className="space-y-1">
              <h1 className="font-display text-lg font-bold tracking-tight text-white">
                BWJ REMAP
              </h1>
              <p className="text-[11px] font-mono-num uppercase tracking-wider text-emerald-300/85">
                Performance Tuning · K-Line Secure
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 text-xs font-medium text-emerald-300">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>กำลังตรวจสอบสิทธิ์เข้าใช้งานอัตโนมัติ...</span>
            </div>
          </div>
        </div>
        <OfflineIndicator />
      </>
    );
  }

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
  const {
    session,
    systemConfig,
    shareUrl,
    apkDownloadUrl,
    accessState,
    hasAppUpdate,
    latestAppVersion,
    applyAppUpdate,
    signOut,
  } = useAccess();
  const [activeMenu, setActiveMenu] = useState<MenuId>('home');
  const [publishedHomepageContent, setPublishedHomepageContent] =
    useState<HomepageContentVersion | null>(null);
  const [homepageContentError, setHomepageContentError] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [showAnnouncementBanner, setShowAnnouncementBanner] = useState(false);
  const [hideSignature, setHideSignature] = useHideSignatureMode();
  const [dashboardLayout, setDashboardLayout] = useState<DashboardLayoutState>(() =>
    loadDashboardLayout()
  );
  const [isEditingDashboard, setIsEditingDashboard] = useState(false);
  const [draggingWidgetId, setDraggingWidgetId] = useState<DashboardWidgetId | null>(null);
  const [dragOverWidgetId, setDragOverWidgetId] = useState<DashboardWidgetId | null>(null);
  const [demoFlashActive, setDemoFlashActive] = useState(false);
  const [demoFlashProgress, setDemoFlashProgress] = useState<FlashProgressEvent | null>(null);
  const [demoFlashBatteryV, setDemoFlashBatteryV] = useState<number>(12.6);

  useEffect(() => {
    if (activeMenu !== 'home') return;
    let cancelled = false;
    const loadPublishedContent = async () => {
      try {
        const content = await fetchPublishedHomepageContent();
        if (cancelled) return;
        setPublishedHomepageContent(content);
        setHomepageContentError('');
      } catch (error) {
        if (cancelled) return;
        setHomepageContentError(
          error instanceof Error ? error.message : 'โหลดเนื้อหาหน้าแรกไม่สำเร็จ'
        );
      }
    };
    void loadPublishedContent();
    const timer = window.setInterval(() => void loadPublishedContent(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeMenu]);

  useEffect(() => {
    if (!demoFlashActive) {
      setDemoFlashProgress(null);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed < 2400) {
        const countdown = Math.max(1, Math.ceil((2400 - elapsed) / 800));
        setDemoFlashBatteryV(Number((12.65 + Math.sin(elapsed / 300) * 0.12).toFixed(2)));
        setDemoFlashProgress({
          phase: 'pre-write',
          percentage: 0,
          writtenBlocks: 0,
          totalBlocks: 512,
          countdown,
        });
        return;
      }
      const writeElapsed = elapsed - 2400;
      const writeDuration = 8000;
      if (writeElapsed < writeDuration) {
        const ratio = writeElapsed / writeDuration;
        const percentage = Math.min(100, Math.round(ratio * 100));
        const writtenBlocks = Math.min(512, Math.round(ratio * 512));
        const etaSeconds = Math.max(1, Math.ceil((writeDuration - writeElapsed) / 1000));
        setDemoFlashBatteryV(Number((12.52 + Math.sin(elapsed / 420) * 0.14).toFixed(2)));
        setDemoFlashProgress({
          phase: 'writing',
          percentage,
          writtenBlocks,
          totalBlocks: 512,
          etaSeconds,
        });
        return;
      }
      if (writeElapsed < writeDuration + 1400) {
        setDemoFlashBatteryV(12.7);
        setDemoFlashProgress({
          phase: 'writing',
          percentage: 100,
          writtenBlocks: 512,
          totalBlocks: 512,
          etaSeconds: 0,
        });
        return;
      }
      window.clearInterval(timer);
      setDemoFlashActive(false);
    }, 100);
    return () => window.clearInterval(timer);
  }, [demoFlashActive]);

  useEffect(() => {
    saveDashboardLayout(dashboardLayout);
  }, [dashboardLayout]);

  const handleSetDashboardMode = useCallback((displayMode: DashboardDisplayMode) => {
    setDashboardLayout((prev) => ({ ...prev, displayMode }));
  }, []);

  const handleSetDashboardColumns = useCallback((gridColumns: 1 | 2) => {
    setDashboardLayout((prev) => ({ ...prev, gridColumns }));
  }, []);

  const handleReorderDashboardWidgets = useCallback((fromIndex: number, toIndex: number) => {
    setDashboardLayout((prev) => ({
      ...prev,
      widgets: reorderItems(prev.widgets, fromIndex, toIndex),
    }));
  }, []);

  const handleMoveDashboardWidget = useCallback((index: number, delta: number) => {
    setDashboardLayout((prev) => ({
      ...prev,
      widgets: moveItemByOffset(prev.widgets, index, delta),
    }));
  }, []);

  const handleToggleDashboardWidgetVisibility = useCallback((id: DashboardWidgetId) => {
    setDashboardLayout((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)),
    }));
  }, []);

  const handleToggleDashboardWidgetSpan = useCallback((id: DashboardWidgetId) => {
    setDashboardLayout((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) =>
        w.id === id ? { ...w, span: w.span === 'full' ? 'half' : 'full' } : w
      ),
    }));
  }, []);

  const handleResetDashboardLayout = useCallback(() => {
    setDashboardLayout(cloneDefaultDashboardLayout());
  }, []);

  const [appUiMode, setAppUiMode] = useState<'EASY' | 'PRO'>(() => {
    try {
      const saved = window.localStorage.getItem('bwj_flash_ui_mode');
      return saved === 'PRO' ? 'PRO' : 'EASY';
    } catch {
      return 'EASY';
    }
  });

  useEffect(() => {
    const syncUiMode = (event: Event) => {
      const custom = event as CustomEvent<'EASY' | 'PRO'>;
      if (custom.detail === 'EASY' || custom.detail === 'PRO') {
        setAppUiMode(custom.detail);
        return;
      }
      try {
        const saved = window.localStorage.getItem('bwj_flash_ui_mode');
        setAppUiMode(saved === 'PRO' ? 'PRO' : 'EASY');
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener('bwj-ui-mode-change', syncUiMode);
    window.addEventListener('storage', syncUiMode);
    return () => {
      window.removeEventListener('bwj-ui-mode-change', syncUiMode);
      window.removeEventListener('storage', syncUiMode);
    };
  }, []);

  const toggleAppUiMode = useCallback(() => {
    setAppUiMode((prev) => {
      const next = prev === 'EASY' ? 'PRO' : 'EASY';
      try {
        window.localStorage.setItem('bwj_flash_ui_mode', next);
        window.dispatchEvent(new CustomEvent('bwj-ui-mode-change', { detail: next }));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const visibleMenuDefinitions = useMemo(() => {
    if (appUiMode === 'PRO' || accessState.isAdmin) {
      return MENU_DEFINITIONS;
    }
    return MENU_DEFINITIONS.filter((m) => m.id !== 'menu6_3d');
  }, [appUiMode, accessState.isAdmin]);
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
    if (!accessState.isPermanent && accessState.remainingDays <= 2) count += 1;
    return count;
  }, [hasUnreadAnnouncement, accessState.isPermanent, accessState.remainingDays]);
  const [landscapePref, setLandscapePref] = useState<'AUTO' | 'FORCE_90' | 'OFF'>('AUTO');
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth && window.innerWidth < 768 : false
  );

  useEffect(() => {
    const checkViewport = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 768;
      setIsPortraitMobile(portrait);
      if (!portrait) {
        setLandscapePref((prev) => (prev === 'FORCE_90' ? 'AUTO' : prev));
      }
    };
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
    };
  }, []);

  const isHorizontalScreen =
    activeMenu === 'menu4_tuning' ||
    activeMenu === 'menu3_sensors' ||
    activeMenu === 'menu6_3d';

  const isTuningRotated90 =
    isHorizontalScreen &&
    (landscapePref === 'FORCE_90' || (landscapePref === 'AUTO' && isPortraitMobile));

  const toggleTuningRotate90 = () => {
    setLandscapePref(isTuningRotated90 ? 'OFF' : 'FORCE_90');
  };

  const [ecuProfiles, setEcuProfiles] = useState<EcuProfile[]>(loadEcuProfiles);
  const [activeEcuCode, setActiveEcuCode] = useState<string>(loadActiveEcuCode);
  const [autoMatchedEcuCode, setAutoMatchedEcuCode] = useState<string | null>(null);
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
  const [customBinsByModel, setCustomBinsByModel] = useState<
    Record<string, { binBytes: Uint8Array; fileName: string }>
  >({});
  const [savedBinBlobs, setSavedBinBlobs] = useState<Record<string, Uint8Array>>({});
  const [customXdfItems, setCustomXdfItems] = useState<XdfLibraryItem[]>(loadCustomXdfItems);
  const [sharedVaultFiles, setSharedVaultFiles] = useState<SharedVaultFileRecord[]>([]);
  const [sharedXdfXmlById, setSharedXdfXmlById] = useState<Record<string, string>>({});
  const [vaultSavedFocusSeq, setVaultSavedFocusSeq] = useState(0);
  const [openTuningBrowserSeq, setOpenTuningBrowserSeq] = useState(0);
  const [bwjRuns, setBwjRuns] = useState<BwjSatelliteRun[]>(loadBwjRuns);
  const [skipNotice, setSkipNotice] = useState(false);
  const [menuColors, setMenuColors] = useState<MenuThemeColorMap>(loadMenuThemeColors);
  const [tableGradient, setTableGradient] = useState<TableColorGradientConfig>(loadTableGradientConfig);
  const [showMenuColorPanel, setShowMenuColorPanel] = useState(false);
  const [customBackground, setCustomBackground] =
    useState<CustomBackgroundConfig>(loadCustomBackground);
  const [showBgLogoPanel, setShowBgLogoPanel] = useState(false);
  const [wirelessModalState, setWirelessModalState] = useState<{
    open: boolean;
    tab: 'BLUETOOTH' | 'WIFI';
  }>({ open: false, tab: 'BLUETOOTH' });
  const [wirelessFlashModalOpen, setWirelessFlashModalOpen] = useState(false);
  const [giornoMonitorOpen, setGiornoMonitorOpen] = useState(false);
  const [adminQrModalOpen, setAdminQrModalOpen] = useState(false);
  const [wirelessSimEnabled, setWirelessSimEnabled] = useState(false);
  const [simLiveSample, setSimLiveSample] = useState<LiveTelemetrySample>(() => ({
    timestamp: 0,
    rpm: 0,
    tpsPct: 0,
    afr: 0,
    ectC: 0,
    iatC: 0,
    batteryV: 0,
    ignAdvanceDeg: 0,
    injectorMs: 0,
    mapKpa: 0,
  }));
  const [simHistory, setSimHistory] = useState<LiveTelemetrySample[]>([]);
  const [simPacketCount, setSimPacketCount] = useState(0);
  const standaloneGiornoMode = useMemo(() => isStandaloneGiornoView(), []);
  const initialRoomCodeFromUrl = useMemo(() => getRoomCodeFromUrl(), []);
  const [latestReadEcu, setLatestReadEcu] = useState<LatestReadEcuSnapshot | null>(
    loadLatestReadEcuSnapshot
  );
  const klineMetaRef = useRef<{
    connectionType: string;
    deviceLabel: string;
    activeHeader: ActiveKlineHeader;
    ecmInfo: AttachInfoResult | null;
  }>({
    connectionType: 'NONE',
    deviceLabel: '',
    activeHeader: '0x72',
    ecmInfo: null,
  });
  const [preFlashRequest, setPreFlashRequest] =
    useState<PreFlashKeyCycleRequest | null>(null);
  const pendingFlashJobRef = useRef<{
    bytes: Uint8Array;
    options?: Parameters<UseKlineAutoConnectReturn['startFlash']>[1];
    resolve: (ok: boolean) => void;
  } | null>(null);
  const preFlashCancelledRef = useRef(false);

  const activeCustomizableMenuId = resolveCustomizableMenuId(activeMenu);
  const activeMenuAccentHex =
    menuColors[activeCustomizableMenuId] ?? DEFAULT_MENU_COLORS[activeCustomizableMenuId];

  const activeThemeCssVars = useMemo(
    () => buildAccentThemeCssVars(activeMenuAccentHex),
    [activeMenuAccentHex]
  );

  useEffect(() => {
    saveMenuThemeColors(menuColors);
  }, [menuColors]);

  useEffect(() => {
    saveTableGradientConfig(tableGradient);
  }, [tableGradient]);

  useEffect(() => {
    saveCustomBackground(customBackground);
  }, [customBackground]);

  useEffect(() => {
    const { r, g, b } = hexToRgb(activeMenuAccentHex);
    document.documentElement.style.setProperty('--bwj-accent', activeMenuAccentHex);
    document.documentElement.style.setProperty('--bwj-accent-rgb', `${r}, ${g}, ${b}`);
  }, [activeMenuAccentHex]);

  const handleChangeMenuColor = useCallback((menuId: CustomizableMenuId, hex: string) => {
    setMenuColors((prev) => ({ ...prev, [menuId]: hex }));
  }, []);

  const handleApplyColorToAllMenus = useCallback((hex: string) => {
    setMenuColors({
      home: hex,
      menu4_tuning: hex,
      menu2_dtc: hex,
      menu3_sensors: hex,
      menu1_vault: hex,
      menu5_graph: hex,
      menu6_3d: hex,
    });
  }, []);

  const handleResetAllMenuColors = useCallback(() => {
    setMenuColors({ ...DEFAULT_MENU_COLORS });
  }, []);

  useEffect(() => {
    let active = true;
    loadAllBinBlobs()
      .then((blobs) => {
        if (active && Object.keys(blobs).length > 0) {
          setSavedBinBlobs((prev) => ({ ...blobs, ...prev }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => saveEcuProfiles(ecuProfiles), [ecuProfiles]);
  useEffect(() => saveActiveEcuCode(activeEcuCode), [activeEcuCode]);
  useEffect(() => saveFuelMixUnit(fuelUnit), [fuelUnit]);
  useEffect(() => saveTuneFiles(tuneFiles), [tuneFiles]);
  useEffect(() => saveCustomXdfItems(customXdfItems), [customXdfItems]);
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

  const refreshSharedVaultFiles = useCallback(async () => {
    if (!accessState.isAccessAllowed) return;
    try {
      const files = await fetchSharedVaultFiles();
      setSharedVaultFiles(files);
    } catch {
      // Ignore transient network errors; local catalog still remains usable
    }
  }, [accessState.isAccessAllowed]);

  useEffect(() => {
    void refreshSharedVaultFiles();
  }, [refreshSharedVaultFiles]);

  const ensureSharedBinBytes = useCallback(
    async (fileId: string): Promise<Uint8Array | null> => {
      const cached = savedBinBlobs[fileId];
      if (cached && cached.length > 0) return cached;
      if (!fileId.startsWith('vf_')) return null;
      try {
        const res = await fetchSharedVaultFileBin(fileId);
        setSavedBinBlobs((prev) => ({ ...prev, [fileId]: res.bytes }));
        void saveBinBlob(fileId, res.bytes);
        return res.bytes;
      } catch {
        return null;
      }
    },
    [savedBinBlobs]
  );

  const ensureSharedXdfXml = useCallback(
    async (item: XdfLibraryItem): Promise<string> => {
      if (item.xmlContent) return item.xmlContent;
      if (sharedXdfXmlById[item.id]) return sharedXdfXmlById[item.id];
      if (!item.id.startsWith('vf_')) return '';
      try {
        const res = await fetchSharedVaultFileXdf(item.id);
        setSharedXdfXmlById((prev) => ({ ...prev, [item.id]: res.xmlContent }));
        return res.xmlContent;
      } catch {
        return '';
      }
    },
    [sharedXdfXmlById]
  );

  const mergedTuneFiles = useMemo(() => {
    const sharedBins: TuneFileItem[] = sharedVaultFiles
      .filter((f) => f.kind === 'BIN')
      .map((f) => ({
        id: f.id,
        fileName: f.fileName,
        ecuCode: f.ecuCode,
        stageLabel: f.stageLabel || 'ไฟล์จากแอดมิน',
        fuelSpec: f.fuelSpec || 'Gasohol 95 / E20',
        checksumHex: f.checksumHex || '0xAUTO',
        sizeKb: f.sizeKb,
        updatedAt: new Date(f.uploadedAtMs).toLocaleString('sv-SE').slice(0, 16),
        notes: f.notes,
        isUserSaved: true,
        revLimitRpm: f.revLimitRpm ?? undefined,
        binModelLabel: f.modelLabel,
      }));
    const seenIds = new Set<string>();
    const seenFileNames = new Set<string>();
    const uniqueShared = sharedBins.filter((item) => {
      const nameKey = item.fileName.trim().toLowerCase();
      if (seenIds.has(item.id) || seenFileNames.has(nameKey)) return false;
      seenIds.add(item.id);
      seenFileNames.add(nameKey);
      return true;
    });

    const uniqueTuneFiles = tuneFiles.filter((item) => {
      const nameKey = item.fileName.trim().toLowerCase();
      if (seenIds.has(item.id) || seenFileNames.has(nameKey)) return false;
      seenIds.add(item.id);
      seenFileNames.add(nameKey);
      return true;
    });

    return [...uniqueShared, ...uniqueTuneFiles];
  }, [sharedVaultFiles, tuneFiles]);

  const mergedCustomXdfItems = useMemo(() => {
    const sharedXdfs: XdfLibraryItem[] = sharedVaultFiles
      .filter((f) => f.kind === 'XDF')
      .map((f) => ({
        id: f.id,
        fileName: f.fileName,
        ecuCode: f.ecuCode,
        modelLabel: f.modelLabel,
        romSizeKb: 256,
        tableCount: f.tableCount,
        scalarCount: f.scalarCount,
        updatedAt: new Date(f.uploadedAtMs).toLocaleString('sv-SE').slice(0, 16),
        isUserUploaded: true,
        xmlContent: sharedXdfXmlById[f.id],
        notes: f.notes,
      }));
    const seen = new Set(sharedXdfs.map((item) => item.id));
    return [...sharedXdfs, ...customXdfItems.filter((item) => !seen.has(item.id))];
  }, [sharedVaultFiles, sharedXdfXmlById, customXdfItems]);

  const activeMapTable = useMemo(
    () =>
      mapTablesByModel[activeEcuProfile.code] ??
      getModelMapFallback(activeEcuProfile.code),
    [mapTablesByModel, activeEcuProfile.code]
  );

  const activeModelFilesCount = useMemo(
    () => mergedTuneFiles.filter((f) => f.ecuCode === activeEcuProfile.code).length,
    [mergedTuneFiles, activeEcuProfile.code]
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

  const handleDeleteRun = useCallback((id: string) => {
    setBwjRuns((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleClearAllRuns = useCallback(() => {
    setBwjRuns([]);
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
      const hintCorpus = [info.partCodeHint, info.detectedSeriesLabel]
        .filter(Boolean)
        .join(' ')
        .toUpperCase();
      const normalizedHint = hintCorpus
        .replace(/\bK3MF/g, 'K3M')
        .replace(/\bK2TA/g, 'K2T')
        .replace(/\bK60[SF]/g, 'K60')
        .replace(/\bK59K/g, 'K59')
        .replace(/\bK36[FS]/g, 'K36')
        .replace(/\bK1Z[FP]/g, 'K1Z')
        .replace(/\bK97F/g, 'K97')
        .replace(/\bK12M/g, 'K12')
        .replace(/\bK2SF/g, 'K2S')
        .replace(/\bK0WF/g, 'K0W')
        .replace(/\bK58M/g, 'K58');
      const compactCorpus = normalizedHint.replace(/[^A-Z0-9]/g, '');

      const preferManufacturer = (candidates: EcuProfile[]): EcuProfile | undefined => {
        if (candidates.length === 0) return undefined;
        let pool = candidates;
        if (hintCorpus.includes('CLICK150')) {
          const c150 = pool.filter((c) => c.modelName.toUpperCase().includes('150'));
          if (c150.length > 0) pool = c150;
        } else if (hintCorpus.includes('CLICK125')) {
          const c125 = pool.filter((c) => c.modelName.toUpperCase().includes('125'));
          if (c125.length > 0) pool = c125;
        }
        if (info.manufacturerHint === 'SHINDENGEN') {
          return (
            pool.find((c) => c.manufacturer.toUpperCase().includes('SHINDENGEN')) ??
            pool[0]
          );
        }
        if (info.manufacturerHint === 'KEIHIN') {
          return (
            pool.find((c) => c.manufacturer.toUpperCase().includes('KEIHIN')) ??
            pool[0]
          );
        }
        return pool[0];
      };

      let matched: EcuProfile | undefined;

      // 1. User-confirmed ECM ID -> model mapping takes top priority
      if (info.ecmId && info.ecmId !== '-') {
        try {
          const rawMap = window.localStorage.getItem('bwj_ecm_id_model_map_v1');
          if (rawMap) {
            const parsed = JSON.parse(rawMap) as Record<string, string>;
            const learnedCode = parsed[info.ecmId];
            if (learnedCode) {
              matched = ecuProfiles.find((e) => e.code === learnedCode);
            }
          }
        } catch {
          // ignore localStorage read errors
        }
      }

      // 2. Exact part code match -> 3. Sub-code match -> 4. Series code match (only when hintCorpus is present)
      if (!matched && normalizedHint.length >= 3) {
        matched =
          ecuProfiles.find((ecu) => {
            const codeUpper = ecu.code.toUpperCase();
            const partOnly = codeUpper.replace(/^(KEIHIN|SHINDENGEN)-/, '');
            const compactPart = partOnly.replace(/[^A-Z0-9]/g, '');
            return (
              hintCorpus.includes(codeUpper) ||
              hintCorpus.includes(partOnly) ||
              normalizedHint.includes(partOnly) ||
              compactCorpus.includes(compactPart)
            );
          }) ??
          preferManufacturer(
            ecuProfiles.filter((ecu) => {
              const parts = ecu.code.toUpperCase().split('-');
              const subCode = parts.length >= 2 ? parts.slice(-2).join('-') : parts[parts.length - 1];
              const compactSub = subCode.replace(/[^A-Z0-9]/g, '');
              return (
                subCode.length >= 4 &&
                (hintCorpus.includes(subCode) ||
                  normalizedHint.includes(subCode) ||
                  compactCorpus.includes(compactSub))
              );
            })
          ) ??
          preferManufacturer(
            ecuProfiles.filter((ecu) => {
              const parts = ecu.code.toUpperCase().split('-');
              const seriesCode = parts.length >= 3 ? parts[parts.length - 2] : parts[parts.length - 1];
              return (
                seriesCode.length >= 3 &&
                (hintCorpus.includes(seriesCode) || normalizedHint.includes(seriesCode))
              );
            })
          );
      }

      if (matched) {
        const matchedCode = matched.code;
        setAutoMatchedEcuCode(matchedCode);
        setActiveEcuCode(matchedCode);
        setEcuProfiles((prev) =>
          prev.map((ecu) =>
            ecu.code === matchedCode
              ? { ...ecu, flashCount: info.flashCount }
              : ecu
          )
        );
      } else {
        setAutoMatchedEcuCode(null);
        setEcuProfiles((prev) =>
          prev.map((ecu) =>
            ecu.code === activeEcuProfile.code
              ? { ...ecu, flashCount: info.flashCount }
              : ecu
          )
        );
      }

      if (hasRealEcmIdentity(info)) {
        const snap = buildLatestReadEcuSnapshot(info, {
          matchedEcuCode: matched?.code ?? null,
          matchedModelName: matched?.modelName ?? null,
          connectionType: klineMetaRef.current.connectionType,
          deviceLabel: klineMetaRef.current.deviceLabel,
          activeHeader: info.activeHeader ?? klineMetaRef.current.activeHeader,
        });
        setLatestReadEcu(snap);
        saveLatestReadEcuSnapshot(snap);
      }
    },
    [activeEcuProfile.code, ecuProfiles]
  );

  const kline = useKlineAutoConnect({
    onEcmInfoRead: handleEcmInfoRead,
    onHardwareConnectionChange: telemetry.setOtgConnected,
    onLiveTelemetry: telemetry.pushHardwareTelemetry,
  });

  const wifiProbeBusyRef = useRef(false);
  useEffect(() => {
    if (!accessState.isAccessAllowed || standaloneGiornoMode) return;

    let cancelled = false;
    const trySilentWifiBoardConnect = async () => {
      if (cancelled || wifiProbeBusyRef.current) return;
      if (kline.isConnected || kline.isAutoScanning) return;
      const cfg = loadEsp32WifiBoardConfig();
      if (!cfg.autoConnectWifi) return;

      const endpoint = buildEsp32WifiEndpointUrl(cfg);
      const isHttpsPage =
        typeof window !== 'undefined' && window.location.protocol === 'https:';
      if (isHttpsPage && /^(ws|http):\/\//i.test(endpoint)) {
        return;
      }
      wifiProbeBusyRef.current = true;
      try {
        if (cfg.protocolMode === 'HTTP') {
          const ctrl = new AbortController();
          const tid = window.setTimeout(() => ctrl.abort(), 1400);
          try {
            const res = await fetch(endpoint, {
              method: 'GET',
              cache: 'no-store',
              signal: ctrl.signal,
            });
            if (!cancelled && res.ok) {
              kline.setWifiProtocolMode('HTTP');
              kline.setWifiEndpoint(endpoint);
              await kline.connectWifi(endpoint, 'HTTP');
            }
          } finally {
            window.clearTimeout(tid);
          }
        } else {
          const reachable = await new Promise<boolean>((resolve) => {
            let done = false;
            try {
              const probeWs = new WebSocket(endpoint);
              const tid = window.setTimeout(() => {
                if (!done) {
                  done = true;
                  try {
                    probeWs.close();
                  } catch {
                    // ignore
                  }
                  resolve(false);
                }
              }, 1400);
              probeWs.onopen = () => {
                window.clearTimeout(tid);
                if (!done) {
                  done = true;
                  try {
                    probeWs.close();
                  } catch {
                    // ignore
                  }
                  resolve(true);
                }
              };
              probeWs.onerror = () => {
                window.clearTimeout(tid);
                if (!done) {
                  done = true;
                  resolve(false);
                }
              };
            } catch {
              resolve(false);
            }
          });
          if (!cancelled && reachable) {
            kline.setWifiProtocolMode('WS');
            kline.setWifiEndpoint(endpoint);
            await kline.connectWifi(endpoint, 'WS');
          }
        }
      } catch {
        // ESP32 AP not reachable right now; keep silent
      } finally {
        wifiProbeBusyRef.current = false;
      }
    };

    void trySilentWifiBoardConnect();
    const onFocusOrOnline = () => void trySilentWifiBoardConnect();
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
    };
  }, [
    accessState.isAccessAllowed,
    standaloneGiornoMode,
    kline.isConnected,
    kline.isAutoScanning,
    kline.setWifiProtocolMode,
    kline.setWifiEndpoint,
    kline.connectWifi,
  ]);

  useEffect(() => {
    klineMetaRef.current = {
      connectionType: kline.connectionType,
      deviceLabel: kline.deviceLabel,
      activeHeader: kline.activeHeader,
      ecmInfo: kline.ecmInfo,
    };
    if (hasRealEcmIdentity(kline.ecmInfo)) {
      const matchedProfile = autoMatchedEcuCode
        ? ecuProfiles.find((e) => e.code === autoMatchedEcuCode)
        : undefined;
      const snap = buildLatestReadEcuSnapshot(kline.ecmInfo, {
        matchedEcuCode: matchedProfile?.code ?? null,
        matchedModelName: matchedProfile?.modelName ?? null,
        connectionType: kline.connectionType,
        deviceLabel: kline.deviceLabel,
        activeHeader: kline.ecmInfo.activeHeader ?? kline.activeHeader,
      });
      setLatestReadEcu(snap);
      saveLatestReadEcuSnapshot(snap);
    }
  }, [
    kline.connectionType,
    kline.deviceLabel,
    kline.activeHeader,
    kline.ecmInfo,
    autoMatchedEcuCode,
    ecuProfiles,
  ]);

  const handleClearLatestReadEcu = useCallback(() => {
    setLatestReadEcu(null);
    saveLatestReadEcuSnapshot(null);
  }, []);

  const guardedStartFlash = useCallback<UseKlineAutoConnectReturn['startFlash']>(
    (binBytes, options) => {
      preFlashCancelledRef.current = false;
      if (pendingFlashJobRef.current) {
        pendingFlashJobRef.current.resolve(false);
        pendingFlashJobRef.current = null;
      }
      return new Promise<boolean>((resolve) => {
        pendingFlashJobRef.current = { bytes: binBytes, options, resolve };
        setPreFlashRequest({
          binFileName:
            options?.binFileName || activeBinWorkspace.binFileName || 'tuned_ecu.bin',
          sizeBytes: binBytes.length,
          forceRecovery: Boolean(options?.forceRecovery),
          startOffsetHex: options?.startOffsetHex,
          checksumOffsetHex: options?.checksumOffsetHex,
        });
      });
    },
    [activeBinWorkspace.binFileName]
  );

  const handleConfirmPreFlashModal = useCallback(async () => {
    const job = pendingFlashJobRef.current;
    pendingFlashJobRef.current = null;
    setPreFlashRequest(null);
    if (!job) return;
    const mergedOptions = {
      ...(job.options ?? {}),
      ecmInfo: klineMetaRef.current.ecmInfo ?? job.options?.ecmInfo,
    };
    const ok = await kline.startFlash(job.bytes, mergedOptions);
    job.resolve(ok);
  }, [kline.startFlash]);

  const handleCancelPreFlashModal = useCallback(() => {
    const job = pendingFlashJobRef.current;
    pendingFlashJobRef.current = null;
    setPreFlashRequest(null);
    preFlashCancelledRef.current = true;
    if (!job) return;
    kline.appendLog(
      'info',
      'ยกเลิกการอัดไฟล์ก่อนยืนยันปิด-เปิดสวิตช์กุญแจ (ยังไม่ได้เขียนข้อมูลลงกล่อง ECU)'
    );
    job.resolve(false);
  }, [kline.appendLog]);

  const wasLastPreFlashCancelled = useCallback(
    () => preFlashCancelledRef.current,
    []
  );

  const guardedKline = useMemo<UseKlineAutoConnectReturn>(
    () => ({
      ...kline,
      startFlash: guardedStartFlash,
    }),
    [kline, guardedStartFlash]
  );

  const [autoJumpAfOnStop, setAutoJumpAfOnStop] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('bwj_auto_af_on_stop_v1');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [tuningLandscapeTab, setTuningLandscapeTab] = useState<
    'MAPS' | '2D_GRAPH' | 'IGNITION_BUILDER' | 'AFR_AUTO' | 'AF_LIVE' | 'SENSORS'
  >('MAPS');
  const [externalAfLiveTrigger, setExternalAfLiveTrigger] = useState<{
    seq: number;
    reason?: string;
  } | null>(null);
  const engineWasRunningForAfRef = useRef(false);
  const engineStopTimerRef = useRef<number | null>(null);
  const engineStaleTimerRef = useRef<number | null>(null);

  const toggleAutoJumpAfOnStop = useCallback(() => {
    setAutoJumpAfOnStop((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bwj_auto_af_on_stop_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const clearTimers = () => {
      if (engineStopTimerRef.current !== null) {
        window.clearTimeout(engineStopTimerRef.current);
        engineStopTimerRef.current = null;
      }
      if (engineStaleTimerRef.current !== null) {
        window.clearTimeout(engineStaleTimerRef.current);
        engineStaleTimerRef.current = null;
      }
    };

    if (kline.isFlashing || kline.isReadingRom) {
      clearTimers();
      return;
    }

    const rpm = telemetry.liveTelemetry.rpm;
    const ts = telemetry.liveTelemetry.timestamp;
    const isRunningNow = ts > 0 && rpm >= 300;
    const onTuningScreen =
      activeMenu === 'menu6_3d' ||
      (activeMenu === 'menu4_tuning' && tuningLandscapeTab !== 'AF_LIVE');

    const triggerJump = (reason: string) => {
      clearTimers();
      engineWasRunningForAfRef.current = false;
      if (!autoJumpAfOnStop || !onTuningScreen) return;
      setActiveMenu('menu4_tuning');
      setExternalAfLiveTrigger({ seq: Date.now(), reason });
    };

    if (isRunningNow) {
      engineWasRunningForAfRef.current = true;
      if (engineStopTimerRef.current !== null) {
        window.clearTimeout(engineStopTimerRef.current);
        engineStopTimerRef.current = null;
      }
      if (engineStaleTimerRef.current !== null) {
        window.clearTimeout(engineStaleTimerRef.current);
      }
      engineStaleTimerRef.current = window.setTimeout(() => {
        engineStaleTimerRef.current = null;
        if (engineWasRunningForAfRef.current) {
          triggerJump('ดับรถ / ปิดสวิตช์กุญแจ');
        }
      }, 1600);
      return clearTimers;
    }

    if (engineWasRunningForAfRef.current) {
      if (engineStaleTimerRef.current !== null) {
        window.clearTimeout(engineStaleTimerRef.current);
        engineStaleTimerRef.current = null;
      }
      if (!kline.isConnected) {
        engineStopTimerRef.current = window.setTimeout(() => {
          engineStopTimerRef.current = null;
          if (engineWasRunningForAfRef.current) {
            triggerJump('ดับรถ / ปิดสวิตช์กุญแจ');
          }
        }, 220);
      } else if (rpm < 120) {
        engineStopTimerRef.current = window.setTimeout(() => {
          engineStopTimerRef.current = null;
          if (engineWasRunningForAfRef.current) {
            triggerJump('ดับเครื่องยนต์ (0 RPM)');
          }
        }, 650);
      }
    }

    return clearTimers;
  }, [
    telemetry.liveTelemetry.rpm,
    telemetry.liveTelemetry.timestamp,
    kline.isConnected,
    kline.isFlashing,
    kline.isReadingRom,
    activeMenu,
    tuningLandscapeTab,
    autoJumpAfOnStop,
  ]);

  useEffect(() => {
    if (!kline.isConnected || !kline.ecmInfo) {
      setAutoMatchedEcuCode(null);
    }
  }, [kline.isConnected, kline.ecmInfo]);

  useEffect(() => {
    const mfg = activeEcuProfile.manufacturer.toUpperCase();
    kline.setPreferredManufacturer(
      mfg.includes('SHINDENGEN') ? 'SHINDENGEN' : mfg.includes('KEIHIN') ? 'KEIHIN' : null
    );
  }, [activeEcuProfile.manufacturer, kline.isConnected, kline.setPreferredManufacturer]);

  const detectedEcuDisplayLabel = useMemo(() => {
    if (!kline.isConnected || !kline.ecmInfo) return '';
    const info = kline.ecmInfo;
    if (autoMatchedEcuCode) {
      const idPart = info.ecmId && info.ecmId !== '-' ? ` · รหัสกล่อง ${info.ecmId}` : '';
      return `${activeEcuProfile.modelName}${idPart}`;
    }
    const brandText =
      info.detectedSeriesLabel ||
      (info.manufacturerHint === 'SHINDENGEN'
        ? 'กล่อง Shindengen PGM-FI'
        : info.manufacturerHint === 'KEIHIN'
        ? 'กล่อง Keihin PGM-FI'
        : 'กล่อง Honda PGM-FI');
    const partText = info.partCodeHint ? ` (${info.partCodeHint})` : '';
    const idText = info.ecmId && info.ecmId !== '-' ? ` · รหัสกล่อง ${info.ecmId}` : '';
    return `${brandText}${partText}${idText}`;
  }, [
    kline.isConnected,
    kline.ecmInfo,
    autoMatchedEcuCode,
    activeEcuProfile.modelName,
  ]);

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
    menu5_graph: <BarChart3 className="h-4 w-4" />,
    menu6_3d: <Box className="h-4 w-4" />,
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
      nextShiftRpmBins: number[],
      nextTpsBins?: number[]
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

      // 2. Patch XDF rev_limit scalar & table X-axis RPM / Y-axis TPS bins if present
      const effectiveXdf =
        ws.xdfDoc ?? resolveXdfForWorkspace(ws, activeEcuProfile).xdfDoc;
      if (effectiveXdf) {
        effectiveXdf.scalars.forEach((sc) => {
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

        effectiveXdf.tables.forEach((tbl) => {
          const xEmb = tbl.xAxis?.embedded;
          if (xEmb && tbl.xAxis?.unit?.toUpperCase() === 'RPM') {
            const binsToWrite =
              tbl.id === 'shift_ign_map' || tbl.id === 'shift_fuel_map'
                ? nextShiftRpmBins
                : nextRpmBins;
            const stepBytes = Math.max(
              1,
              Math.round((xEmb.minorStrideBits || xEmb.bits) / 8)
            );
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
          }

          const yEmb = tbl.yAxis?.embedded;
          if (
            nextTpsBins &&
            nextTpsBins.length > 0 &&
            yEmb &&
            tbl.yAxis?.unit?.toUpperCase().includes('TPS')
          ) {
            const stepBytes = Math.max(
              1,
              Math.round((yEmb.minorStrideBits || yEmb.bits) / 8)
            );
            const count = Math.min(tbl.yAxis!.indexCount, nextTpsBins.length);
            for (let i = 0; i < count; i++) {
              const rawInt = invertXdfEquation(
                tbl.yAxis!.equation,
                nextTpsBins[i],
                yEmb.bits,
                yEmb.signed
              );
              writeNumberToBin(
                nextBytes,
                yEmb.address + i * stepBytes,
                rawInt,
                yEmb.bits,
                yEmb.littleEndian
              );
            }
          }
        });
      }

      return { ...ws, xdfDoc: ws.xdfDoc ?? effectiveXdf, binBytes: nextBytes };
    },
    [activeEcuProfile]
  );

  const patchWorkspaceWithSensorFlags = useCallback(
    (ws: ModelBinXdfWorkspace, nextFlags: SensorDisableFlags): ModelBinXdfWorkspace => {
      if (!ws.binBytes) return ws;
      const effectiveXdf =
        ws.xdfDoc ?? resolveXdfForWorkspace(ws, activeEcuProfile).xdfDoc;
      const nextBytes = writeSensorFlagsToBin(ws.binBytes, effectiveXdf, nextFlags);
      return { ...ws, xdfDoc: ws.xdfDoc ?? effectiveXdf, binBytes: nextBytes };
    },
    [activeEcuProfile]
  );

  const handleUpdateRevLimit = (rpm: number, autoScale = true) => {
    if (!Number.isFinite(rpm)) return;
    const clampedRpm = Math.max(4000, Math.min(16000, Math.round(rpm)));
    const code = activeEcuProfile.code;
    const baseFallback = getModelMapFallback(code);
    const curMap = mapTablesByModel[code] ?? baseFallback;
    const baseMainBins =
      baseFallback.rpmBins.length > 0 ? baseFallback.rpmBins : curMap.rpmBins;
    const baseShiftBins =
      baseFallback.shiftRpmBins && baseFallback.shiftRpmBins.length > 0
        ? baseFallback.shiftRpmBins
        : curMap.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600];

    const nextRpmBins = autoScale
      ? scaleRpmBinsForRevLimit(baseMainBins, clampedRpm, false)
      : curMap.rpmBins;
    const nextShiftRpmBins = autoScale
      ? scaleRpmBinsForRevLimit(baseShiftBins, clampedRpm, true)
      : curMap.shiftRpmBins ?? baseShiftBins;

    setEcuProfiles((prev) =>
      prev.map((ecu) => (ecu.code === code ? { ...ecu, revLimitRpm: clampedRpm } : ecu))
    );
    if (autoScale) {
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
    }
    setBinWorkspaces((prev) => {
      const curWs = prev[code];
      if (!curWs?.binBytes) return prev;
      return {
        ...prev,
        [code]: patchWorkspaceForRevAndAxes(
          curWs,
          clampedRpm,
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
      if (!ws.binBytes) return ws;
      const effectiveXdf =
        ws.xdfDoc ?? resolveXdfForWorkspace(ws, activeEcuProfile).xdfDoc;
      const nextBytes = new Uint8Array(ws.binBytes);

      const fuelTbl = findXdfTableForLayer(effectiveXdf, 'FUEL');
      if (fuelTbl) {
        nextMap.fuelTrimPct.forEach((row, r) => {
          row.forEach((val, c) => {
            writeXdfTableCell(nextBytes, fuelTbl, r, c, val);
          });
        });
      }

      const ignTbl = findXdfTableForLayer(effectiveXdf, 'IGNITION');
      if (ignTbl) {
        const isTotalBtdc =
          ignTbl.zAxis.equation.replace(/\s+/g, '').toUpperCase() === 'X*0.5' ||
          ignTbl.title.includes('Advance');
        nextMap.ignOffsetDeg.forEach((row, r) => {
          row.forEach((offsetVal, c) => {
            const valToWrite = isTotalBtdc
              ? Math.max(0, Math.min(60, 12 + c * 2.5 + offsetVal))
              : offsetVal;
            writeXdfTableCell(nextBytes, ignTbl, r, c, valToWrite);
          });
        });
      }

      const shiftIgnTbl = findXdfTableForLayer(effectiveXdf, 'SHIFT_IGN');
      if (shiftIgnTbl && nextMap.shiftIgnDeg) {
        nextMap.shiftIgnDeg.forEach((row, r) => {
          row.forEach((val, c) => {
            writeXdfTableCell(nextBytes, shiftIgnTbl, r, c, val);
          });
        });
      }

      const shiftFuelTbl = findXdfTableForLayer(effectiveXdf, 'SHIFT_FUEL');
      if (shiftFuelTbl && nextMap.shiftFuelPct) {
        nextMap.shiftFuelPct.forEach((row, r) => {
          row.forEach((val, c) => {
            writeXdfTableCell(nextBytes, shiftFuelTbl, r, c, val);
          });
        });
      }

      return { ...ws, xdfDoc: ws.xdfDoc ?? effectiveXdf, binBytes: nextBytes };
    },
    [activeEcuProfile]
  );

  const handleUpdateMapData = useCallback(
    (nextMap: MapTableData) => {
      const code = activeEcuProfile.code;
      const cleanMap = sanitizeMapTable(nextMap, code);
      setMapTablesByModel((prev) => ({
        ...prev,
        [code]: cleanMap,
      }));
      setBinWorkspaces((prev) => {
        const curWs = prev[code];
        if (!curWs?.binBytes) return prev;
        return {
          ...prev,
          [code]: patchWorkspaceWithMapData(curWs, cleanMap),
        };
      });
    },
    [activeEcuProfile.code, patchWorkspaceWithMapData]
  );

  const handleUpdateSensorFlags = useCallback(
    (nextFlags: SensorDisableFlags) => {
      const code = activeEcuProfile.code;
      const cleanFlags = sanitizeSensorFlags(nextFlags, code);
      setSensorFlagsByModel((prev) => ({
        ...prev,
        [code]: cleanFlags,
      }));
      setBinWorkspaces((prev) => {
        const curWs = prev[code];
        if (!curWs?.binBytes) return prev;
        return {
          ...prev,
          [code]: patchWorkspaceWithSensorFlags(curWs, cleanFlags),
        };
      });
    },
    [activeEcuProfile.code, patchWorkspaceWithSensorFlags]
  );

  const handleApplyIdleLope = useCallback(
    (enabled: boolean, level: number, recommendedIdleRpm?: number) => {
      const code = activeEcuProfile.code;
      const preset = getIdleLopePreset(level);
      const currentMap = mapTablesByModel[code] ?? getModelMapFallback(code);
      const nextMap = sanitizeMapTable(
        applyIdleLopeToMapData(currentMap, enabled, preset.level),
        code
      );
      const curFlags = sensorFlagsByModel[code] ?? getModelFlagsFallback(code);
      const nextFlags = sanitizeSensorFlags(
        {
          ...curFlags,
          lopeIdleEnabled: enabled,
          lopeIdleLevel: enabled ? preset.level : curFlags.lopeIdleLevel,
          idleTargetRpm:
            enabled && recommendedIdleRpm
              ? recommendedIdleRpm
              : enabled
              ? preset.recommendedIdleRpm
              : curFlags.idleTargetRpm,
        },
        code
      );

      setMapTablesByModel((prev) => ({
        ...prev,
        [code]: nextMap,
      }));
      setSensorFlagsByModel((prev) => ({
        ...prev,
        [code]: nextFlags,
      }));
      setBinWorkspaces((prev) => {
        const curWs = prev[code];
        if (!curWs?.binBytes) return prev;
        const mapPatched = patchWorkspaceWithMapData(curWs, nextMap);
        return {
          ...prev,
          [code]: patchWorkspaceWithSensorFlags(mapPatched, nextFlags),
        };
      });
    },
    [
      activeEcuProfile.code,
      mapTablesByModel,
      patchWorkspaceWithMapData,
      patchWorkspaceWithSensorFlags,
      sensorFlagsByModel,
    ]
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

  const handleSaveTunedFile = useCallback(
    async ({
      fileName,
      stageLabel,
      notes,
    }: {
      fileName: string;
      stageLabel: string;
      notes: string;
    }): Promise<TuneFileItem | null> => {
      const code = activeEcuProfile.code;
      const revLimit = activeEcuProfile.revLimitRpm;
      const cleanName =
        fileName.toLowerCase().endsWith('.bin') || fileName.toLowerCase().endsWith('.rom')
          ? fileName
          : `${fileName}.bin`;

      const flasher = new HondaEcuFlasher({
        isOpen: false,
        rx: new Uint8Array(0),
        write: async () => {},
        purge: async () => {},
        setBreak: async () => {},
        clearRx: () => {},
      });

      let workingWs: ModelBinXdfWorkspace = { ...activeBinWorkspace };
      const customSlot = customBinsByModel[code]?.binBytes;
      let binBytesToSave: Uint8Array | null = workingWs.binBytes
        ? new Uint8Array(workingWs.binBytes)
        : customSlot && customSlot.length > 0
        ? new Uint8Array(customSlot)
        : null;
      let checksumHex = '0xAUTO';

      if (!binBytesToSave || binBytesToSave.length === 0) {
        const spec = resolveHondaSpecForProfile(activeEcuProfile);
        const pkg = generateTunableHondaRom(spec);
        workingWs = {
          ...workingWs,
          binBytes: pkg.binBytes,
          binFileName: cleanName,
          binEcuType: pkg.ecuType,
          binModelLabel: workingWs.binModelLabel || spec.modelHeader,
          startOffsetHex: pkg.startOffsetHex,
          checksumOffsetHex: pkg.checksumOffsetHex,
          revHexAddress: workingWs.revHexAddress || pkg.revHexAddress,
          revEndian: 'BE',
          xdfDoc: workingWs.xdfDoc ?? pkg.xdfDoc,
          xdfFileName: workingWs.xdfFileName || spec.fileName.replace(/\.bin$/i, '.xdf'),
        };
        binBytesToSave = new Uint8Array(pkg.binBytes);
        checksumHex = pkg.checksumHex;
      }

      const mapSnapshot = sanitizeMapTable(
        mapTablesByModel[code] ?? activeMapTable ?? getModelMapFallback(code),
        code
      );
      const flagsSnapshot = sanitizeSensorFlags(
        sensorFlagsByModel[code] ?? activeSensorFlags ?? getModelFlagsFallback(code),
        code
      );

      if (binBytesToSave && binBytesToSave.length > 0) {
        const patchedMapWs = patchWorkspaceWithMapData(
          { ...workingWs, binBytes: binBytesToSave },
          mapSnapshot
        );
        const patchedRevWs = patchWorkspaceForRevAndAxes(
          patchedMapWs,
          revLimit,
          mapSnapshot.rpmBins,
          mapSnapshot.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600],
          mapSnapshot.tpsBins
        );
        const patchedSensorWs = patchWorkspaceWithSensorFlags(patchedRevWs, flagsSnapshot);
        const rawPatched = patchedSensorWs.binBytes ?? binBytesToSave;

        const preferredCs =
          patchedSensorWs.checksumOffsetHex && !/^auto$/i.test(patchedSensorWs.checksumOffsetHex)
            ? patchedSensorWs.checksumOffsetHex
            : undefined;
        const resolvedFlash = resolveAutoFlashParams(rawPatched, preferredCs, code);
        const effectiveCsHex = resolvedFlash.checksumOffsetHex || patchedSensorWs.checksumOffsetHex;
        const effectiveStartHex =
          patchedSensorWs.startOffsetHex && !/^auto$/i.test(patchedSensorWs.startOffsetHex)
            ? patchedSensorWs.startOffsetHex
            : resolvedFlash.startOffsetHex;

        const csRes = flasher.applyAutoChecksum(rawPatched, effectiveCsHex);
        binBytesToSave = csRes.data;

        let sum32 = 0;
        for (let i = 0; i < binBytesToSave.length; i++) {
          sum32 = (sum32 + binBytesToSave[i]) >>> 0;
        }
        checksumHex = `0x${sum32.toString(16).toUpperCase().padStart(8, '0')}`;

        workingWs = {
          ...patchedSensorWs,
          binBytes: binBytesToSave,
          binFileName: cleanName,
          binEcuType: resolvedFlash.ecuType,
          binModelLabel:
            patchedSensorWs.binModelLabel ||
            resolvedFlash.modelLabel ||
            activeEcuProfile.modelName,
          startOffsetHex: effectiveStartHex,
          checksumOffsetHex:
            csRes.checksumOffset && !/^auto$/i.test(csRes.checksumOffset)
              ? csRes.checksumOffset
              : effectiveCsHex,
        };
      }

      const fileId = `tune-saved-${Date.now()}`;
      const sizeKb = binBytesToSave ? Math.max(1, Math.round(binBytesToSave.length / 1024)) : 256;

      const savedItem: TuneFileItem = {
        id: fileId,
        fileName: cleanName,
        ecuCode: code,
        stageLabel: stageLabel || `Tuned · ${revLimit.toLocaleString()} RPM`,
        fuelSpec: fuelUnit === 'LAMBDA' ? 'Lambda Tuned' : 'AFR Tuned',
        checksumHex,
        sizeKb,
        updatedAt: new Date().toLocaleString('sv-SE').slice(0, 16),
        notes:
          notes ||
          `บันทึกจากหน้าปรับจูน (${code} · ${binBytesToSave ? binBytesToSave.length.toLocaleString() : '0'} bytes)`,
        isUserSaved: true,
        revLimitRpm: revLimit,
        savedMap: JSON.parse(JSON.stringify(mapSnapshot)) as MapTableData,
        savedSensorFlags: { ...flagsSnapshot },
        startOffsetHex: workingWs.startOffsetHex,
        checksumOffsetHex: workingWs.checksumOffsetHex,
        binEcuType: workingWs.binEcuType,
        binModelLabel: workingWs.binModelLabel || activeEcuProfile.modelName,
      };

      if (binBytesToSave && binBytesToSave.length > 0) {
        const finalBytes = new Uint8Array(binBytesToSave);

        await saveBinBlob(fileId, finalBytes);
        setSavedBinBlobs((prev) => ({ ...prev, [fileId]: finalBytes }));
        setCustomBinsByModel((prev) => ({
          ...prev,
          [code]: { binBytes: finalBytes, fileName: cleanName },
        }));
        setFlasherBinsByModel((prev) => ({
          ...prev,
          [code]: { fileName: cleanName, sizeBytes: finalBytes.length },
        }));
        setBinWorkspaces((prev) => ({
          ...prev,
          [code]: {
            ...workingWs,
            binBytes: finalBytes,
            binFileName: cleanName,
            binNotice: `บันทึกเข้าคลังบันทึกไฟล์ ${cleanName} (${sizeKb} KB · ${finalBytes.length.toLocaleString()} bytes · แก้ Checksum แล้ว) พร้อมอัดลงกล่อง`,
          },
        }));
      }

      setTuneFiles((prev) => [savedItem, ...prev]);
      return savedItem;
    },
    [
      activeBinWorkspace,
      activeEcuProfile,
      activeMapTable,
      activeSensorFlags,
      customBinsByModel,
      fuelUnit,
      mapTablesByModel,
      patchWorkspaceForRevAndAxes,
      patchWorkspaceWithMapData,
      patchWorkspaceWithSensorFlags,
      sensorFlagsByModel,
    ]
  );

  const rebuildMissingBinFromTuneItem = useCallback(
    (file: TuneFileItem): Uint8Array | null => {
      const matchedProfile =
        ecuProfiles.find((e) => e.code === file.ecuCode) ?? activeEcuProfile;
      const spec =
        findHondaTuneSpec(file.id, file.ecuCode) ?? resolveHondaSpecForProfile(matchedProfile);
      const pkg = generateTunableHondaRom(spec);
      let ws: ModelBinXdfWorkspace = {
        ...createEmptyBinWorkspace(),
        binBytes: new Uint8Array(pkg.binBytes),
        binFileName: file.fileName,
        binEcuType: file.binEcuType ?? pkg.ecuType,
        binModelLabel: file.binModelLabel || spec.modelHeader,
        startOffsetHex: file.startOffsetHex || pkg.startOffsetHex,
        checksumOffsetHex: file.checksumOffsetHex || pkg.checksumOffsetHex,
        revHexAddress: pkg.revHexAddress,
        revEndian: 'BE',
        xdfDoc: pkg.xdfDoc,
        xdfFileName: spec.fileName.replace(/\.bin$/i, '.xdf'),
      };
      if (file.savedMap) {
        ws = patchWorkspaceWithMapData(ws, file.savedMap);
      }
      const targetRev = file.revLimitRpm ?? matchedProfile.revLimitRpm;
      const mapForAxes = file.savedMap ?? getModelMapFallback(file.ecuCode);
      ws = patchWorkspaceForRevAndAxes(
        ws,
        targetRev,
        mapForAxes.rpmBins,
        mapForAxes.shiftRpmBins ?? [5500, 7000, 8500, 9600, 10600],
        mapForAxes.tpsBins
      );
      if (file.savedSensorFlags) {
        ws = patchWorkspaceWithSensorFlags(ws, file.savedSensorFlags);
      }
      if (!ws.binBytes) return null;
      const flasher = new HondaEcuFlasher({
        isOpen: false,
        rx: new Uint8Array(0),
        write: async () => {},
        purge: async () => {},
        setBreak: async () => {},
        clearRx: () => {},
      });
      return flasher.applyAutoChecksum(ws.binBytes, ws.checksumOffsetHex).data;
    },
    [
      activeEcuProfile,
      ecuProfiles,
      patchWorkspaceForRevAndAxes,
      patchWorkspaceWithMapData,
      patchWorkspaceWithSensorFlags,
    ]
  );

  const handleSelectSavedBinForFlash = useCallback(
    async (file: TuneFileItem) => {
      const code = file.ecuCode;
      setActiveEcuCode(code);

      let bytes: Uint8Array | null = savedBinBlobs[file.id] ?? null;
      if (!bytes || bytes.length === 0) {
        bytes = await loadBinBlob(file.id);
        if (bytes && bytes.length > 0) {
          setSavedBinBlobs((prev) => ({ ...prev, [file.id]: bytes! }));
        }
      }
      if ((!bytes || bytes.length === 0) && file.id.startsWith('vf_')) {
        bytes = await ensureSharedBinBytes(file.id);
      }
      if (!bytes || bytes.length === 0) {
        bytes = rebuildMissingBinFromTuneItem(file);
      }

      if (bytes && bytes.length > 0) {
        const resolvedBytes = bytes;
        const resolved = resolveAutoFlashParams(resolvedBytes, file.checksumOffsetHex, code);

        setCustomBinsByModel((prev) => ({
          ...prev,
          [code]: { binBytes: resolvedBytes, fileName: file.fileName },
        }));
        setFlasherBinsByModel((prev) => ({
          ...prev,
          [code]: { fileName: file.fileName, sizeBytes: resolvedBytes.length },
        }));
        setBinWorkspaces((prev) => ({
          ...prev,
          [code]: {
            ...(prev[code] ?? createEmptyBinWorkspace()),
            binBytes: resolvedBytes,
            binFileName: file.fileName,
            binEcuType: file.binEcuType ?? resolved.ecuType,
            binModelLabel: file.binModelLabel || resolved.modelLabel || file.stageLabel,
            startOffsetHex:
              file.startOffsetHex && !/^auto$/i.test(file.startOffsetHex)
                ? file.startOffsetHex
                : resolved.startOffsetHex,
            checksumOffsetHex:
              file.checksumOffsetHex && !/^auto$/i.test(file.checksumOffsetHex)
                ? file.checksumOffsetHex
                : resolved.checksumOffsetHex,
            binNotice: `โหลดไฟล์ ${file.fileName} (${Math.round(resolvedBytes.length / 1024)} KB · ${resolvedBytes.length.toLocaleString()} bytes) เข้าสู่ตัวอัดไฟล์พร้อมเขียนลงกล่องแล้ว`,
          },
        }));
      }
    },
    [ensureSharedBinBytes, rebuildMissingBinFromTuneItem, savedBinBlobs]
  );

  const handleClearBinFile = useCallback(
    (ecuCode?: string) => {
      const code = ecuCode || activeEcuProfile.code;
      setFlasherBinsByModel((prev) => {
        if (!(code in prev)) return prev;
        const next = { ...prev };
        delete next[code];
        return next;
      });
      setCustomBinsByModel((prev) => {
        if (!(code in prev)) return prev;
        const next = { ...prev };
        delete next[code];
        return next;
      });
      setBinWorkspaces((prev) => {
        const cur = prev[code];
        if (!cur) return prev;
        return {
          ...prev,
          [code]: {
            ...cur,
            binBytes: null,
            binFileName: '',
            binEcuType: 0,
            binModelLabel: '',
            startOffsetHex: 'auto',
            checksumOffsetHex: 'auto',
            binNotice: null,
          },
        };
      });
    },
    [activeEcuProfile.code]
  );

  const handleApplyXdfItem = useCallback(
    async (xdfItem: XdfLibraryItem, openTuningAfter = false) => {
      const hasActiveBin = Boolean(
        binWorkspaces[activeEcuProfile.code]?.binBytes ||
          customBinsByModel[activeEcuProfile.code]?.binBytes
      );
      const targetCode =
        !hasActiveBin && ecuProfiles.some((e) => e.code === xdfItem.ecuCode)
          ? xdfItem.ecuCode
          : activeEcuProfile.code;

      if (targetCode !== activeEcuProfile.code) {
        setActiveEcuCode(targetCode);
      }

      let hydratedItem = xdfItem;
      if (!hydratedItem.xmlContent && hydratedItem.id.startsWith('vf_')) {
        const xml = await ensureSharedXdfXml(hydratedItem);
        if (xml) {
          hydratedItem = { ...hydratedItem, xmlContent: xml };
        }
      }

      const doc = parseXdfItemDocument(hydratedItem);
      setBinWorkspaces((prev) => ({
        ...prev,
        [targetCode]: {
          ...(prev[targetCode] ?? createEmptyBinWorkspace()),
          xdfDoc: doc,
          xdfFileName: hydratedItem.fileName,
          xdfError: null,
          activeXdfTableId: doc.tables[0]?.id ?? '',
          xdfSelectedCell: { r: 0, c: 0 },
          binNotice: `จับคู่ไฟล์ XDF ${hydratedItem.fileName} (${doc.tables.length} ตาราง) พร้อมใช้งานแล้ว`,
        },
      }));
      if (openTuningAfter) {
        setActiveMenu('menu4_tuning');
        setMobileNavOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeEcuProfile.code, binWorkspaces, customBinsByModel, ecuProfiles, ensureSharedXdfXml]
  );

  const handleOpenTuneFileInEditor = useCallback(
    async (file: TuneFileItem) => {
      const code = file.ecuCode;
      let savedBytes: Uint8Array | null = savedBinBlobs[file.id] ?? null;
      if (!savedBytes || savedBytes.length === 0) {
        savedBytes = await loadBinBlob(file.id);
        if (savedBytes && savedBytes.length > 0) {
          setSavedBinBlobs((prev) => ({ ...prev, [file.id]: savedBytes! }));
        }
      }
      if ((!savedBytes || savedBytes.length === 0) && file.id.startsWith('vf_')) {
        savedBytes = await ensureSharedBinBytes(file.id);
      }
      if ((!savedBytes || savedBytes.length === 0) && file.isUserSaved) {
        savedBytes = rebuildMissingBinFromTuneItem(file);
      }
      if (file.isUserSaved || savedBytes || file.savedMap) {
        setActiveEcuCode(code);

        if (file.revLimitRpm) {
          setEcuProfiles((prev) =>
            prev.map((ecu) =>
              ecu.code === code ? { ...ecu, revLimitRpm: file.revLimitRpm! } : ecu
            )
          );
        }
        if (file.savedMap) {
          setMapTablesByModel((prev) => ({
            ...prev,
            [code]: file.savedMap!,
          }));
        }
        if (file.savedSensorFlags) {
          setSensorFlagsByModel((prev) => ({
            ...prev,
            [code]: file.savedSensorFlags!,
          }));
        }
        if (savedBytes) {
          const resolvedSavedBytes = savedBytes;
          const flasher = new HondaEcuFlasher({
            isOpen: false,
            rx: new Uint8Array(0),
            write: async () => {},
            purge: async () => {},
            setBreak: async () => {},
            clearRx: () => {},
          });
          const det = flasher.detectEcuType(resolvedSavedBytes);
          const offsets = flasher.getAutoOffsets(resolvedSavedBytes);
          const modelStr = flasher.readBinModelLabel(resolvedSavedBytes);

          setBinWorkspaces((prev) => ({
            ...prev,
            [code]: {
              ...(prev[code] ?? createEmptyBinWorkspace()),
              binBytes: resolvedSavedBytes,
              binFileName: file.fileName,
              binEcuType: file.binEcuType ?? det.ecuType,
              binModelLabel: file.binModelLabel || modelStr || file.stageLabel,
              startOffsetHex: file.startOffsetHex || offsets.startOffset,
              checksumOffsetHex: file.checksumOffsetHex || offsets.checksumOffset,
              binNotice: `เปิดไฟล์ที่บันทึกไว้ ${file.fileName} (${Math.round(savedBytes.length / 1024)} KB) พร้อมแก้ไขและอัดลงกล่อง`,
            },
          }));
        }

        setActiveMenu('menu4_tuning');
        setMobileNavOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const spec = findHondaTuneSpec(file.id, file.ecuCode);
      if (!spec) return;
      handleLoadHondaSpecIntoWorkspace(spec, file.ecuCode, true);
    },
    [
      ensureSharedBinBytes,
      handleLoadHondaSpecIntoWorkspace,
      rebuildMissingBinFromTuneItem,
      savedBinBlobs,
    ]
  );

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-[#071911]/94 via-[#040b08]/96 to-[#020303]/98 backdrop-blur-xl border-r border-emerald-500/20">
      <div className="p-4 space-y-5 overflow-y-auto">
        <div className="flex items-center justify-between px-2 pt-1">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="text-left focus:outline-none flex items-center gap-3 min-w-0"
          >
            {!hideSignature && <BwjAnimatedLogo size="sm" />}
            <div className="min-w-0">
              <span className="font-display text-base font-bold tracking-tight text-white block leading-tight truncate">
                {hideSignature ? 'ECU REMAP' : 'BWJ REMAP'}
              </span>
              <span className="block text-[11px] font-mono-num text-emerald-300/80 truncate">
                {hideSignature
                  ? kline.isConnected && kline.ecmInfo
                    ? detectedEcuDisplayLabel
                    : 'Honda PGM-FI Studio'
                  : 'Performance Tuning'}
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

        {/* Brand Emblem & Fuel Unit Selector */}
        <div className="carbon-card rounded-xl border border-emerald-500/20 p-3 space-y-3">
          {!hideSignature && (
            <div className="flex items-center gap-2.5">
              <BwjAnimatedLogo size="sm" />
              <div className="min-w-0">
                <span className="block font-display text-xs font-bold text-white truncate">
                  BWJ REMAP
                </span>
                <span className="block text-[11px] font-mono-num text-emerald-300/85 truncate">
                  {kline.isConnected && kline.ecmInfo
                    ? detectedEcuDisplayLabel
                    : 'Honda PGM-FI Tuning'}
                </span>
              </div>
            </div>
          )}

          <div className={`flex items-center justify-between ${hideSignature ? '' : 'pt-2 border-t border-emerald-500/15'}`}>
            <span className="text-xs text-neutral-400">หน่วยน้ำมัน</span>
            <div className="flex rounded-md border border-emerald-500/25 bg-[#040906]/90 p-0.5">
              <button
                type="button"
                onClick={() => setFuelUnit('AFR')}
                className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded transition-colors ${
                  fuelUnit === 'AFR'
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/35'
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
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/35'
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
          {visibleMenuDefinitions.map((item) => {
            const isActive = activeMenu === item.id;
            const isSubItem = item.id === 'menu1_vault';
            const itemColorHex =
              menuColors[resolveCustomizableMenuId(item.id)] ?? activeMenuAccentHex;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg text-left transition-all duration-150 ${
                  isSubItem
                    ? 'pl-7 pr-3 py-2 min-h-[38px] ml-2 w-[calc(100%-0.5rem)] border-l-2'
                    : 'px-3 py-2.5 min-h-[44px]'
                } ${
                  isActive
                    ? isSubItem
                      ? 'bg-gradient-to-r from-emerald-500/20 to-emerald-500/5 border-emerald-400 text-emerald-200 shadow-[0_0_16px_-6px_rgba(16,185,129,0.45)]'
                      : 'bg-gradient-to-r from-emerald-500/22 to-emerald-500/5 border border-emerald-400/45 text-emerald-200 shadow-[0_0_18px_-6px_rgba(16,185,129,0.45)]'
                    : isSubItem
                    ? 'border-emerald-500/25 text-neutral-400 hover:bg-emerald-950/30 hover:text-emerald-200 hover:border-emerald-400/60'
                    : 'border border-transparent text-neutral-300 hover:bg-emerald-950/35 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`shrink-0 ${isActive ? 'text-emerald-300' : 'text-emerald-400/80'}`}>
                    {menuIcons[item.id]}
                  </span>
                  <span
                    className={`block truncate ${
                      isSubItem ? 'text-[11px] font-medium' : 'text-xs font-semibold'
                    }`}
                  >
                    {item.id === 'home'
                      ? 'หน้าหลัก'
                      : `${item.numberLabel}. ${item.title}`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.id === 'menu1_vault' &&
                    tuneFiles.filter((f) => f.isUserSaved && !f.id.startsWith('vf_')).length > 0 && (
                      <span className="font-mono-num text-[11px] text-emerald-400 shrink-0">
                        {tuneFiles.filter((f) => f.isUserSaved && !f.id.startsWith('vf_')).length}
                      </span>
                    )}
                  {item.id === 'menu2_dtc' && activeDtcCodes.length > 0 && (
                    <span className="font-mono-num text-[11px] text-red-400 shrink-0">
                      {activeDtcCodes.length}
                    </span>
                  )}
                  {item.id === 'menu5_graph' && bwjRuns.length > 0 && (
                    <span className="font-mono-num text-[11px] text-emerald-400 shrink-0">
                      {bwjRuns.length}
                    </span>
                  )}
                  <span
                    className="h-2.5 w-2.5 rounded-sm border border-white/25 shrink-0"
                    style={{ backgroundColor: itemColorHex }}
                    aria-hidden="true"
                  />
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => navigateTo('notifications')}
            className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-all duration-150 min-h-[44px] mt-1 ${
              activeMenu === 'notifications'
                ? 'bg-gradient-to-r from-emerald-500/22 to-emerald-500/5 border border-emerald-400/45 text-emerald-200'
                : 'border border-transparent text-neutral-300 hover:bg-emerald-950/35 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="h-4 w-4 shrink-0 text-emerald-400" />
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
                  ระบบ Admin · ออกรหัสเข้าใช้งาน
                </span>
              </div>
              <span className="text-[10px] font-mono-num uppercase text-amber-300 shrink-0">
                ADMIN
              </span>
            </button>
          )}
          {!accessState.isAdmin && (
            <button
              type="button"
              onClick={toggleAppUiMode}
              className="w-full flex items-center justify-between gap-2 rounded-lg border border-emerald-500/20 bg-[#040906]/80 hover:border-emerald-400/45 px-3 py-2 text-left text-[11px] font-medium text-neutral-300 hover:text-emerald-200 transition-colors min-h-[40px] mt-1.5"
            >
              <span>
                {appUiMode === 'EASY'
                  ? 'แสดงเมนูช่างขั้นสูง (กราฟ 3D)'
                  : 'สลับกลับโหมดลูกค้า (ซ่อนเมนูขั้นสูง)'}
              </span>
              <span className="text-[10px] font-mono-num font-bold text-emerald-400 shrink-0">
                {appUiMode === 'EASY' ? 'ง่าย' : 'ช่าง'}
              </span>
            </button>
          )}
        </nav>
      </div>

      {/* Passive OTG Cable & Wireless Bluetooth / Wi-Fi Connection Status */}
      <div className="border-t border-emerald-500/20 p-4 space-y-2">
        <div
          className={`w-full flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-xs font-semibold min-h-[44px] ${
            kline.isConnected
              ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300'
              : kline.isAutoScanning
              ? 'border-emerald-400/35 bg-emerald-950/25 text-emerald-200'
              : 'border-emerald-500/20 bg-[#050b08]/85 text-neutral-300'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap truncate">
            {kline.isAutoScanning ? (
              <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-emerald-400" />
            ) : kline.connectionType === 'BLUETOOTH' ? (
              <Bluetooth className="h-4 w-4 shrink-0 text-sky-400" />
            ) : kline.connectionType === 'WIFI' ? (
              <Wifi className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Cable className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span className="truncate">
              {kline.isConnected
                ? kline.connectionType === 'BLUETOOTH'
                  ? kline.deviceLabel || 'Bluetooth BLE เชื่อมต่อแล้ว'
                  : kline.connectionType === 'WIFI'
                  ? kline.deviceLabel || 'Wi-Fi เชื่อมต่อแล้ว'
                  : 'เชื่อมสายจริง 10400 bps'
                : kline.isAutoScanning
                ? 'กำลังเชื่อมอัตโนมัติ...'
                : 'รอเชื่อม OTG / ไร้สาย'}
            </span>
          </span>
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              kline.isConnected
                ? 'bg-emerald-400'
                : kline.isAutoScanning
                ? 'bg-emerald-300 animate-pulse'
                : 'bg-neutral-600'
            }`}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setWirelessModalState({ open: true, tab: 'BLUETOOTH' });
              setMobileNavOpen(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors min-h-[38px] ${
              kline.isConnected && kline.connectionType === 'BLUETOOTH'
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                : 'border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200'
            }`}
          >
            <Bluetooth className="h-3.5 w-3.5 shrink-0" />
            <span>Bluetooth</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setWirelessModalState({ open: true, tab: 'WIFI' });
              setMobileNavOpen(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors min-h-[38px] ${
              kline.isConnected && kline.connectionType === 'WIFI'
                ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-200'
                : 'border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200'
            }`}
          >
            <Wifi className="h-3.5 w-3.5 shrink-0" />
            <span>Wi-Fi</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowBgLogoPanel((v) => !v);
            setMobileNavOpen(false);
          }}
          className="w-full inline-flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[38px]"
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <ImagePlus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">โลโก้พื้นหลังตัวเอง</span>
          </span>
          {customBackground.imageDataUrl && (
            <img
              src={customBackground.imageDataUrl}
              alt=""
              className="h-4 w-5 rounded-sm object-contain border border-white/25 bg-black/50 shrink-0"
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setShowMenuColorPanel((v) => !v);
            setMobileNavOpen(false);
          }}
          className="w-full inline-flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[38px]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 shrink-0" />
            <span>กำหนดสีหัวข้อ 1–5</span>
          </span>
          <span
            className="h-3.5 w-3.5 rounded-sm border border-white/30 shrink-0"
            style={{ backgroundColor: activeMenuAccentHex }}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => {
            void kline.connectAuto();
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors min-h-[38px]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>รีเซ็ตการเชื่อมต่อ</span>
        </button>

        <PWAInstallButton variant="card" />

        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(shareUrl).catch(() => {});
            setCopiedShareLink(true);
            window.setTimeout(() => setCopiedShareLink(false), 2000);
          }}
          className="w-full rounded-lg border border-emerald-500/20 bg-[#050b08]/85 hover:border-emerald-400/50 px-3 py-2 text-xs font-semibold text-neutral-200 transition-colors flex items-center justify-center gap-1.5 min-h-[38px]"
        >
          {copiedShareLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-300">คัดลอกลิงก์ดาวน์โหลดแล้ว</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>คัดลอกลิงก์ส่งให้เพื่อน</span>
            </>
          )}
        </button>

        <a
          href={getSafeLineGroupUrl(systemConfig?.lineGroupUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full rounded-lg bg-[#06C755] hover:bg-[#05b34c] px-3 py-2 text-xs font-bold text-white transition-colors flex items-center justify-center gap-1.5 min-h-[38px]"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          <span>เข้าแชทกลุ่ม LINE</span>
        </a>

        <div className="pt-2 border-t border-emerald-500/20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-white truncate">
                {accessState.isAdmin
                  ? 'Admin (ผู้ออกรหัส & เบอร์ถาวร)'
                  : session?.customerName || session?.phone || session?.code}
              </p>
              <p className="text-[10px] text-neutral-400 truncate font-mono-num">
                {accessState.isAdmin
                  ? 'สิทธิ์แอดมิน · ไม่จำกัดวัน'
                  : accessState.isPermanent
                  ? `${session?.phone ?? session?.code ?? ''} · ถาวร (ไม่จำกัดวัน)`
                  : `${session?.code ?? ''} · เหลือ ${accessState.remainingDays} วัน ${accessState.remainingHours} ชม.`}
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              title="ออกจากบัญชีนี้"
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
              <span>ออกรหัส &amp; เบอร์ถาวร 10 เบอร์</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const adminWirelessSimActive =
    accessState.isAdmin && !kline.isConnected && wirelessSimEnabled;

  // Explicit admin-only wireless simulation stream (disabled automatically when real hardware connects or non-admin)
  useEffect(() => {
    if (!adminWirelessSimActive) return;
    const startMs = Date.now();
    const timer = window.setInterval(() => {
      const sample = generateSimulatedWirelessSample(
        Date.now() - startMs,
        activeEcuProfile.revLimitRpm
      );
      setSimLiveSample(sample);
      setSimPacketCount((p) => p + 1);
      setSimHistory((prev) => {
        const next = [...prev, sample];
        return next.length > 600 ? next.slice(-600) : next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [adminWirelessSimActive, activeEcuProfile.revLimitRpm]);

  const effectiveLiveTelemetry = adminWirelessSimActive
    ? simLiveSample
    : telemetry.liveTelemetry;
  const effectiveSensorHistory = adminWirelessSimActive
    ? simHistory
    : telemetry.sensorHistory;

  // Broadcast live telemetry, tuning mapData & ECU identity to popped-out BWJ WIFI-BLE tabs via 'bwj_ecu_sync'
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const latestSyncSnapshotRef = useRef<{
    payload: GiornoBroadcastPayload;
    historySnapshot: typeof telemetry.sensorHistory;
  } | null>(null);
  const latestUpdateMapRef = useRef(handleUpdateMapData);
  latestUpdateMapRef.current = handleUpdateMapData;

  const currentSyncPayload: GiornoBroadcastPayload = useMemo(
    () => ({
      type: 'TELEMETRY_SYNC',
      sentAt: Date.now(),
      live: effectiveLiveTelemetry,
      mapData: activeMapTable,
      isConnected: kline.isConnected || adminWirelessSimActive,
      connectionType: kline.isConnected
        ? kline.connectionType
        : adminWirelessSimActive
        ? 'WIFI'
        : 'NONE',
      deviceLabel: kline.isConnected
        ? kline.deviceLabel
        : adminWirelessSimActive
        ? 'SIM BWJ WIFI-BLE (จำลอง)'
        : '',
      ecuCode: activeEcuProfile.code,
      ecuModelName: activeEcuProfile.modelName,
      revLimitRpm: activeEcuProfile.revLimitRpm,
      fuelUnit,
      afDelayMs: telemetry.afDelayMs,
      tableGradient,
      latencyMs: kline.isConnected
        ? kline.wirelessStats.latencyMs
        : adminWirelessSimActive
        ? 14
        : null,
      packetCount: kline.isConnected
        ? kline.wirelessStats.packetCount
        : adminWirelessSimActive
        ? simPacketCount
        : 0,
      isSimulating: adminWirelessSimActive,
    }),
    [
      effectiveLiveTelemetry,
      activeMapTable,
      kline.isConnected,
      kline.connectionType,
      kline.deviceLabel,
      adminWirelessSimActive,
      simPacketCount,
      activeEcuProfile.code,
      activeEcuProfile.modelName,
      activeEcuProfile.revLimitRpm,
      fuelUnit,
      telemetry.afDelayMs,
      tableGradient,
      kline.wirelessStats.latencyMs,
      kline.wirelessStats.packetCount,
    ]
  );

  latestSyncSnapshotRef.current = {
    payload: currentSyncPayload,
    historySnapshot: effectiveSensorHistory,
  };

  useEffect(() => {
    if (standaloneGiornoMode || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(GIORNO_LIVE_CHANNEL_NAME);
    broadcastChannelRef.current = ch;
    ch.onmessage = (ev: MessageEvent<BwjEcuSyncMessage>) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'REQUEST_LATEST' && latestSyncSnapshotRef.current) {
        const snap = latestSyncSnapshotRef.current;
        ch.postMessage({
          ...snap.payload,
          sentAt: Date.now(),
          historySnapshot: snap.historySnapshot.slice(-600),
        } satisfies GiornoBroadcastPayload);
      } else if (msg.type === 'APPLY_FUEL_TRIM' && Array.isArray(msg.nextFuelTrimPct)) {
        const latestMap = latestSyncSnapshotRef.current?.payload.mapData;
        if (latestMap) {
          latestUpdateMapRef.current({
            ...latestMap,
            fuelTrimPct: msg.nextFuelTrimPct,
          });
        }
      }
    };
    return () => {
      ch.close();
      broadcastChannelRef.current = null;
    };
  }, [standaloneGiornoMode]);

  useEffect(() => {
    if (standaloneGiornoMode || !broadcastChannelRef.current) return;
    broadcastChannelRef.current.postMessage(currentSyncPayload);
  }, [standaloneGiornoMode, currentSyncPayload]);

  const crossDeviceSync = useCrossDeviceSync({
    isAuthenticated: accessState.isAccessAllowed && accessState.isAdmin,
    isStandaloneView: standaloneGiornoMode,
    initialRoomCodeFromUrl,
    latestPayload: currentSyncPayload,
    latestHistory: effectiveSensorHistory,
    onApplyRemoteFuelTrim: (nextFuelTrimPct) => {
      const latestMap = latestSyncSnapshotRef.current?.payload.mapData;
      if (latestMap) {
        latestUpdateMapRef.current({
          ...latestMap,
          fuelTrimPct: nextFuelTrimPct,
        });
      }
    },
  });

  if (standaloneGiornoMode) {
    return (
      <>
        <GiornoLiveMonitorModal
          isOpen={true}
          standalonePage={true}
          onClose={() => {
            window.location.href = '/';
          }}
          kline={kline}
          live={effectiveLiveTelemetry}
          history={effectiveSensorHistory}
          mapData={activeMapTable}
          fuelUnit={fuelUnit}
          revLimitRpm={activeEcuProfile.revLimitRpm}
          ecuCode={activeEcuProfile.code}
          ecuModelName={activeEcuProfile.modelName}
          latestReadEcu={latestReadEcu}
          afDelayMs={telemetry.afDelayMs}
          onChangeAfDelayMs={telemetry.setAfDelayMs}
          tableGradient={tableGradient}
          onUpdateTableGradient={setTableGradient}
          onApplySuggestedFuelTrim={(nextFuelTrimPct) =>
            handleUpdateMapData({
              ...activeMapTable,
              fuelTrimPct: nextFuelTrimPct,
            })
          }
          onOpenWirelessConnect={(tab) => {
            setWirelessModalState({ open: true, tab });
          }}
          isSimulating={adminWirelessSimActive}
          onToggleSimulating={
            accessState.isAdmin
              ? () => setWirelessSimEnabled((v) => !v)
              : undefined
          }
          crossDeviceSync={accessState.isAdmin ? crossDeviceSync : undefined}
        />
        {wirelessModalState.open && (
          <WirelessConnectPanel
            kline={kline}
            defaultTab={wirelessModalState.tab}
            onOpenSyncQr={
              accessState.isAdmin
                ? () => {
                    setWirelessModalState((prev) => ({ ...prev, open: false }));
                    setAdminQrModalOpen(true);
                  }
                : undefined
            }
            onClose={() =>
              setWirelessModalState((prev) => ({ ...prev, open: false }))
            }
          />
        )}
        <AdminSyncQrModal
          isOpen={accessState.isAdmin && adminQrModalOpen}
          onClose={() => setAdminQrModalOpen(false)}
          crossDeviceSync={crossDeviceSync}
        />
      </>
    );
  }

  const isPurpleTuning = activeMenu === 'menu4_tuning';

  return (
    <div
      style={activeThemeCssVars as React.CSSProperties}
      className={`relative min-h-screen text-[#F3F4F6] flex ${
        isPurpleTuning ? 'carbon-purple-surface' : ''
      } ${customBackground.imageDataUrl ? 'has-custom-bg-logo' : ''} ${
        isHorizontalScreen ? 'pb-0' : 'pb-16 lg:pb-0'
      }`}
    >
      {/* Customer Custom Background Logo Layer */}
      {customBackground.imageDataUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden flex items-center justify-center"
        >
          {customBackground.mode === 'contain' ? (
            <img
              src={customBackground.imageDataUrl}
              alt=""
              style={{
                opacity: customBackground.opacityPct / 100,
                maxWidth: `${customBackground.scalePct}%`,
                maxHeight: `${customBackground.scalePct}%`,
              }}
              className="w-auto h-auto object-contain select-none"
            />
          ) : customBackground.mode === 'cover' ? (
            <img
              src={customBackground.imageDataUrl}
              alt=""
              style={{
                opacity: customBackground.opacityPct / 100,
                transform: `scale(${Math.max(1, customBackground.scalePct / 100)})`,
              }}
              className="w-full h-full object-cover object-center select-none"
            />
          ) : (
            <div
              className="w-full h-full select-none"
              style={{
                opacity: customBackground.opacityPct / 100,
                backgroundImage: `url(${customBackground.imageDataUrl})`,
                backgroundRepeat: 'repeat',
                backgroundPosition: 'center',
                backgroundSize: `${Math.round(120 + customBackground.scalePct * 1.4)}px`,
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/45" />
        </div>
      )}

      {/* Desktop Sidebar (auto-hidden in Tuning & AF screens so full horizontal width is available) */}
      <aside
        className={`relative z-10 w-[272px] shrink-0 sticky top-0 h-screen ${
          isHorizontalScreen ? 'hidden' : 'hidden lg:block'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-[285px] max-w-[85vw] h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 h-[100dvh] overflow-hidden">
        {/* Clean Header (hidden in Tuning & AF collection screens so full workspace is distraction-free) */}
        {!isHorizontalScreen && (
        <header
          className={`sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-4 border-b backdrop-blur-xl px-2.5 sm:px-6 overflow-x-clip ${
            isPurpleTuning
              ? 'border-purple-500/25 bg-gradient-to-r from-[#130924]/92 via-[#090512]/94 to-[#050309]/96'
              : 'border-emerald-500/20 bg-gradient-to-r from-[#071b11]/90 via-[#040a07]/92 to-[#020403]/94'
          } py-2.5 sm:py-3`}
        >
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="เปิดเมนูทั้งหมด"
              className={`${
                isHorizontalScreen ? 'inline-flex' : 'lg:hidden inline-flex'
              } items-center justify-center rounded-lg border p-1.5 sm:p-2 text-neutral-300 hover:text-white min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] shrink-0 ${
                isPurpleTuning
                  ? 'border-purple-500/30 bg-[#090512]/90 hover:border-purple-400/60'
                  : 'border-emerald-500/25 bg-[#050b08]/85 hover:border-emerald-400/60'
              }`}
            >
              <Menu className="h-5 w-5" />
            </button>

            {activeMenu !== 'home' ? (
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 sm:px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-[38px] ${
                  isPurpleTuning
                    ? 'border-purple-500/30 bg-[#090512]/90 hover:border-purple-400'
                    : 'border-emerald-500/25 bg-[#050b08]/85 hover:border-emerald-400'
                }`}
              >
                <ArrowLeft
                  className={`h-3.5 w-3.5 ${
                    isPurpleTuning ? 'text-purple-400' : 'text-emerald-400'
                  }`}
                />
                <span className="hidden sm:inline">กลับหน้าหลัก</span>
                <span className="sm:hidden text-xs">หน้าหลัก</span>
              </button>
            ) : (
              <span className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap shrink-0">
                {hideSignature ? 'ECU REMAP' : 'BWJ REMAP'}
              </span>
            )}

            <span className="hidden sm:inline text-emerald-500/40" aria-hidden="true">/</span>
            <span className="hidden sm:inline text-sm text-neutral-300 truncate">
              {activeMenu === 'admin_console'
                ? 'ระบบแอดมิน · ออกรหัสเข้าใช้งาน'
                : activeMenu === 'notifications'
                ? 'แจ้งเตือนระบบ & สถานะรหัส'
                : currentMenuMeta.id === 'home'
                ? 'หน้าหลัก'
                : `${currentMenuMeta.numberLabel}. ${currentMenuMeta.title}`}
            </span>
          </div>

          <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 overflow-x-auto">
            <button
              type="button"
              onClick={() =>
                setWirelessModalState({
                  open: true,
                  tab: kline.connectionType === 'WIFI' ? 'WIFI' : 'BLUETOOTH',
                })
              }
              aria-label="เชื่อมต่อ Bluetooth และ Wi-Fi"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0 ${
                kline.isConnected &&
                (kline.connectionType === 'BLUETOOTH' ||
                  kline.connectionType === 'WIFI')
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                  : 'border-emerald-500/25 bg-[#050b08]/85 text-neutral-300 hover:border-sky-400/50 hover:text-white'
              }`}
            >
              {kline.connectionType === 'WIFI' ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Bluetooth className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {kline.isConnected && kline.connectionType === 'BLUETOOTH'
                  ? 'BLE เชื่อมแล้ว'
                  : kline.isConnected && kline.connectionType === 'WIFI'
                  ? `Wi-Fi ${kline.wirelessStats.latencyMs ?? ''}ms`
                  : 'BT / Wi-Fi'}
              </span>
            </button>

            <span className="hidden sm:inline-flex">
              <PWAInstallButton variant="compact" />
            </span>

            <button
              type="button"
              onClick={() => setShowAnnouncementBanner((v) => !v)}
              aria-label={showAnnouncementBanner ? 'ปิดป้ายประกาศ' : 'เปิดป้ายประกาศ'}
              className={`relative inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0 ${
                !(hasUnreadAnnouncement || hasAppUpdate || showAnnouncementBanner) ? 'hidden sm:inline-flex' : ''
              } ${
                showAnnouncementBanner
                  ? 'border-amber-400 bg-amber-500 text-[#04110A]'
                  : hasUnreadAnnouncement || hasAppUpdate
                  ? 'border-amber-500/55 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'border-emerald-500/25 bg-[#050b08]/85 text-neutral-300 hover:border-emerald-400/50 hover:text-white'
              }`}
            >
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {showAnnouncementBanner ? 'ปิดประกาศ' : 'ป้ายประกาศ'}
              </span>
              {(hasUnreadAnnouncement || hasAppUpdate) && !showAnnouncementBanner && (
                <span className="rounded-full bg-amber-500 text-[#04110A] px-1.5 py-0.2 font-mono-num text-[10px] font-bold">
                  {(hasUnreadAnnouncement ? 1 : 0) + (hasAppUpdate ? 1 : 0)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('notifications')}
              aria-label="เปิดหน้าแจ้งเตือน"
              className={`relative inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0 ${
                unreadNotificationCount === 0 && activeDtcCodes.length === 0 && activeMenu !== 'notifications'
                  ? 'hidden sm:inline-flex'
                  : ''
              } ${
                activeMenu === 'notifications'
                  ? 'border-emerald-400 bg-emerald-500 text-[#030605]'
                  : unreadNotificationCount > 0 || activeDtcCodes.length > 0
                  ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-emerald-500/25 bg-[#050b08]/85 text-neutral-300 hover:border-emerald-400/50 hover:text-white'
              }`}
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">แจ้งเตือน</span>
              {(unreadNotificationCount > 0 || activeDtcCodes.length > 0) && (
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono-num text-[10px] font-bold ${
                    activeMenu === 'notifications'
                      ? 'bg-[#030605] text-emerald-300'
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
                className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs font-bold transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0 ${
                  activeMenu === 'admin_console'
                    ? 'border-amber-400 bg-amber-500 text-[#04110A]'
                    : 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">จัดการสิทธิ์ &amp; 10 เบอร์</span>
                <span className="sm:hidden text-[11px]">แอดมิน</span>
              </button>
            ) : hideSignature ? null : accessState.isPermanent ? (
              <button
                type="button"
                onClick={() => navigateTo('notifications')}
                className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="hidden lg:inline">ถาวร · ไม่จำกัดวัน</span>
                <span className="lg:hidden text-[11px] font-bold text-emerald-300">ถาวร</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('notifications')}
                className={`inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0 ${
                  accessState.remainingDays <= 2
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline font-mono-num">
                  เหลือ {accessState.remainingDays} วัน
                </span>
                <span className="sm:hidden text-[11px] font-mono-num font-bold">
                  {accessState.remainingDays} วัน
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={signOut}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-[#050b08]/85 hover:border-red-500/45 hover:text-red-300 px-2.5 py-1.5 text-xs font-semibold text-neutral-300 transition-colors min-h-[36px]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ออก</span>
            </button>
          </div>
        </header>
        )}

        {!isHorizontalScreen && systemConfig?.maintenanceClosed && (
          <div className="mx-4 sm:mx-8 mt-3 rounded-xl border border-amber-400/55 bg-gradient-to-r from-red-950/65 via-[#180d07]/90 to-amber-950/45 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="leading-snug">
                <strong className="text-amber-300">ปิดระบบชั่วคราว:</strong> เปิดใช้งานวันอาทิตย์ เวลา 21.00 น.{' '}
                <span className="text-emerald-300 font-semibold">
                  (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)
                </span>
              </span>
            </div>
            {accessState.isAdmin && (
              <button
                type="button"
                onClick={() => navigateTo('admin_console')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1.5 font-bold text-[#04110A] transition-colors shrink-0"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>จัดการเปิด/ปิดระบบ</span>
              </button>
            )}
          </div>
        )}

        {!isHorizontalScreen && hasAppUpdate && !showAnnouncementBanner && (
          <div className="mx-4 sm:mx-8 mt-3 rounded-xl border border-emerald-500/45 bg-emerald-950/45 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <RefreshCw className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>
                มีอัปเดตใหม่พร้อมติดตั้ง (<strong className="font-mono-num text-white">{latestAppVersion}</strong>)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {apkDownloadUrl && (
                <a
                  href={apkDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-[#04110A]/80 hover:bg-[#071e12] px-3 py-1.5 font-bold text-emerald-200 transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  <span>โหลด APK ทับตัวเก่า</span>
                </a>
              )}
              <button
                type="button"
                onClick={applyAppUpdate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-1.5 font-bold text-[#030605] transition-colors shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>อัปเดตทันที</span>
              </button>
            </div>
          </div>
        )}

        {!isHorizontalScreen && showAnnouncementBanner && (
          <div className="mx-4 sm:mx-8 mt-3 space-y-3">
          <NewYearAnnouncementBanner variant="full" forceOpen onDismiss={() => setShowAnnouncementBanner(false)} />
          <div className="rounded-2xl border border-amber-500/45 bg-[#0a0f0c]/95 px-4 py-3.5 space-y-3 text-xs shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <Megaphone className="h-4 w-4 shrink-0" />
                <span>ป้ายประกาศจากแอดมิน &amp; อัปเดตระบบ</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAnnouncementBanner(false);
                    navigateTo('notifications');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition-colors"
                >
                  <span>เปิดหน้าแจ้งเตือนทั้งหมด</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAnnouncementBanner(false)}
                  aria-label="ปิดป้ายประกาศ"
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-600/60 bg-black/50 hover:bg-neutral-800 px-2.5 py-1 text-[11px] text-neutral-300 hover:text-white transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>ปิด</span>
                </button>
              </div>
            </div>

            {systemConfig?.announcement?.trim() ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-emerald-50 whitespace-pre-line leading-relaxed">
                  {systemConfig.announcement.trim()}
                </p>
                {hasUnreadAnnouncement && (
                  <button
                    type="button"
                    onClick={markAnnouncementRead}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 font-bold text-[#030605] transition-colors shrink-0 self-start sm:self-center"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>รับทราบ</span>
                  </button>
                )}
              </div>
            ) : (
              <p className="text-neutral-400">ยังไม่มีข้อความประกาศใหม่จากแอดมินในขณะนี้</p>
            )}

            {hasAppUpdate && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-emerald-100">
                <div className="flex items-center gap-2 min-w-0">
                  <RefreshCw className="h-4 w-4 text-emerald-300 shrink-0" />
                  <span>
                    มีอัปเดตใหม่จากแอดมิน (<strong className="font-mono-num text-white">{latestAppVersion}</strong>)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {apkDownloadUrl && (
                    <a
                      href={apkDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-[#04110A]/80 hover:bg-[#071e12] px-3 py-1 font-bold text-emerald-200 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-400" />
                      <span>โหลด APK ทับตัวเก่า</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={applyAppUpdate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1 font-bold text-[#030605] transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>อัปเดตทันที</span>
                  </button>
                </div>
              </div>
            )}

            {!accessState.isPermanent && accessState.remainingDays <= 2 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-amber-200 flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0" />
                <span>สิทธิ์เข้าใช้งานเหลือ {accessState.remainingDays} วัน กรุณาติดต่อแอดมินเมื่อใกล้หมดอายุ</span>
              </div>
            )}
          </div>
          </div>
        )}

        {/* Run Summary Confirmation Banner */}
        {!isHorizontalScreen && telemetry.lastSavedNotice && (
          <div className="mx-4 sm:mx-8 mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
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

        {!isHorizontalScreen && skipNotice && (
          <div className="mx-4 sm:mx-8 mt-4 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-200">
            กดหยุดเร็วเกินไป (ยังไม่ทันออกตัว) ระบบจึงไม่ได้บันทึกรอบนี้
          </div>
        )}

        {/* Viewport Content */}
        <main
          className={`flex-1 min-h-0 w-full mx-auto overflow-y-auto overflow-x-hidden overscroll-contain ${
            isHorizontalScreen
              ? 'p-1.5 sm:p-2.5 max-w-none'
              : 'p-4 sm:p-6 xl:p-8 max-w-[1440px]'
          }`}
        >
          {showBgLogoPanel && (
            <div className="mb-4">
              <BackgroundLogoCustomizerPanel
                config={customBackground}
                onChange={setCustomBackground}
                onClose={() => setShowBgLogoPanel(false)}
              />
            </div>
          )}

          {showMenuColorPanel && (
            <div className="mb-4">
              <MenuThemeCustomizerPanel
                activeMenuId={activeCustomizableMenuId}
                menuColors={menuColors}
                onChangeMenuColor={handleChangeMenuColor}
                onApplyColorToAll={handleApplyColorToAllMenus}
                onResetAllColors={handleResetAllMenuColors}
                onClose={() => setShowMenuColorPanel(false)}
              />
            </div>
          )}

          {activeMenu === 'home' && (() => {
            const visibleWidgets = dashboardLayout.widgets.filter(
              (w) =>
                w.visible &&
                w.id !== 'sensor_charts' &&
                (w.id !== 'admin_banner' || accessState.isAdmin)
            );
            const isCompactMode = dashboardLayout.displayMode === 'compact';
            const isWideMode = dashboardLayout.displayMode === 'wide';
            const gridGapClass = isCompactMode ? 'gap-4' : 'gap-6';
            const gridColClass =
              dashboardLayout.gridColumns === 2 && !isWideMode
                ? 'grid-cols-1 lg:grid-cols-2'
                : 'grid-cols-1';

            const renderWidgetContent = (widgetId: DashboardWidgetId): React.ReactNode => {
              switch (widgetId) {
                case 'hero':
                  return (
                    <section
                      aria-label="ECU Remap Overview"
                      className="carbon-panel rounded-2xl border border-emerald-500/35 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] overflow-hidden"
                    >
                      {!hideSignature && !isCompactMode && (
                        <div className="relative bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.2),_#030605_75%)] border-b border-emerald-500/25 p-3 sm:p-5">
                          <BwjMenuBannerLogo
                            subtitle={
                              kline.isConnected && kline.ecmInfo
                                ? detectedEcuDisplayLabel
                                : 'BWJ REMAP · จูนกล่อง Honda & อัดไฟล์ .BIN ผ่านสาย OTG'
                            }
                          />
                        </div>
                      )}

                <div className="p-5 sm:p-7 bg-gradient-to-br from-[#061810]/82 via-[#050d09]/88 to-[#030605]/92 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h1 className="font-display text-lg sm:text-xl font-bold text-white">
                      เลือกหัวข้อปรับจูน &amp; เครื่องมือ
                    </h1>
                    <p className="text-xs text-neutral-300">
                      แตะปุ่มด้านข้างเพื่อเปิดหัวข้อสไลด์ลง หรือเข้าสู่เมนูหลักด้านล่างได้ทันที
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setWirelessModalState({
                          open: true,
                          tab:
                            kline.connectionType === 'WIFI' ? 'WIFI' : 'BLUETOOTH',
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[42px] ${
                        kline.isConnected &&
                        (kline.connectionType === 'BLUETOOTH' ||
                          kline.connectionType === 'WIFI')
                          ? 'border-sky-400/70 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                          : 'border-sky-500/35 bg-sky-500/12 hover:bg-sky-500/22 text-sky-200'
                      }`}
                    >
                      <Bluetooth className="h-4 w-4 shrink-0" />
                      <Wifi className="h-3.5 w-3.5 shrink-0 -ml-0.5" />
                      <span>Bluetooth / Wi-Fi</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGiornoMonitorOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-2.5 text-xs font-bold text-cyan-100 transition-colors whitespace-nowrap min-h-[42px]"
                    >
                      <Gauge className="h-4 w-4 shrink-0 text-cyan-300" />
                      <span>BWJ WIFI-BLE &amp; AFR สด</span>
                    </button>

                    {accessState.isAdmin && (
                      <button
                        type="button"
                        onClick={() => setAdminQrModalOpen(true)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-colors whitespace-nowrap min-h-[42px] ${
                          crossDeviceSync.mode === 'host' && crossDeviceSync.roomCode
                            ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 shadow-[0_0_20px_-6px_rgba(16,185,129,0.5)]'
                            : 'border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200'
                        }`}
                      >
                        <QrCode className="h-4 w-4 shrink-0 text-emerald-300" />
                        <span>
                          {crossDeviceSync.mode === 'host' && crossDeviceSync.roomCode
                            ? `QR ห้อง ${crossDeviceSync.roomCode} · ดู ${crossDeviceSync.viewerCount}`
                            : 'QR เชื่อมอีกจอ (แอดมิน)'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowBgLogoPanel((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 px-3.5 py-2.5 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap min-h-[42px]"
                    >
                      <ImagePlus className="h-4 w-4 shrink-0" />
                      <span>โลโก้พื้นหลังตัวเอง</span>
                    </button>

                    {session?.phone === '0614524781' && (
                      <button
                        type="button"
                        disabled={kline.isFlashing}
                        onClick={() => setDemoFlashActive(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/50 bg-violet-500/15 hover:bg-violet-500/25 disabled:opacity-45 px-3.5 py-2.5 text-xs font-bold text-violet-100 transition-colors whitespace-nowrap min-h-[42px]"
                      >
                        <Gauge className="h-4 w-4 shrink-0 text-violet-300" />
                        <span>ทดลองอัด (Defi)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => navigateTo('menu4_tuning')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#030605] transition-colors whitespace-nowrap min-h-[42px]"
                    >
                      <Sliders className="h-4 w-4 shrink-0" />
                      <span>เปิดหน้าจูนรถ</span>
                    </button>
                  </div>
                </div>
              </section>
                  );
                case 'ecu_status':
                  return (
                    <EcuStatusReadCard
                      kline={kline}
                      latestReadEcu={latestReadEcu}
                      onClearLatestReadEcu={handleClearLatestReadEcu}
                      onOpenWirelessModal={() =>
                        setWirelessModalState({
                          open: true,
                          tab: kline.connectionType === 'WIFI' ? 'WIFI' : 'BLUETOOTH',
                        })
                      }
                    />
                  );
                case 'sensor_charts':
                  return null;
                case 'quick_menus':
                  return (
                    <section aria-label="เมนูหลัก" className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                      เลือกเมนูที่ต้องการใช้งาน
                    </h2>
                    <span className="text-xs font-mono-num text-neutral-400">
                      {visibleMenuDefinitions.filter((m) => m.id !== 'home' && m.id !== 'menu1_vault').length} เมนูหลัก · แตะเพื่อเข้าใช้งานทันที
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBgLogoPanel((v) => !v)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                        showBgLogoPanel
                          ? 'border-emerald-400 bg-emerald-500 text-[#030605]'
                          : 'border-emerald-500/35 bg-[#050b08]/85 text-emerald-200 hover:border-emerald-400'
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                      <span>โลโก้พื้นหลังตัวเอง</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMenuColorPanel((v) => !v)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                        showMenuColorPanel
                          ? 'border-emerald-400 bg-emerald-500 text-[#030605]'
                          : 'border-emerald-500/35 bg-[#050b08]/85 text-emerald-200 hover:border-emerald-400'
                      }`}
                    >
                      <Palette className="h-3.5 w-3.5 shrink-0" />
                      <span>กำหนดสีหัวข้อ 1–5</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHideSignature(!hideSignature)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                        hideSignature
                          ? 'border-emerald-400 bg-emerald-500 text-[#030605]'
                          : 'border-emerald-500/35 bg-[#050b08]/85 text-emerald-200 hover:border-emerald-400'
                      }`}
                    >
                      {hideSignature ? (
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{hideSignature ? 'แสดงลายเซ็น' : 'ไม่โชว์ลายเซ็น'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {visibleMenuDefinitions.filter((m) => m.id !== 'home' && m.id !== 'menu1_vault').map((item) => {
                    const hasVehicleContext =
                      Boolean(kline.isConnected && kline.ecmInfo) ||
                      Boolean(autoMatchedEcuCode) ||
                      openedBinSummary.isOpen;
                    let badgeText = '';
                    if (item.id === 'menu2_dtc') {
                      badgeText =
                        activeDtcCodes.length > 0
                          ? `${activeDtcCodes.length} โค้ด`
                          : kline.isConnected
                          ? 'ปกติ'
                          : '';
                    } else if (item.id === 'menu4_tuning' && hasVehicleContext) {
                      badgeText = `${(
                        openedBinSummary.revLimitRpm ?? activeEcuProfile.revLimitRpm
                      ).toLocaleString()} RPM`;
                    } else if (item.id === 'menu5_graph' && bwjRuns.length > 0) {
                      badgeText = `${bwjRuns.length} รอบ`;
                    }

                    const cardColorHex =
                      menuColors[resolveCustomizableMenuId(item.id)] ??
                      DEFAULT_MENU_COLORS[resolveCustomizableMenuId(item.id)];
                    const cardThemeVars = buildAccentThemeCssVars(cardColorHex);
                    const vaultColorHex =
                      menuColors[resolveCustomizableMenuId('menu1_vault')] ??
                      DEFAULT_MENU_COLORS[resolveCustomizableMenuId('menu1_vault')];
                    const personalSavedCount = tuneFiles.filter(
                      (f) => f.isUserSaved && !f.id.startsWith('vf_')
                    ).length;

                    if (item.id === 'menu4_tuning') {
                      return (
                        <div
                          key={item.id}
                          style={cardThemeVars as React.CSSProperties}
                          className="carbon-card rounded-2xl border border-emerald-500/30 hover:border-emerald-400/70 p-4 transition-all duration-150 flex flex-col justify-between gap-3 min-h-[132px]"
                        >
                          <button
                            type="button"
                            onClick={() => navigateTo(item.id)}
                            className="group text-left flex flex-col gap-2.5 flex-1"
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="inline-flex items-center gap-2 font-mono-num text-xs font-bold text-emerald-400 whitespace-nowrap shrink-0">
                                {menuIcons[item.id]}
                                <span>เมนู {item.numberLabel}</span>
                              </span>
                              <div className="flex items-center gap-2 min-w-0">
                                {badgeText && (
                                  <span className="font-mono-num text-xs text-neutral-400 truncate">
                                    {badgeText}
                                  </span>
                                )}
                                <span
                                  className="h-3 w-3 rounded-sm border border-white/25 shrink-0"
                                  style={{ backgroundColor: cardColorHex }}
                                  aria-hidden="true"
                                />
                              </div>
                            </div>

                            <div>
                              <h3 className="font-display text-base font-bold text-white group-hover:text-emerald-200 transition-colors">
                                {item.title}
                              </h3>
                              <p className="mt-1 text-xs text-neutral-400 leading-relaxed">
                                {MENU_SIMPLE_HINTS[item.id]}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigateTo('menu1_vault')}
                            className="w-full flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-[#040c08]/90 hover:border-emerald-400/70 hover:bg-emerald-950/35 px-3 py-2 text-left transition-colors min-h-[40px]"
                          >
                            <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300 min-w-0">
                              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">1.1 คลังไฟล์จูน &amp; อัดไฟล์</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              {(personalSavedCount > 0 || (hasVehicleContext && activeModelFilesCount > 0)) && (
                                <span className="font-mono-num text-[11px] text-neutral-300">
                                  {personalSavedCount > 0
                                    ? `${personalSavedCount} บันทึก`
                                    : `${activeModelFilesCount} ไฟล์`}
                                </span>
                              )}
                              <span
                                className="h-2.5 w-2.5 rounded-sm border border-white/25 shrink-0"
                                style={{ backgroundColor: vaultColorHex }}
                                aria-hidden="true"
                              />
                              <ArrowRight className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            </span>
                          </button>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        style={cardThemeVars as React.CSSProperties}
                        className="group carbon-card rounded-2xl border border-emerald-500/30 hover:border-emerald-400/70 p-5 text-left transition-all duration-150 flex flex-col justify-between gap-3.5 min-h-[132px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-mono-num text-xs font-bold text-emerald-400 whitespace-nowrap shrink-0">
                            {menuIcons[item.id]}
                            <span>เมนู {item.numberLabel}</span>
                          </span>
                          <div className="flex items-center gap-2 min-w-0">
                            {badgeText && (
                              <span className="font-mono-num text-xs text-neutral-400 truncate">
                                {badgeText}
                              </span>
                            )}
                            <span
                              className="h-3 w-3 rounded-sm border border-white/25 shrink-0"
                              style={{ backgroundColor: cardColorHex }}
                              aria-hidden="true"
                            />
                          </div>
                        </div>

                        <div>
                          <h3 className="font-display text-base font-bold text-white group-hover:text-emerald-200 transition-colors">
                            {item.title}
                          </h3>
                          <p className="mt-1 text-xs text-neutral-400 leading-relaxed">
                            {MENU_SIMPLE_HINTS[item.id]}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 text-xs font-semibold text-neutral-300 group-hover:text-emerald-300 transition-colors">
                          <span>เปิดเมนูนี้</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                        </div>
                      </button>
                    );
                  })}
                </div>
                    </section>
                  );
                case 'admin_banner':
                  return accessState.isAdmin ? (
                    <section className="rounded-2xl border border-amber-500/40 carbon-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 h-full">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span>ระบบแอดมิน · ออกรหัสเข้าใช้งานให้ลูกค้า</span>
                        </div>
                        <h3 className="font-display text-base sm:text-lg font-bold text-white">
                          สร้างรหัสส่งแชทให้ลูกค้า &amp; ตรวจสอบเวลาใช้งาน
                        </h3>
                        <p className="text-xs text-neutral-300">
                          กดออกรหัสใน 1 คลิก ต่ออายุ (+วัน / รีเซ็ตวัน) ระงับรหัส และแก้ไขข้อความช่องทางทักขอรหัสได้ทันที
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateTo('admin_console')}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-xs font-bold text-[#04110A] transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                      >
                        <KeyRound className="h-4 w-4 shrink-0" />
                        <span>ออกรหัสให้ลูกค้า</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                      </button>
                    </section>
                  ) : null;
                case 'kline_compare':
                  return (
                    <KlineLogComparePanel
                      currentLogs={kline.logs}
                      activeHeader={kline.activeHeader}
                      isConnected={kline.isConnected}
                      defaultCollapsed={true}
                    />
                  );
                case 'issue_report':
                  return (
                    <IssueReportGroupPanel
                      defaultVehicleModel={activeEcuProfile.modelName}
                      defaultEcuCode={activeEcuProfile.code}
                      defaultHeaderMode={
                        kline.headerMode === 'auto'
                          ? `AUTO (${kline.activeHeader})`
                          : kline.activeHeader
                      }
                      defaultEcmId={kline.ecmInfo?.ecmId ?? ''}
                      otgConnected={kline.isConnected}
                    />
                  );
              }
            };

            return (
              <div className={isCompactMode ? 'space-y-4' : 'space-y-5'}>
                <NewYearAnnouncementBanner variant="full" />
                {visibleWidgets.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-emerald-500/30 bg-black/35 p-10 text-center space-y-2">
                    <p className="text-sm font-semibold text-neutral-200">
                      ซ่อนวิดเจ็ตหน้าแดชบอร์ดไว้ทั้งหมดแล้ว
                    </p>
                    <p className="text-xs text-neutral-400">
                      กดปุ่ม “จัดเรียงวิดเจ็ตและกราฟ” ด้านบนเพื่อเลือกแสดงวิดเจ็ตหรือรีเซ็ตค่าเริ่มต้น
                    </p>
                  </div>
                ) : (
                  <div className={`grid ${gridColClass} ${gridGapClass}`}>
                    {visibleWidgets.map((widget) => {
                      const fullIndex = dashboardLayout.widgets.findIndex(
                        (w) => w.id === widget.id
                      );
                      const meta = DASHBOARD_WIDGET_META[widget.id];
                      const canHalf =
                        dashboardLayout.gridColumns === 2 &&
                        !isWideMode &&
                        Boolean(meta.allowHalf);
                      const colSpanClass =
                        dashboardLayout.gridColumns === 2 && !isWideMode
                          ? canHalf && widget.span === 'half'
                            ? 'lg:col-span-1'
                            : 'lg:col-span-2'
                          : '';
                      const isDragTarget =
                        dragOverWidgetId === widget.id && draggingWidgetId !== widget.id;

                      return (
                        <div
                          key={widget.id}
                          draggable={isEditingDashboard}
                          onDragStart={(e) => {
                            if (!isEditingDashboard) return;
                            setDraggingWidgetId(widget.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', widget.id);
                          }}
                          onDragOver={(e) => {
                            if (
                              !isEditingDashboard ||
                              !draggingWidgetId ||
                              draggingWidgetId === widget.id
                            ) {
                              return;
                            }
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            setDragOverWidgetId(widget.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverWidgetId === widget.id) setDragOverWidgetId(null);
                          }}
                          onDrop={(e) => {
                            if (!isEditingDashboard) return;
                            e.preventDefault();
                            if (draggingWidgetId && draggingWidgetId !== widget.id) {
                              const fromIdx = dashboardLayout.widgets.findIndex(
                                (w) => w.id === draggingWidgetId
                              );
                              if (fromIdx !== -1 && fullIndex !== -1) {
                                handleReorderDashboardWidgets(fromIdx, fullIndex);
                              }
                            }
                            setDraggingWidgetId(null);
                            setDragOverWidgetId(null);
                          }}
                          onDragEnd={() => {
                            setDraggingWidgetId(null);
                            setDragOverWidgetId(null);
                          }}
                          className={`rounded-2xl transition-all ${colSpanClass} ${
                            isEditingDashboard
                              ? isDragTarget
                                ? 'ring-2 ring-emerald-400 bg-emerald-500/5'
                                : draggingWidgetId === widget.id
                                ? 'opacity-50'
                                : 'ring-1 ring-dashed ring-emerald-500/40'
                              : ''
                          }`}
                        >
                          {isEditingDashboard && (
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-emerald-500/20 bg-[#05120c]/95 rounded-t-2xl">
                              <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-200 cursor-grab active:cursor-grabbing min-w-0">
                                <GripVertical className="h-4 w-4 text-emerald-400 shrink-0" />
                                <span className="truncate">{meta.label}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleMoveDashboardWidget(fullIndex, -1)}
                                  disabled={fullIndex <= 0}
                                  title="เลื่อนขึ้น"
                                  aria-label={`เลื่อน ${meta.label} ขึ้น`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-200 hover:border-emerald-400/50 hover:text-emerald-200 disabled:opacity-30 transition-colors"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveDashboardWidget(fullIndex, 1)}
                                  disabled={fullIndex >= dashboardLayout.widgets.length - 1}
                                  title="เลื่อนลง"
                                  aria-label={`เลื่อน ${meta.label} ลง`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-200 hover:border-emerald-400/50 hover:text-emerald-200 disabled:opacity-30 transition-colors"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                {canHalf && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleDashboardWidgetSpan(widget.id)}
                                    title={
                                      widget.span === 'full' ? 'ปรับเป็นครึ่งแถว' : 'ขยายเต็มแถว'
                                    }
                                    aria-label={`สลับความกว้าง ${meta.label}`}
                                    className="inline-flex h-8 px-2 items-center gap-1 rounded-lg border border-white/10 bg-white/5 text-[11px] font-medium text-neutral-200 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors"
                                  >
                                    {widget.span === 'full' ? (
                                      <>
                                        <Minimize2 className="h-3 w-3 shrink-0" />
                                        <span>ครึ่งแถว</span>
                                      </>
                                    ) : (
                                      <>
                                        <Maximize2 className="h-3 w-3 shrink-0" />
                                        <span>เต็มแถว</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleDashboardWidgetVisibility(widget.id)
                                  }
                                  title="ซ่อนวิดเจ็ตนี้"
                                  aria-label={`ซ่อน ${meta.label}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-300 hover:border-red-400/50 hover:text-red-300 transition-colors"
                                >
                                  <EyeOff className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}

                          {renderWidgetContent(widget.id)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {activeMenu === 'home' && homepageContentError && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
            >
              โหลดเนื้อหาหน้าแรกที่เผยแพร่ไม่สำเร็จ: {homepageContentError}
            </div>
          )}
          {activeMenu === 'home' &&
            publishedHomepageContent &&
            (publishedHomepageContent.html.trim() || publishedHomepageContent.css.trim()) && (
              <section
                aria-label="เนื้อหาหน้าแรกที่เผยแพร่"
                className="mt-5 overflow-hidden rounded-2xl border border-emerald-500/25 carbon-panel"
              >
                <iframe
                  title="เนื้อหาหน้าแรกที่เผยแพร่"
                  sandbox=""
                  srcDoc={buildHomepagePreviewDocument(
                    publishedHomepageContent.html,
                    publishedHomepageContent.css
                  )}
                  className="h-[500px] w-full border-0 bg-[#050d09]"
                />
              </section>
            )}

          {activeMenu === 'admin_console' && <AdminCodeConsolePage />}

          {activeMenu === 'notifications' && (
            <NotificationCenterPage
              hasUnreadAnnouncement={hasUnreadAnnouncement}
              onMarkAnnouncementRead={markAnnouncementRead}
              ecuProfile={activeEcuProfile}
              dtcCodes={activeDtcCodes}
              klineConnected={kline.isConnected}
              klineHeaderSummary={
                kline.headerMode === 'auto'
                  ? `AUTO (${kline.activeHeader})`
                  : kline.activeHeader
              }
              klineEcmId={kline.ecmInfo?.ecmId ?? ''}
              liveTelemetry={telemetry.liveTelemetry}
              onBackHome={() => navigateTo('home')}
              onNavigateDtc={() => navigateTo('menu2_dtc')}
              onNavigateTuning={() => navigateTo('menu4_tuning')}
              onNavigateAdmin={() => navigateTo('admin_console')}
            />
          )}

          {activeMenu === 'menu1_vault' && (
            <Menu1Vault
              files={mergedTuneFiles}
              ecuProfiles={ecuProfiles}
              activeEcuCode={activeEcuProfile.code}
              otgConnected={telemetry.otgConnected}
              kline={guardedKline}
              latestReadEcu={latestReadEcu}
              onClearLatestReadEcu={handleClearLatestReadEcu}
              onOpenWirelessModal={() =>
                setWirelessModalState({
                  open: true,
                  tab: kline.connectionType === 'WIFI' ? 'WIFI' : 'BLUETOOTH',
                })
              }
              onOpenWirelessFlash={() => setWirelessFlashModalOpen(true)}
              wasLastPreFlashCancelled={wasLastPreFlashCancelled}
              customBinBytes={
                customBinsByModel[activeEcuProfile.code]?.binBytes ?? activeBinWorkspace.binBytes
              }
              savedBinBlobs={savedBinBlobs}
              customXdfItems={mergedCustomXdfItems}
              activeXdfFileName={activeBinWorkspace.xdfFileName}
              activeTuningBin={
                activeBinWorkspace.binBytes
                  ? {
                      binBytes: activeBinWorkspace.binBytes,
                      binFileName: activeBinWorkspace.binFileName,
                      binModelLabel: activeBinWorkspace.binModelLabel,
                      binEcuType: activeBinWorkspace.binEcuType,
                      startOffsetHex: activeBinWorkspace.startOffsetHex,
                      checksumOffsetHex: activeBinWorkspace.checksumOffsetHex,
                    }
                  : null
              }
              sharedVaultFiles={sharedVaultFiles}
              onRefreshSharedVault={refreshSharedVaultFiles}
              onSharedVaultChanged={setSharedVaultFiles}
              onEnsureSharedBinBytes={ensureSharedBinBytes}
              onEnsureSharedXdfXml={ensureSharedXdfXml}
              onRebuildSavedBin={rebuildMissingBinFromTuneItem}
              onAddFile={(file) => setTuneFiles((prev) => [file, ...prev])}
              focusSavedSeq={vaultSavedFocusSeq}
              onGoToTuningLibrary={() => {
                setOpenTuningBrowserSeq((n) => n + 1);
                navigateTo('menu4_tuning');
              }}
              onDeleteFile={async (id) => {
                if (id.startsWith('vf_')) {
                  if (!accessState.isAdmin) return;
                  try {
                    await adminDeleteVaultFile(id);
                    setSharedVaultFiles((prev) => prev.filter((item) => item.id !== id));
                  } catch {
                    return;
                  }
                } else {
                  setTuneFiles((prev) => prev.filter((f) => f.id !== id));
                }
                setSavedBinBlobs((prev) => {
                  if (!(id in prev)) return prev;
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
                void deleteBinBlob(id);
              }}
              onFlashFile={handleFlashFile}
              onOpenInTuning={handleOpenTuneFileInEditor}
              onSelectSavedBinForFlash={handleSelectSavedBinForFlash}
              onClearBinFile={handleClearBinFile}
              onSelectEcuCode={setActiveEcuCode}
              onBinFileLoaded={({ ecuCode, fileName, sizeBytes, bytes }) => {
                setFlasherBinsByModel((prev) => ({
                  ...prev,
                  [ecuCode]: { fileName, sizeBytes },
                }));
                if (bytes && bytes.length > 0) {
                  const flasher = new HondaEcuFlasher({
                    isOpen: false,
                    rx: new Uint8Array(0),
                    write: async () => {},
                    purge: async () => {},
                    setBreak: async () => {},
                    clearRx: () => {},
                  });
                  const det = flasher.detectEcuType(bytes);
                  const offsets = flasher.getAutoOffsets(bytes);
                  const modelStr = flasher.readBinModelLabel(bytes);
                  setBinWorkspaces((prev) => ({
                    ...prev,
                    [ecuCode]: {
                      ...(prev[ecuCode] ?? createEmptyBinWorkspace()),
                      binBytes: bytes,
                      binFileName: fileName,
                      binEcuType: det.ecuType,
                      binModelLabel: modelStr || ecuCode,
                      startOffsetHex: offsets.startOffset,
                      checksumOffsetHex: offsets.checksumOffset,
                      binNotice: `เชื่อมต่อไฟล์ ${fileName} (${Math.round(bytes.length / 1024)} KB) กับกล่องแล้ว`,
                    },
                  }));
                }
              }}
              onUploadCustomBin={(ecuCode, bytes, fileName, fileId) => {
                if (fileId) {
                  setSavedBinBlobs((prev) => ({ ...prev, [fileId]: bytes }));
                  void saveBinBlob(fileId, bytes);
                }
                const resolved = resolveAutoFlashParams(bytes, undefined, ecuCode);
                setCustomBinsByModel((prev) => ({
                  ...prev,
                  [ecuCode]: { binBytes: bytes, fileName },
                }));
                setFlasherBinsByModel((prev) => ({
                  ...prev,
                  [ecuCode]: { fileName, sizeBytes: bytes.length },
                }));
                setBinWorkspaces((prev) => ({
                  ...prev,
                  [ecuCode]: {
                    ...(prev[ecuCode] ?? createEmptyBinWorkspace()),
                    binBytes: bytes,
                    binFileName: fileName,
                    binEcuType: resolved.ecuType,
                    binModelLabel: resolved.modelLabel || `Custom Upload (${fileName})`,
                    startOffsetHex: resolved.startOffsetHex,
                    checksumOffsetHex: resolved.checksumOffsetHex,
                    binNotice: `อัปโหลดไฟล์ ${fileName} (${Math.round(bytes.length / 1024)} KB · ${bytes.length.toLocaleString()} bytes) พร้อมใช้งาน`,
                  },
                }));
              }}
              onAddXdfItem={(item) => setCustomXdfItems((prev) => [item, ...prev])}
              onDeleteXdfItem={async (id) => {
                if (id.startsWith('vf_')) {
                  if (!accessState.isAdmin) return;
                  try {
                    await adminDeleteVaultFile(id);
                    setSharedVaultFiles((prev) => prev.filter((item) => item.id !== id));
                  } catch {
                    return;
                  }
                } else {
                  setCustomXdfItems((prev) => prev.filter((x) => x.id !== id));
                }
              }}
              onApplyXdf={handleApplyXdfItem}
              activeAccentHex={activeMenuAccentHex}
              onToggleColorPicker={() => setShowMenuColorPanel((v) => !v)}
            />
          )}

          {activeMenu === 'menu2_dtc' && (
            <Menu2Dtc
              codes={activeDtcCodes}
              activeEcuCode={activeEcuProfile.code}
              otgConnected={telemetry.otgConnected}
              kline={guardedKline}
              latestReadEcu={latestReadEcu}
              liveTelemetry={telemetry.liveTelemetry}
              onClearLatestReadEcu={handleClearLatestReadEcu}
              onOpenWirelessModal={() =>
                setWirelessModalState({
                  open: true,
                  tab: kline.connectionType === 'WIFI' ? 'WIFI' : 'BLUETOOTH',
                })
              }
              onOpenSensors={() => navigateTo('menu3_sensors')}
              activeAccentHex={activeMenuAccentHex}
              onToggleColorPicker={() => setShowMenuColorPanel((v) => !v)}
              onClearCodes={async () => {
                const res = await kline.clearDtcCodes();
                if (res.ok) {
                  setDtcByModel((prev) => ({
                    ...prev,
                    [activeEcuProfile.code]: [],
                  }));
                }
              }}
              onRescanCodes={async () => {
                const res = await kline.scanDtcCodes();
                if (res.ok) {
                  setDtcByModel((prev) => ({
                    ...prev,
                    [activeEcuProfile.code]: res.codes,
                  }));
                }
              }}
            />
          )}

          {activeMenu === 'menu3_sensors' && (
            isTuningRotated90 ? (
              <Rotated90Viewport>
                <Menu3Sensors
                  live={telemetry.liveTelemetry}
                  history={telemetry.sensorHistory}
                  mapData={activeMapTable}
                  fuelUnit={fuelUnit}
                  revLimitRpm={activeEcuProfile.revLimitRpm}
                  ecuCode={activeEcuProfile.code}
                  ecuModelName={activeEcuProfile.modelName}
                  isRotated90={true}
                  afDelayMs={telemetry.afDelayMs}
                  onChangeAfDelayMs={telemetry.setAfDelayMs}
                  tableGradient={tableGradient}
                  onUpdateTableGradient={setTableGradient}
                  onApplySuggestedFuelTrim={(nextFuelTrimPct) =>
                    handleUpdateMapData({
                      ...activeMapTable,
                      fuelTrimPct: nextFuelTrimPct,
                    })
                  }
                  onUpdateMap={handleUpdateMapData}
                  onOpenRealFuelTable={() => navigateTo('menu4_tuning')}
                  onOpenGiornoMonitor={() => setGiornoMonitorOpen(true)}
                  activeAccentHex={activeMenuAccentHex}
                  onToggleColorPicker={() => setShowMenuColorPanel((v) => !v)}
                  onToggleRotate90={toggleTuningRotate90}
                  onBackHome={() => navigateTo('home')}
                />
              </Rotated90Viewport>
            ) : (
              <Menu3Sensors
                live={telemetry.liveTelemetry}
                history={telemetry.sensorHistory}
                mapData={activeMapTable}
                fuelUnit={fuelUnit}
                revLimitRpm={activeEcuProfile.revLimitRpm}
                ecuCode={activeEcuProfile.code}
                ecuModelName={activeEcuProfile.modelName}
                isRotated90={false}
                afDelayMs={telemetry.afDelayMs}
                onChangeAfDelayMs={telemetry.setAfDelayMs}
                tableGradient={tableGradient}
                onUpdateTableGradient={setTableGradient}
                onApplySuggestedFuelTrim={(nextFuelTrimPct) =>
                  handleUpdateMapData({
                    ...activeMapTable,
                    fuelTrimPct: nextFuelTrimPct,
                  })
                }
                onUpdateMap={handleUpdateMapData}
                onOpenRealFuelTable={() => navigateTo('menu4_tuning')}
                onOpenGiornoMonitor={() => setGiornoMonitorOpen(true)}
                activeAccentHex={activeMenuAccentHex}
                onToggleColorPicker={() => setShowMenuColorPanel((v) => !v)}
                onToggleRotate90={toggleTuningRotate90}
                onBackHome={() => navigateTo('home')}
              />
            )
          )}

          {activeMenu === 'menu4_tuning' && (
            isTuningRotated90 ? (
              <Rotated90Viewport theme="purple">
                <Menu4Tuning
                  mapData={activeMapTable}
                  ecuProfile={activeEcuProfile}
                  workspace={activeBinWorkspace}
                  liveTelemetry={telemetry.liveTelemetry}
                  sensorHistory={telemetry.sensorHistory}
                  fuelUnit={fuelUnit}
                  kline={guardedKline}
                  wasLastPreFlashCancelled={wasLastPreFlashCancelled}
                  sensorFlags={activeSensorFlags}
                  isRotated90={true}
                  tableGradient={tableGradient}
                  onUpdateTableGradient={setTableGradient}
                  activeAccentHex={activeMenuAccentHex}
                  onToggleColorPicker={() => setShowMenuColorPanel((v) => !v)}
                  onToggleRotate90={toggleTuningRotate90}
                  onBackHome={() => navigateTo('home')}
                  onUpdateWorkspace={updateActiveBinWorkspace}
                  onUpdateMap={handleUpdateMapData}
                  onUpdateRevLimit={handleUpdateRevLimit}
                  onUpdateSensorFlags={handleUpdateSensorFlags}
                  onApplyIdleLope={handleApplyIdleLope}
                  onSaveTunedFile={handleSaveTunedFile}
                  savedFiles={tuneFiles.filter((f) => f.isUserSaved && !f.id.startsWith('vf_'))}
                  onOpenSavedFile={handleOpenTuneFileInEditor}
                  onSelectSavedFileForFlash={(file) => {
                    handleSelectSavedBinForFlash(file);
                    setVaultSavedFocusSeq((n) => n + 1);
                    navigateTo('menu1_vault');
                  }}
                  onDeleteSavedFile={(id) => {
                    if (id.startsWith('vf_')) return;
                    setTuneFiles((prev) => prev.filter((f) => f.id !== id));
                    setSavedBinBlobs((prev) => {
                      if (!(id in prev)) return prev;
                      const next = { ...prev };
                      delete next[id];
                      return next;
                    });
                    void deleteBinBlob(id);
                  }}
                  onGoToFlashVault={() => {
                    setVaultSavedFocusSeq((n) => n + 1);
                    navigateTo('menu1_vault');
                  }}
                  files={mergedTuneFiles}
                  ecuProfiles={ecuProfiles}
                  customXdfItems={mergedCustomXdfItems}
                  activeXdfFileName={activeBinWorkspace.xdfFileName}
                  savedBinBlobs={savedBinBlobs}
                  sharedVaultFiles={sharedVaultFiles}
                  onRefreshSharedVault={refreshSharedVaultFiles}
                  onSharedVaultChanged={setSharedVaultFiles}
                  onSelectEcuCode={setActiveEcuCode}
                  onAddLibraryBin={(file) => setTuneFiles((prev) => [file, ...prev])}
                  onDeleteLibraryBin={async (id) => {
                    if (id.startsWith('vf_')) {
                      if (!accessState.isAdmin) return;
                      try {
                        await adminDeleteVaultFile(id);
                        setSharedVaultFiles((prev) => prev.filter((item) => item.id !== id));
                      } catch {
                        return;
                      }
                    } else {
                      setTuneFiles((prev) => prev.filter((f) => f.id !== id));
                    }
                    setSavedBinBlobs((prev) => {
                      if (!(id in prev)) return prev;
                      const next = { ...prev };
                      delete next[id];
                      return next;
                    });
                    void deleteBinBlob(id);
                  }}
                  onUploadCustomBin={(ecuCode, bytes, fileName, fileId) => {
                    if (fileId) {
                      setSavedBinBlobs((prev) => ({ ...prev, [fileId]: bytes }));
                      void saveBinBlob(fileId, bytes);
                    }
                    const resolved = resolveAutoFlashParams(bytes, undefined, ecuCode);
                    setCustomBinsByModel((prev) => ({
                      ...prev,
                      [ecuCode]: { binBytes: bytes, fileName },
                    }));
                    setFlasherBinsByModel((prev) => ({
                      ...prev,
                      [ecuCode]: { fileName, sizeBytes: bytes.length },
                    }));
                    setBinWorkspaces((prev) => ({
                      ...prev,
                      [ecuCode]: {
                        ...(prev[ecuCode] ?? createEmptyBinWorkspace()),
                        binBytes: bytes,
                        binFileName: fileName,
                        binEcuType: resolved.ecuType,
                        binModelLabel: resolved.modelLabel || `Custom Upload (${fileName})`,
                        startOffsetHex: resolved.startOffsetHex,
                        checksumOffsetHex: resolved.checksumOffsetHex,
                        binNotice: `อัปโหลดไฟล์ ${fileName} (${Math.round(bytes.length / 1024)} KB · ${bytes.length.toLocaleString()} bytes) พร้อมใช้งาน`,
                      },
                    }));
                  }}
                  onAddXdfItem={(item) => setCustomXdfItems((prev) => [item, ...prev])}
                  onDeleteXdfItem={async (id) => {
                    if (id.startsWith('vf_')) {
                      if (!accessState.isAdmin) return;
                      try {
                        await adminDeleteVaultFile(id);
                        setSharedVaultFiles((prev) => prev.filter((item) => item.id !== id));
                      } catch {
                        return;
                      }
                    } else {
                      setCustomXdfItems((prev) => prev.filter((x) => x.id !== id));
                    }
                  }}
                  onApplyXdf={handleApplyXdfItem}
                  onEnsureSharedBinBytes={ensureSharedBinBytes}
                  onEnsureSharedXdfXml={ensureSharedXdfXml}
                  onRebuildSavedBin={rebuildMissingBinFromTuneItem}
                  openBrowserSeq={openTuningBrowserSeq}
                  autoJumpAfOnStop={autoJumpAfOnStop}
                  onToggleAutoJumpAfOnStop={toggleAutoJumpAfOnStop}
                  externalAfLiveTrigger={externalAfLiveTrigger}
                  onLandscapeTabChange={setTuningLandscapeTab}
                />
              </Rotated90Viewport>
            ) : (
              <Menu4Tuning
                mapData={activeMapTable}
                ecuProfile={activeEcuProfile}
                workspace={activeBinWorkspace}
                liveTelemetry={telemetry.liveTelemetry}
                sensorHistory={telemetry.sensorHistory}
                fuelUnit={fuelUnit}
                kline={guardedKline}
                wasLastPreFlashCancelled={wasLastPreFlashCancelled}
                sensorFlags={activeSensorFlags}
                isRotated90={false}
                tableGradient={tableGradient}
                onUpdateTableGradient={setTableGradient}
                activeAccentHex={activeMenuAccentHex}
                onToggleColorPicker={() => setShowMenuColorPanel((v) => !v)}
                onToggleRotate90={toggleTuningRotate90}
                onBackHome={() => navigateTo('home')}
                onUpdateWorkspace={updateActiveBinWorkspace}
                onUpdateMap={handleUpdateMapData}
                onUpdateRevLimit={handleUpdateRevLimit}
                onUpdateSensorFlags={handleUpdateSensorFlags}
                onApplyIdleLope={handleApplyIdleLope}
                onSaveTunedFile={handleSaveTunedFile}
                savedFiles={tuneFiles.filter((f) => f.isUserSaved && !f.id.startsWith('vf_'))}
                onOpenSavedFile={handleOpenTuneFileInEditor}
                onSelectSavedFileForFlash={(file) => {
                  handleSelectSavedBinForFlash(file);
                  setVaultSavedFocusSeq((n) => n + 1);
                  navigateTo('menu1_vault');
                }}
                onDeleteSavedFile={(id) => {
                  if (id.startsWith('vf_')) return;
                  setTuneFiles((prev) => prev.filter((f) => f.id !== id));
                  setSavedBinBlobs((prev) => {
                    if (!(id in prev)) return prev;
                    const next = { ...prev };
                    delete next[id];
                    return next;
                  });
                  void deleteBinBlob(id);
                }}
                onGoToFlashVault={() => {
                  setVaultSavedFocusSeq((n) => n + 1);
                  navigateTo('menu1_vault');
                }}
                files={mergedTuneFiles}
                ecuProfiles={ecuProfiles}
                customXdfItems={mergedCustomXdfItems}
                activeXdfFileName={activeBinWorkspace.xdfFileName}
                savedBinBlobs={savedBinBlobs}
                sharedVaultFiles={sharedVaultFiles}
                onRefreshSharedVault={refreshSharedVaultFiles}
                onSharedVaultChanged={setSharedVaultFiles}
                onSelectEcuCode={setActiveEcuCode}
                onAddLibraryBin={(file) => setTuneFiles((prev) => [file, ...prev])}
                onDeleteLibraryBin={async (id) => {
                  if (id.startsWith('vf_')) {
                    if (!accessState.isAdmin) return;
                    try {
                      await adminDeleteVaultFile(id);
                      setSharedVaultFiles((prev) => prev.filter((item) => item.id !== id));
                    } catch {
                      return;
                    }
                  } else {
                    setTuneFiles((prev) => prev.filter((f) => f.id !== id));
                  }
                  setSavedBinBlobs((prev) => {
                    if (!(id in prev)) return prev;
                    const next = { ...prev };
                    delete next[id];
                    return next;
                  });
                  void deleteBinBlob(id);
                }}
                onUploadCustomBin={(ecuCode, bytes, fileName, fileId) => {
                  if (fileId) {
                    setSavedBinBlobs((prev) => ({ ...prev, [fileId]: bytes }));
                    void saveBinBlob(fileId, bytes);
                  }
                  const resolved = resolveAutoFlashParams(bytes, undefined, ecuCode);
                  setCustomBinsByModel((prev) => ({
                    ...prev,
                    [ecuCode]: { binBytes: bytes, fileName },
                  }));
                  setFlasherBinsByModel((prev) => ({
                    ...prev,
                    [ecuCode]: { fileName, sizeBytes: bytes.length },
                  }));
                  setBinWorkspaces((prev) => ({
                    ...prev,
                    [ecuCode]: {
                      ...(prev[ecuCode] ?? createEmptyBinWorkspace()),
                      binBytes: bytes,
                      binFileName: fileName,
                      binEcuType: resolved.ecuType,
                      binModelLabel: resolved.modelLabel || `Custom Upload (${fileName})`,
                      startOffsetHex: resolved.startOffsetHex,
                      checksumOffsetHex: resolved.checksumOffsetHex,
                      binNotice: `อัปโหลดไฟล์ ${fileName} (${Math.round(bytes.length / 1024)} KB · ${bytes.length.toLocaleString()} bytes) พร้อมใช้งาน`,
                    },
                  }));
                }}
                onAddXdfItem={(item) => setCustomXdfItems((prev) => [item, ...prev])}
                onDeleteXdfItem={async (id) => {
                  if (id.startsWith('vf_')) {
                    if (!accessState.isAdmin) return;
                    try {
                      await adminDeleteVaultFile(id);
                      setSharedVaultFiles((prev) => prev.filter((item) => item.id !== id));
                    } catch {
                      return;
                    }
                  } else {
                    setCustomXdfItems((prev) => prev.filter((x) => x.id !== id));
                  }
                }}
                onApplyXdf={handleApplyXdfItem}
                onEnsureSharedBinBytes={ensureSharedBinBytes}
                onEnsureSharedXdfXml={ensureSharedXdfXml}
                onRebuildSavedBin={rebuildMissingBinFromTuneItem}
                openBrowserSeq={openTuningBrowserSeq}
                autoJumpAfOnStop={autoJumpAfOnStop}
                onToggleAutoJumpAfOnStop={toggleAutoJumpAfOnStop}
                externalAfLiveTrigger={externalAfLiveTrigger}
                onLandscapeTabChange={setTuningLandscapeTab}
              />
            )
          )}
          {activeMenu === 'menu5_graph' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-[#050b08]/85 hover:border-emerald-400/55 px-3.5 py-2 text-xs font-semibold text-neutral-200 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-emerald-400" />
                  <span>กลับหน้าหลัก</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMenuColorPanel((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors whitespace-nowrap"
                >
                  <Palette className="h-3.5 w-3.5 shrink-0" />
                  <span>เลือกสีหัวข้อ 4</span>
                  <span
                    className="h-3 w-3 rounded-sm border border-white/25"
                    style={{ backgroundColor: activeMenuAccentHex }}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <RunHistoryComparisonChart
                runs={bwjRuns}
                activeEcuCode={activeEcuProfile.code}
                activeBikeName={activeEcuProfile.modelName}
                hasActiveVehicle={
                  Boolean(kline.isConnected && kline.ecmInfo) ||
                  Boolean(autoMatchedEcuCode) ||
                  openedBinSummary.isOpen
                }
                isRecording={telemetry.activeRun.isRecording}
                activeRunElapsedMs={telemetry.activeRun.elapsedMillis}
                activeRunSpeedKmh={telemetry.activeRun.currentSpeedKmh}
                activeRunTopSpeedKmh={telemetry.activeRun.topSpeedKmh}
                onStartTracking={telemetry.startTracking}
                onPauseTracking={telemetry.pauseTracking}
                onDeleteRun={handleDeleteRun}
                onClearAllRuns={handleClearAllRuns}
              />
            </div>
          )}

          {activeMenu === 'menu6_3d' && (() => {
            const content = (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateTo('home')}
                      className="inline-flex items-center gap-2 rounded-lg border border-sky-500/30 bg-[#07101b]/90 hover:border-sky-400/60 px-3.5 py-2 text-xs font-semibold text-neutral-200 transition-colors"
                    >
                      <ArrowLeft className="h-3.5 w-3.5 text-sky-400" />
                      <span>กลับหน้าหลัก</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('menu4_tuning')}
                      className="inline-flex items-center gap-2 rounded-lg border border-violet-500/35 bg-violet-500/15 hover:bg-violet-500/25 px-3.5 py-2 text-xs font-bold text-violet-200 transition-colors"
                    >
                      <Sliders className="h-3.5 w-3.5 text-violet-300" />
                      <span>ไปหน้าปรับจูนตาราง</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleAutoJumpAfOnStop}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                        autoJumpAfOnStop
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                          : 'border-sky-500/30 bg-[#07101b]/90 text-neutral-400 hover:text-white'
                      }`}
                    >
                      <span>เด้ง AF เมื่อดับรถ: {autoJumpAfOnStop ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleTuningRotate90}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isTuningRotated90
                          ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                          : 'border-sky-500/30 bg-[#07101b]/90 hover:border-sky-400/60 text-neutral-200'
                      }`}
                    >
                      <RotateCw className="h-3.5 w-3.5 text-sky-400" />
                      <span>{isTuningRotated90 ? 'ตั้งจอปกติ' : 'หมุนจอ 90°'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMenuColorPanel((v) => !v)}
                      className="inline-flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-2 text-xs font-bold text-sky-200 transition-colors whitespace-nowrap"
                    >
                      <Palette className="h-3.5 w-3.5 shrink-0" />
                      <span>เลือกสีหัวข้อ 4</span>
                      <span
                        className="h-3 w-3 rounded-sm border border-white/25"
                        style={{ backgroundColor: activeMenuAccentHex }}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                <Tuning3DGraphSurface
                  mapData={activeMapTable}
                  ecuCode={activeEcuProfile.code}
                  onUpdateMapData={handleUpdateMapData}
                  liveTelemetry={telemetry.liveTelemetry}
                  revLimitRpm={activeEcuProfile.revLimitRpm}
                  fuelUnit={fuelUnit}
                  onOpenRealFuelTable={() => navigateTo('menu4_tuning')}
                  accentHex={activeMenuAccentHex}
                  tableGradient={tableGradient}
                  onUpdateTableGradient={setTableGradient}
                />
              </div>
            );

            return isTuningRotated90 ? (
              <Rotated90Viewport>{content}</Rotated90Viewport>
            ) : (
              content
            );
          })()}
        </main>
      </div>

      {/* Mobile Bottom Quick Thumb Bar (hidden in Tuning & AF collection screens) */}
      {!isHorizontalScreen && (
      <nav
        aria-label="เมนูด่วนมือถือ"
        className={`fixed bottom-0 inset-x-0 z-40 lg:hidden grid grid-cols-5 border-t backdrop-blur-xl h-14 ${
          isPurpleTuning
            ? 'border-purple-500/25 bg-[#07040E]/95'
            : 'border-emerald-500/25 bg-[#040a07]/92'
        }`}
      >
        {[
          { id: 'home' as const, label: 'หน้าหลัก', icon: <Home className="h-4 w-4" /> },
          { id: 'menu4_tuning' as const, label: '1. จูน', icon: <Sliders className="h-4 w-4" /> },
          { id: 'menu2_dtc' as const, label: '2. โค้ด', icon: <AlertTriangle className="h-4 w-4" /> },
          { id: 'menu1_vault' as const, label: '1.1 คลังไฟล์', icon: <FileCode2 className="h-4 w-4" /> },
          { id: 'menu5_graph' as const, label: '4. กราฟ', icon: <BarChart3 className="h-4 w-4" /> },
        ].map((tab) => {
          const active = activeMenu === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTo(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? isPurpleTuning
                    ? 'text-purple-300'
                    : 'text-emerald-400'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab.icon}
              <span className="truncate max-w-full px-0.5">{tab.label}</span>
            </button>
          );
        })}
      </nav>
      )}

      {wirelessModalState.open && (
        <WirelessConnectPanel
          kline={kline}
          defaultTab={wirelessModalState.tab}
          onOpenWirelessFlash={() => {
            setWirelessModalState((prev) => ({ ...prev, open: false }));
            setWirelessFlashModalOpen(true);
          }}
          onOpenGiornoMonitor={() => {
            setWirelessModalState((prev) => ({ ...prev, open: false }));
            setGiornoMonitorOpen(true);
          }}
          onOpenSyncQr={
            accessState.isAdmin
              ? () => {
                  setWirelessModalState((prev) => ({ ...prev, open: false }));
                  setAdminQrModalOpen(true);
                }
              : undefined
          }
          isSimulating={adminWirelessSimActive}
          onToggleSimulating={
            accessState.isAdmin
              ? () => setWirelessSimEnabled((v) => !v)
              : undefined
          }
          onClose={() =>
            setWirelessModalState((prev) => ({ ...prev, open: false }))
          }
        />
      )}

      <WirelessLogFlashModal
        isOpen={wirelessFlashModalOpen}
        onClose={() => setWirelessFlashModalOpen(false)}
        kline={guardedKline}
        activeEcuCode={activeEcuProfile.code}
        latestReadEcu={latestReadEcu}
        batteryV={effectiveLiveTelemetry.batteryV}
        isOwner={session?.phone === '0614524781'}
        activeTuningBin={
          activeBinWorkspace.binBytes
            ? {
                binBytes: activeBinWorkspace.binBytes,
                binFileName: activeBinWorkspace.binFileName,
                binModelLabel: activeBinWorkspace.binModelLabel,
                binEcuType: activeBinWorkspace.binEcuType,
                startOffsetHex: activeBinWorkspace.startOffsetHex,
                checksumOffsetHex: activeBinWorkspace.checksumOffsetHex,
              }
            : null
        }
        onBinFileLoaded={({ ecuCode, fileName, sizeBytes, bytes }) => {
          setFlasherBinsByModel((prev) => ({
            ...prev,
            [ecuCode]: { fileName, sizeBytes },
          }));
          if (bytes && bytes.length > 0) {
            const flasher = new HondaEcuFlasher({
              isOpen: false,
              rx: new Uint8Array(0),
              write: async () => {},
              purge: async () => {},
              setBreak: async () => {},
              clearRx: () => {},
            });
            const det = flasher.detectEcuType(bytes);
            const offsets = flasher.getAutoOffsets(bytes);
            const modelStr = flasher.readBinModelLabel(bytes);
            setBinWorkspaces((prev) => ({
              ...prev,
              [ecuCode]: {
                ...(prev[ecuCode] ?? createEmptyBinWorkspace()),
                binBytes: bytes,
                binFileName: fileName,
                binEcuType: det.ecuType,
                binModelLabel: modelStr || ecuCode,
                startOffsetHex: offsets.startOffset,
                checksumOffsetHex: offsets.checksumOffset,
                binNotice: `เชื่อมต่อไฟล์ ${fileName} (${Math.round(bytes.length / 1024)} KB) กับกล่องแล้ว`,
              },
            }));
          }
        }}
      />

      <GiornoLiveMonitorModal
        isOpen={giornoMonitorOpen}
        onClose={() => setGiornoMonitorOpen(false)}
        kline={kline}
        live={effectiveLiveTelemetry}
        history={effectiveSensorHistory}
        mapData={activeMapTable}
        fuelUnit={fuelUnit}
        revLimitRpm={activeEcuProfile.revLimitRpm}
        ecuCode={activeEcuProfile.code}
        ecuModelName={activeEcuProfile.modelName}
        latestReadEcu={latestReadEcu}
        afDelayMs={telemetry.afDelayMs}
        onChangeAfDelayMs={telemetry.setAfDelayMs}
        tableGradient={tableGradient}
        onUpdateTableGradient={setTableGradient}
        onApplySuggestedFuelTrim={(nextFuelTrimPct) =>
          handleUpdateMapData({
            ...activeMapTable,
            fuelTrimPct: nextFuelTrimPct,
          })
        }
        onOpenWirelessConnect={(tab) => {
          setGiornoMonitorOpen(false);
          setWirelessModalState({ open: true, tab });
        }}
        isSimulating={adminWirelessSimActive}
        onToggleSimulating={
          accessState.isAdmin
            ? () => setWirelessSimEnabled((v) => !v)
            : undefined
        }
        crossDeviceSync={accessState.isAdmin ? crossDeviceSync : undefined}
      />

      <AdminSyncQrModal
        isOpen={accessState.isAdmin && adminQrModalOpen}
        onClose={() => setAdminQrModalOpen(false)}
        crossDeviceSync={crossDeviceSync}
        onOpenMonitor={() => {
          setAdminQrModalOpen(false);
          setGiornoMonitorOpen(true);
        }}
      />

      <PreFlashKeyCycleModal
        request={preFlashRequest}
        kline={kline}
        latestReadEcu={latestReadEcu}
        onConfirmFlash={() => void handleConfirmPreFlashModal()}
        onCancelFlash={handleCancelPreFlashModal}
      />

      <FlashSafetyOverlay
        isFlashing={kline.isFlashing || demoFlashActive}
        progress={kline.isFlashing ? kline.progress : demoFlashProgress}
        batteryV={kline.isFlashing ? effectiveLiveTelemetry.batteryV : demoFlashBatteryV}
        isDemo={!kline.isFlashing && demoFlashActive}
        onStopDemo={() => setDemoFlashActive(false)}
      />
    </div>
  );
}
