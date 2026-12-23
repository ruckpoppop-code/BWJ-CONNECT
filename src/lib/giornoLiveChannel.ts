import type { AfRealtimeDelayMs } from '../hooks/useBwjTelemetry';
import type { ConnectionTransportType } from '../hooks/useKlineAutoConnect';
import type {
  FuelMixUnit,
  LiveTelemetrySample,
  MapTableData,
} from '../types/remap';
import type { TableColorGradientConfig } from '../utils/themeColors';

export const GIORNO_LIVE_VIEW_PARAM = 'bwj-wifi-ble';
export const GIORNO_LIVE_CHANNEL_NAME = 'bwj_ecu_sync';

export interface GiornoBroadcastPayload {
  type: 'TELEMETRY_SYNC';
  sentAt: number;
  live: LiveTelemetrySample;
  historySnapshot?: LiveTelemetrySample[];
  mapData: MapTableData;
  isConnected: boolean;
  connectionType: ConnectionTransportType;
  deviceLabel: string;
  ecuCode: string;
  ecuModelName: string;
  revLimitRpm: number;
  fuelUnit: FuelMixUnit;
  afDelayMs: AfRealtimeDelayMs;
  tableGradient?: TableColorGradientConfig;
  latencyMs: number | null;
  packetCount: number;
  isSimulating?: boolean;
}

export type BwjEcuSyncMessage =
  | GiornoBroadcastPayload
  | { type: 'REQUEST_LATEST'; requestedAt: number }
  | { type: 'APPLY_FUEL_TRIM'; nextFuelTrimPct: number[][] };

export function normalizeSyncRoomCode(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function getRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return normalizeSyncRoomCode(params.get('room'));
  } catch {
    return '';
  }
}

export function isStandaloneGiornoView(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    return v === GIORNO_LIVE_VIEW_PARAM || v === 'giorno-live';
  } catch {
    return false;
  }
}

export function getGiornoStandaloneUrl(roomCode?: string): string {
  const cleanRoom = normalizeSyncRoomCode(roomCode);
  const roomQuery = cleanRoom ? `&room=${encodeURIComponent(cleanRoom)}` : '';
  if (typeof window === 'undefined') {
    return `/?view=${GIORNO_LIVE_VIEW_PARAM}${roomQuery}`;
  }
  return `${window.location.origin}/?view=${GIORNO_LIVE_VIEW_PARAM}${roomQuery}`;
}

export function getMainAppUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.origin}/`;
}
