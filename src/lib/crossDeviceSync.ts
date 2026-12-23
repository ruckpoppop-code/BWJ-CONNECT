import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  getShareableAppUrl,
  joinCrossDeviceSyncRoom,
  resolveApiBaseUrl,
} from './accessClient';
import {
  GIORNO_LIVE_VIEW_PARAM,
  GiornoBroadcastPayload,
  normalizeSyncRoomCode,
} from './giornoLiveChannel';
import type { LiveTelemetrySample } from '../types/remap';

export type CrossDeviceSyncMode = 'off' | 'host' | 'viewer';
export type CrossDeviceSyncStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface CrossDeviceSyncController {
  mode: CrossDeviceSyncMode;
  status: CrossDeviceSyncStatus;
  roomCode: string;
  shareUrl: string;
  qrDataUrl: string;
  hostCount: number;
  viewerCount: number;
  error: string | null;
  remotePayload: GiornoBroadcastPayload | null;
  remoteHistory: LiveTelemetrySample[];
  startHostRoom: (existingCode?: string) => Promise<void>;
  joinViewerRoom: (roomCode: string) => Promise<void>;
  stopRoom: () => void;
  sendFuelTrim: (nextFuelTrimPct: number[][]) => void;
}

interface WsIncomingMessage {
  type?: string;
  roomCode?: string;
  hostCount?: number;
  viewerCount?: number;
  latestPayload?: GiornoBroadcastPayload | null;
  historySnapshot?: LiveTelemetrySample[];
  nextFuelTrimPct?: number[][];
}

function resolveSyncWsOrigin(): string {
  const apiBase = resolveApiBaseUrl();
  if (apiBase) {
    if (apiBase.startsWith('https://')) return `wss://${apiBase.slice('https://'.length)}`;
    if (apiBase.startsWith('http://')) return `ws://${apiBase.slice('http://'.length)}`;
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }
  return 'wss://localhost:3000';
}

export function buildCrossDeviceRoomShareUrl(
  roomCode: string,
  serverShareUrl?: string | null
): string {
  const cleanCode = normalizeSyncRoomCode(roomCode);
  const base = getShareableAppUrl(serverShareUrl);
  return `${base}/?view=${GIORNO_LIVE_VIEW_PARAM}&room=${encodeURIComponent(cleanCode)}`;
}

interface UseCrossDeviceSyncOptions {
  isAuthenticated: boolean;
  isStandaloneView: boolean;
  initialRoomCodeFromUrl?: string;
  latestPayload: GiornoBroadcastPayload;
  latestHistory: LiveTelemetrySample[];
  onApplyRemoteFuelTrim?: (nextFuelTrimPct: number[][]) => void;
}

export function useCrossDeviceSync({
  isAuthenticated,
  isStandaloneView,
  initialRoomCodeFromUrl = '',
  latestPayload,
  latestHistory,
  onApplyRemoteFuelTrim,
}: UseCrossDeviceSyncOptions): CrossDeviceSyncController {
  const [mode, setMode] = useState<CrossDeviceSyncMode>('off');
  const [status, setStatus] = useState<CrossDeviceSyncStatus>('idle');
  const [roomCode, setRoomCode] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [hostCount, setHostCount] = useState(0);
  const [viewerCount, setViewerCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [remotePayload, setRemotePayload] = useState<GiornoBroadcastPayload | null>(null);
  const [remoteHistory, setRemoteHistory] = useState<LiveTelemetrySample[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const activeSessionRef = useRef<{ role: 'host' | 'viewer'; roomCode: string } | null>(null);
  const disposedRef = useRef(false);
  const lastSentAtRef = useRef(0);
  const throttleTimerRef = useRef<number | null>(null);
  const prevViewerCountRef = useRef(0);

  const latestPayloadRef = useRef(latestPayload);
  latestPayloadRef.current = latestPayload;
  const latestHistoryRef = useRef(latestHistory);
  latestHistoryRef.current = latestHistory;
  const onApplyFuelTrimRef = useRef(onApplyRemoteFuelTrim);
  onApplyFuelTrimRef.current = onApplyRemoteFuelTrim;

  const closeSocketOnly = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (throttleTimerRef.current !== null) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close(1000, 'Client closed');
      } catch {
        // ignore close error
      }
    }
  }, []);

  const stopRoom = useCallback(() => {
    activeSessionRef.current = null;
    reconnectAttemptRef.current = 0;
    prevViewerCountRef.current = 0;
    closeSocketOnly();
    setMode('off');
    setStatus('idle');
    setRoomCode('');
    setShareUrl('');
    setQrDataUrl('');
    setHostCount(0);
    setViewerCount(0);
    setError(null);
    setRemotePayload(null);
    setRemoteHistory([]);
  }, [closeSocketOnly]);

  const sendSnapshotNow = useCallback((includeHistory: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (activeSessionRef.current?.role !== 'host') return;
    const snap = latestPayloadRef.current;
    const out: GiornoBroadcastPayload = {
      ...snap,
      sentAt: Date.now(),
      ...(includeHistory
        ? { historySnapshot: latestHistoryRef.current.slice(-400) }
        : {}),
    };
    try {
      ws.send(JSON.stringify(out));
      lastSentAtRef.current = Date.now();
    } catch {
      // ignore transient ws send error
    }
  }, []);

  const connectSession = useCallback(
    async (role: 'host' | 'viewer', requestedRoom?: string, isReconnect = false) => {
      closeSocketOnly();
      const normalized = normalizeSyncRoomCode(requestedRoom);
      setMode(role);
      setStatus(isReconnect ? 'reconnecting' : 'connecting');
      setError(null);

      try {
        const joined = await joinCrossDeviceSyncRoom({
          role,
          roomCode: normalized || undefined,
        });
        if (disposedRef.current) return;

        const cleanShare = buildCrossDeviceRoomShareUrl(joined.roomCode, joined.shareUrl);
        activeSessionRef.current = { role, roomCode: joined.roomCode };
        setRoomCode(joined.roomCode);
        setShareUrl(cleanShare);

        if (role === 'host') {
          void QRCode.toDataURL(cleanShare, {
            width: 220,
            margin: 1,
            color: { dark: '#03121a', light: '#ffffff' },
          })
            .then((url) => {
              if (!disposedRef.current && activeSessionRef.current?.roomCode === joined.roomCode) {
                setQrDataUrl(url);
              }
            })
            .catch(() => {});
        }

        const wsUrl = `${resolveSyncWsOrigin()}/ws/ecu-sync?room=${encodeURIComponent(
          joined.roomCode
        )}&ticket=${encodeURIComponent(joined.wsTicket)}`;

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (wsRef.current !== ws) return;
          reconnectAttemptRef.current = 0;
          setStatus('connected');
          setError(null);
          if (role === 'host') {
            sendSnapshotNow(true);
          } else {
            try {
              ws.send(JSON.stringify({ type: 'REQUEST_LATEST', requestedAt: Date.now() }));
            } catch {
              // ignore
            }
          }
        };

        ws.onmessage = (ev) => {
          if (wsRef.current !== ws) return;
          let msg: WsIncomingMessage | null = null;
          try {
            msg = JSON.parse(String(ev.data)) as WsIncomingMessage;
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'ROOM_INIT') {
            const nextHosts = typeof msg.hostCount === 'number' ? msg.hostCount : 0;
            const nextViewers = typeof msg.viewerCount === 'number' ? msg.viewerCount : 0;
            setHostCount(nextHosts);
            setViewerCount(nextViewers);
            if (role === 'viewer') {
              if (msg.latestPayload) {
                setRemotePayload(msg.latestPayload);
              }
              if (Array.isArray(msg.historySnapshot) && msg.historySnapshot.length > 0) {
                setRemoteHistory(msg.historySnapshot.slice(-600));
              }
            }
          } else if (msg.type === 'ROOM_PRESENCE') {
            const nextHosts = typeof msg.hostCount === 'number' ? msg.hostCount : 0;
            const nextViewers = typeof msg.viewerCount === 'number' ? msg.viewerCount : 0;
            setHostCount(nextHosts);
            setViewerCount(nextViewers);
            if (role === 'host' && nextViewers > prevViewerCountRef.current) {
              // A new viewer just joined; push full history snapshot immediately
              sendSnapshotNow(true);
            }
            prevViewerCountRef.current = nextViewers;
          } else if (msg.type === 'TELEMETRY_SYNC' && role === 'viewer') {
            const payload = msg as unknown as GiornoBroadcastPayload;
            setRemotePayload(payload);
            if (Array.isArray(payload.historySnapshot) && payload.historySnapshot.length > 0) {
              setRemoteHistory(payload.historySnapshot.slice(-600));
            } else if (payload.isConnected && payload.live && payload.live.timestamp > 0) {
              setRemoteHistory((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.timestamp === payload.live.timestamp) return prev;
                const next = [...prev, payload.live];
                return next.length > 600 ? next.slice(-600) : next;
              });
            }
          } else if (
            msg.type === 'APPLY_FUEL_TRIM' &&
            role === 'host' &&
            Array.isArray(msg.nextFuelTrimPct)
          ) {
            onApplyFuelTrimRef.current?.(msg.nextFuelTrimPct);
          }
        };

        ws.onclose = (ev) => {
          if (wsRef.current !== ws) return;
          wsRef.current = null;
          const active = activeSessionRef.current;
          if (!active || disposedRef.current) return;
          if (ev.code === 4004) {
            setStatus('error');
            setError('ห้องซิงก์ถูกปิดหรือหมดเวลาแล้ว');
            return;
          }
          reconnectAttemptRef.current += 1;
          const delayMs = Math.min(10_000, 1000 * Math.pow(1.6, reconnectAttemptRef.current - 1));
          setStatus('reconnecting');
          reconnectTimerRef.current = window.setTimeout(() => {
            if (activeSessionRef.current && !disposedRef.current) {
              void connectSession(
                activeSessionRef.current.role,
                activeSessionRef.current.roomCode,
                true
              );
            }
          }, delayMs);
        };

        ws.onerror = () => {
          // Let onclose handle reconnect cleanly
        };
      } catch (err) {
        if (disposedRef.current) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'ไม่สามารถเชื่อมต่อห้องซิงก์ข้ามเครื่องได้';
        setStatus('error');
        setError(msg);
        if (!isReconnect) {
          activeSessionRef.current = null;
        }
      }
    },
    [closeSocketOnly, sendSnapshotNow]
  );

  const startHostRoom = useCallback(
    async (existingCode?: string) => {
      await connectSession('host', existingCode, false);
    },
    [connectSession]
  );

  const joinViewerRoom = useCallback(
    async (targetCode: string) => {
      const clean = normalizeSyncRoomCode(targetCode);
      if (!clean || clean.length < 4) {
        setStatus('error');
        setError('กรุณากรอกรหัสห้อง 4–10 หลัก (เช่น K7M9P2)');
        return;
      }
      await connectSession('viewer', clean, false);
    },
    [connectSession]
  );

  const sendFuelTrim = useCallback((nextFuelTrimPct: number[][]) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (activeSessionRef.current?.role !== 'viewer') return;
    try {
      ws.send(
        JSON.stringify({
          type: 'APPLY_FUEL_TRIM',
          nextFuelTrimPct,
        })
      );
    } catch {
      // ignore
    }
  }, []);

  // Stream telemetry updates smoothly while hosting (max ~20 Hz to keep mobile bandwidth lean)
  useEffect(() => {
    if (mode !== 'host' || status !== 'connected') return;
    const elapsed = Date.now() - lastSentAtRef.current;
    if (elapsed >= 48) {
      sendSnapshotNow(false);
    } else if (throttleTimerRef.current === null) {
      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null;
        sendSnapshotNow(false);
      }, 48 - elapsed);
    }
  }, [mode, status, latestPayload, sendSnapshotNow]);

  // Auto-join viewer room if standalone URL has ?room=XXXXXX and user is authenticated
  const autoJoinedRoomRef = useRef('');
  useEffect(() => {
    if (!isAuthenticated || !isStandaloneView) return;
    const cleanRoom = normalizeSyncRoomCode(initialRoomCodeFromUrl);
    if (!cleanRoom || autoJoinedRoomRef.current === cleanRoom) return;
    autoJoinedRoomRef.current = cleanRoom;
    void connectSession('viewer', cleanRoom, false);
    return () => {
      autoJoinedRoomRef.current = '';
    };
  }, [isAuthenticated, isStandaloneView, initialRoomCodeFromUrl, connectSession]);

  // Cleanup on unmount
  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      closeSocketOnly();
    };
  }, [closeSocketOnly]);

  return {
    mode,
    status,
    roomCode,
    shareUrl,
    qrDataUrl,
    hostCount,
    viewerCount,
    error,
    remotePayload,
    remoteHistory,
    startHostRoom,
    joinViewerRoom,
    stopRoom,
    sendFuelTrim,
  };
}
