export type Esp32WifiSecurityMode = 'OPEN_WITH_KEY' | 'WPA2_PASS';
export type Esp32WifiTransportMode = 'HTTP' | 'WS';

export interface Esp32WifiBoardConfig {
  ssid: string;
  boardKey: string;
  wifiSecurity: Esp32WifiSecurityMode;
  wifiPassword: string;
  protocolMode: Esp32WifiTransportMode;
  apIp: string;
  rxPin: number;
  txPin: number;
  klineBaud: number;
  pollIntervalMs: number;
  testSimulate: boolean;
  autoConnectWifi: boolean;
}

export const ESP32_WIFI_BOARD_STORAGE_KEY = 'bwj_esp32_wifi_board_cfg_v1';

export const DEFAULT_ESP32_WIFI_CONFIG: Esp32WifiBoardConfig = {
  ssid: 'BWJ-WIFI',
  boardKey: '612000',
  wifiSecurity: 'WPA2_PASS',
  wifiPassword: '0636417425',
  protocolMode: 'WS',
  apIp: '192.168.4.1',
  rxPin: 16,
  txPin: 17,
  klineBaud: 10400,
  pollIntervalMs: 100,
  testSimulate: false,
  autoConnectWifi: true,
};

function sanitizeSsid(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return (s || DEFAULT_ESP32_WIFI_CONFIG.ssid).slice(0, 32);
}

function sanitizeBoardKey(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return (s || DEFAULT_ESP32_WIFI_CONFIG.boardKey).slice(0, 32);
}

function sanitizeIp(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(s) ? s : DEFAULT_ESP32_WIFI_CONFIG.apIp;
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeEsp32WifiBoardConfig(
  raw: Partial<Esp32WifiBoardConfig> | null | undefined
): Esp32WifiBoardConfig {
  const src = raw ?? {};
  const wifiSecurity: Esp32WifiSecurityMode =
    src.wifiSecurity === 'OPEN_WITH_KEY' ? 'OPEN_WITH_KEY' : 'WPA2_PASS';
  const protocolMode: Esp32WifiTransportMode =
    src.protocolMode === 'HTTP' ? 'HTTP' : 'WS';
  const rawPass = typeof src.wifiPassword === 'string' ? src.wifiPassword.trim() : '';

  return {
    ssid: sanitizeSsid(src.ssid),
    boardKey: sanitizeBoardKey(src.boardKey),
    wifiSecurity,
    wifiPassword:
      rawPass.length >= 8
        ? rawPass.slice(0, 63)
        : DEFAULT_ESP32_WIFI_CONFIG.wifiPassword,
    protocolMode,
    apIp: sanitizeIp(src.apIp),
    rxPin: clampInt(src.rxPin, 0, 39, DEFAULT_ESP32_WIFI_CONFIG.rxPin),
    txPin: clampInt(src.txPin, 0, 39, DEFAULT_ESP32_WIFI_CONFIG.txPin),
    klineBaud: clampInt(src.klineBaud, 1200, 115200, DEFAULT_ESP32_WIFI_CONFIG.klineBaud),
    pollIntervalMs: clampInt(
      src.pollIntervalMs,
      40,
      2000,
      DEFAULT_ESP32_WIFI_CONFIG.pollIntervalMs
    ),
    testSimulate:
      typeof src.testSimulate === 'boolean'
        ? src.testSimulate
        : DEFAULT_ESP32_WIFI_CONFIG.testSimulate,
    autoConnectWifi:
      typeof src.autoConnectWifi === 'boolean'
        ? src.autoConnectWifi
        : DEFAULT_ESP32_WIFI_CONFIG.autoConnectWifi,
  };
}

export function loadEsp32WifiBoardConfig(): Esp32WifiBoardConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_ESP32_WIFI_CONFIG };
  try {
    const raw = window.localStorage.getItem(ESP32_WIFI_BOARD_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ESP32_WIFI_CONFIG };
    const parsed = JSON.parse(raw) as Partial<Esp32WifiBoardConfig>;
    return normalizeEsp32WifiBoardConfig(parsed);
  } catch {
    return { ...DEFAULT_ESP32_WIFI_CONFIG };
  }
}

export function saveEsp32WifiBoardConfig(
  cfg: Esp32WifiBoardConfig
): Esp32WifiBoardConfig {
  const normalized = normalizeEsp32WifiBoardConfig(cfg);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        ESP32_WIFI_BOARD_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function buildEsp32WifiEndpointUrl(cfg: Esp32WifiBoardConfig): string {
  const ip = sanitizeIp(cfg.apIp);
  const key = sanitizeBoardKey(cfg.boardKey);
  const keyQuery = key ? `?key=${encodeURIComponent(key)}` : '';
  if (cfg.protocolMode === 'WS') {
    return `ws://${ip}:81/${keyQuery}`;
  }
  return `http://${ip}/telemetry${keyQuery}`;
}

function escapeCppString(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, '');
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildEsp32BridgeSketch(
  rawCfg?: Partial<Esp32WifiBoardConfig> | null
): string {
  const cfg = normalizeEsp32WifiBoardConfig(rawCfg);
  const ssidCpp = escapeCppString(cfg.ssid);
  const passCpp = escapeCppString(cfg.wifiPassword);
  const keyCpp = escapeCppString(cfg.boardKey);
  const ssidHtml = escapeHtmlText(cfg.ssid);
  const apIpHtml = escapeHtmlText(cfg.apIp);
  const keyQueryJs = cfg.boardKey
    ? `/?key=${encodeURIComponent(cfg.boardKey)}`
    : '/';
  const wifiSetupLine =
    cfg.wifiSecurity === 'OPEN_WITH_KEY'
      ? '  WiFi.softAP(AP_SSID);'
      : '  WiFi.softAP(AP_SSID, AP_PASS);';
  const wifiGuideLine =
    cfg.wifiSecurity === 'OPEN_WITH_KEY'
      ? `1) ต่อ Wi-Fi <b>${ssidHtml}</b> (ไม่ตั้งรหัส AP ใช้ Key ตรวจตอนเชื่อมแทน)`
      : `1) ต่อ Wi-Fi <b>${ssidHtml}</b> แล้วกดใช้ต่อโดยไม่มีอินเทอร์เน็ต`;
  const authNoteHtml = cfg.boardKey ? ' (ใช้ Key ตรวจสอบ)' : '';

  return `#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>

// ===================== ตั้งค่า ESP32 สะพานรับ-ส่ง K-Line =====================
const char* AP_SSID        = "${ssidCpp}";
${cfg.wifiSecurity === 'OPEN_WITH_KEY' ? '// โหมดเปิด AP ไม่ใส่รหัสผ่าน (ล็อกด้วย BOARD_KEY บน WebSocket)\n' : `const char* AP_PASS        = "${passCpp}";\n`}const char* BOARD_KEY      = "${keyCpp}";

const int KLINE_RX_PIN     = ${cfg.rxPin};
const int KLINE_TX_PIN     = ${cfg.txPin};
const int LED_PIN          = 2;
const uint32_t KLINE_BAUD  = ${cfg.klineBaud};

WebServer httpServer(80);
WebSocketsServer wsServer(81);
HardwareSerial KLine(2);

bool hasValidWsKey(const char* url) {
  if (strlen(BOARD_KEY) == 0) return true;
  if (!url) return false;
  const char* q = strchr(url, '?');
  if (!q) return false;
  q++;
  const size_t keyLen = strlen(BOARD_KEY);
  while (*q != '\\0') {
    if (strncmp(q, "key=", 4) == 0) {
      const char* val = q + 4;
      const char* end = strchr(val, '&');
      const size_t valLen = end ? (size_t)(end - val) : strlen(val);
      return valLen == keyLen && strncmp(val, BOARD_KEY, keyLen) == 0;
    }
    const char* next = strchr(q, '&');
    if (!next) break;
    q = next + 1;
  }
  return false;
}

void flushKlineRx() {
  while (KLine.available()) (void)KLine.read();
}

// ฟังก์ชันปลุกสาย K-Line (Fast Init 75ms LOW / 130ms HIGH)
void klineWakePulse() {
  KLine.end();
  pinMode(KLINE_TX_PIN, OUTPUT);
  digitalWrite(KLINE_TX_PIN, LOW);
  delay(75);
  digitalWrite(KLINE_TX_PIN, HIGH);
  delay(130);
  KLine.begin(KLINE_BAUD, SERIAL_8N1, KLINE_RX_PIN, KLINE_TX_PIN);
  flushKlineRx();
}

// ฟังก์ชันสะพานส่ง-รับข้อมูล K-Line แบบโปร่งใสพร้อมตัด Echo
size_t klineBridgeXfer(const uint8_t* tx, size_t txLen, uint8_t* rx, size_t maxRx, uint32_t timeoutMs) {
  digitalWrite(LED_PIN, HIGH);
  flushKlineRx();
  KLine.write(tx, txLen);
  KLine.flush();

  uint8_t raw[512];
  size_t rawLen = 0;
  unsigned long start = millis();
  unsigned long lastByte = start;

  while ((millis() - start) < timeoutMs && rawLen < sizeof(raw)) {
    while (KLine.available() && rawLen < sizeof(raw)) {
      raw[rawLen++] = (uint8_t)KLine.read();
      lastByte = millis();
    }
    if (rawLen > txLen && (millis() - lastByte) > 22) break;
    if (rawLen > 0 && rawLen < txLen && (millis() - lastByte) > 65) break;
    delay(1);
  }

  size_t startIdx = 0;
  while (startIdx < rawLen && startIdx < 4 && (raw[startIdx] == 0x00 || raw[startIdx] == 0xFF)) {
    startIdx++;
  }

  size_t offset = startIdx;
  if (rawLen - startIdx >= txLen && memcmp(raw + startIdx, tx, txLen) == 0) {
    offset = startIdx + txLen;
  } else if (txLen >= 16 && rawLen >= 6) {
    const uint8_t* tail = tx + (txLen - 6);
    for (size_t i = startIdx; i + 6 <= rawLen; i++) {
      if (memcmp(raw + i, tail, 6) == 0) {
        offset = i + 6;
        break;
      }
    }
  } else if (txLen <= rawLen) {
    size_t scanLim = min(rawLen - txLen, (size_t)64);
    for (size_t i = startIdx; i <= scanLim; i++) {
      if (memcmp(raw + i, tx, txLen) == 0) {
        offset = i + txLen;
        break;
      }
    }
  }

  while (offset < rawLen && (raw[offset] == 0x00 || raw[offset] == 0xFF)) {
    offset++;
  }

  size_t outLen = 0;
  for (size_t i = offset; i < rawLen && outLen < maxRx; i++) {
    rx[outLen++] = raw[i];
  }
  digitalWrite(LED_PIN, LOW);
  return outLen;
}

uint32_t getTimeout(const uint8_t* tx, size_t len) {
  if (len >= 5 && (tx[0] == 0x7E || tx[0] == 0x7C) && tx[3] == 0x04 && tx[4] == 0xFF) return 3000;
  if (len >= 16) return 800;
  return 250;
}

void onWsEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    const char* reqUrl = payload ? (const char*)payload : "";
    if (!hasValidWsKey(reqUrl)) {
      wsServer.sendTXT(num, "{\\"ok\\":false,\\"error\\":\\"INVALID_KEY\\"}\\n");
      wsServer.disconnect(num);
      return;
    }
    wsServer.sendTXT(num, "{\\"ok\\":true,\\"mode\\":\\"BRIDGE\\",\\"baud\\":${cfg.klineBaud}}\\n");
    return;
  }

  if (type == WStype_TEXT) {
    String cmd;
    for (size_t i = 0; i < length; i++) cmd += (char)payload[i];
    cmd.trim();

    if (cmd.equalsIgnoreCase("PING")) {
      wsServer.sendTXT(num, "{\\"ok\\":true,\\"mode\\":\\"BRIDGE\\",\\"baud\\":${cfg.klineBaud}}\\n");
    } else if (cmd.equalsIgnoreCase("WAKE") || cmd.equalsIgnoreCase("PULSE")) {
      klineWakePulse();
      wsServer.sendTXT(num, "{\\"ok\\":true,\\"wake\\":\\"DONE\\"}\\n");
    }
  } else if (type == WStype_BIN && length > 0) {
    // สะพานแท้: รับไบต์จากแอป -> ส่งออก K-Line -> ตัด Echo -> ส่งไบต์ตอบกลับทันที
    uint8_t rx[256];
    size_t n = klineBridgeXfer(payload, length, rx, sizeof(rx), getTimeout(payload, length));
    if (n > 0) {
      wsServer.sendBIN(num, rx, n);
    }
  }
}

const char INDEX_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${ssidHtml} K-Line Bridge</title>
<style>
*{box-sizing:border-box;font-family:-apple-system,sans-serif}
body{margin:0;padding:16px;background:#070d0a;color:#e6f4ee}
.card{background:#0d1712;border:1px solid #1e3a2c;border-radius:14px;padding:14px;margin-bottom:12px}
h2{margin:0 0 8px;font-size:16px;color:#34d399}
.st{padding:8px 10px;border-radius:10px;font-size:13px;font-weight:700;text-align:center;background:#1a1f1c;margin-bottom:10px}
.ok{background:#064e3b;color:#6ee7b7;border:1px solid #10b981}
.err{background:#450a0a;color:#fca5a5;border:1px solid #ef4444}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
button,input{padding:11px 12px;border-radius:10px;border:1px solid #244034;font-size:14px}
input{flex:1;min-width:140px;background:#050a08;color:#fff;font-family:monospace}
button{background:#10b981;color:#03120c;font-weight:700;border:none;flex:1;min-height:44px}
button.b{background:#0ea5e9;color:#031118}
button.r{background:#ef4444;color:#fff}
button:disabled{opacity:.45}
pre{background:#030705;border:1px solid #1c3329;border-radius:10px;padding:10px;height:180px;overflow:auto;font-size:12px;color:#6ee7b7;margin:0;white-space:pre-wrap;word-break:break-all}
</style></head><body>
<div class="card">
<h2>${ssidHtml} K-Line Bridge (WS:81)${authNoteHtml}</h2>
<div id="st" class="st err">ยังไม่เชื่อมต่อ</div>
<div class="row">
<button id="bc" onclick="tog()">เชื่อมต่อ WS:81</button>
<button class="b" id="bp" onclick="snd('PING')" disabled>PING</button>
<button class="b" id="bw" onclick="snd('WAKE')" disabled>WAKE</button>
</div>
<div class="row">
<input id="hx" placeholder="HEX เช่น 72 05 00 F0 99">
<button id="bs" onclick="sndHex()" disabled>ส่ง HEX</button>
</div>
</div>
<div class="card" style="font-size:12px;line-height:1.55;color:#a7f3d0">
<b style="color:#34d399">วิธีทดสอบสะพานรับ-ส่ง (iPhone / Android):</b><br>
${wifiGuideLine}<br>
2) ถ้า iPhone เด้งถามสิทธิ์เครือข่ายภายใน ให้กด <b>อนุญาต (Allow)</b><br>
3) กด <b>เชื่อมต่อ WS:81</b> → <b>PING</b> → <b>WAKE</b> (LED ขา 2 กะพริบ = พร้อมรับ-ส่ง ${cfg.klineBaud} bps)
</div>
<div class="card"><pre id="log"></pre></div>
<script>
var ws=null;
function lg(t){var e=document.getElementById('log');e.textContent+=t+'\\n';e.scrollTop=e.scrollHeight;}
function setSt(on,txt){var s=document.getElementById('st');s.className='st '+(on?'ok':'err');s.textContent=txt;
document.getElementById('bc').textContent=on?'ตัดการเชื่อมต่อ':'เชื่อมต่อ WS:81';
document.getElementById('bc').className=on?'r':'';
['bp','bw','bs'].forEach(function(id){document.getElementById(id).disabled=!on;});}
function tog(){
if(ws&&ws.readyState===1){ws.close();return;}
var host=location.hostname||'${apIpHtml}';
var url='ws://'+host+':81${keyQueryJs}';
lg('Connecting '+url);
ws=new WebSocket(url);ws.binaryType='arraybuffer';
ws.onopen=function(){setSt(true,'เชื่อมต่อสำเร็จ: '+url);lg('OPEN OK');};
ws.onerror=function(){lg('WS ERROR (เช็ค Local Network / ปิด 4G-5G ชั่วคราว)');};
ws.onclose=function(){setSt(false,'ตัดการเชื่อมต่อแล้ว');lg('CLOSED');};
ws.onmessage=function(ev){
if(typeof ev.data==='string'){lg('RX TXT: '+ev.data.trim());return;}
var a=new Uint8Array(ev.data),h=[];for(var i=0;i<a.length;i++)h.push(('0'+a[i].toString(16)).slice(-2).toUpperCase());
lg('RX HEX ('+a.length+'B): '+h.join(' '));
};}
function snd(c){if(!ws||ws.readyState!==1)return;ws.send(c);lg('TX TXT: '+c);}
function sndHex(){
if(!ws||ws.readyState!==1)return;
var parts=document.getElementById('hx').value.trim().split(/[\\s,]+/).filter(Boolean);
if(!parts.length)return;
var buf=new Uint8Array(parts.length);
for(var i=0;i<parts.length;i++)buf[i]=parseInt(parts[i],16)&255;
ws.send(buf.buffer);lg('TX HEX ('+buf.length+'B): '+parts.join(' ').toUpperCase());
}
</script></body></html>)rawliteral";

void handleRoot() {
  httpServer.send_P(200, "text/html; charset=utf-8", INDEX_HTML);
}

void handleStatus() {
  httpServer.sendHeader("Access-Control-Allow-Origin", "*");
  if (strlen(BOARD_KEY) > 0 && (!httpServer.hasArg("key") || httpServer.arg("key") != BOARD_KEY)) {
    httpServer.send(403, "application/json", "{\\"ok\\":false,\\"error\\":\\"INVALID_KEY\\"}");
    return;
  }
  httpServer.send(200, "application/json", "{\\"ok\\":true,\\"mode\\":\\"KLINE_BRIDGE\\",\\"baud\\":${cfg.klineBaud}}");
}

void setup() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  KLine.begin(KLINE_BAUD, SERIAL_8N1, KLINE_RX_PIN, KLINE_TX_PIN);
  flushKlineRx();

  WiFi.mode(WIFI_AP);
${wifiSetupLine}

  httpServer.on("/", HTTP_GET, handleRoot);
  httpServer.on("/status", HTTP_GET, handleStatus);
  httpServer.on("/telemetry", HTTP_GET, handleStatus);
  httpServer.begin();

  wsServer.begin();
  wsServer.onEvent(onWsEvent);

  for (int i = 0; i < 2; i++) {
    digitalWrite(LED_PIN, HIGH);
    delay(80);
    digitalWrite(LED_PIN, LOW);
    delay(80);
  }
}

void loop() {
  httpServer.handleClient();
  wsServer.loop();
  yield();
}
`;
}

export const ESP32_KLINE_BRIDGE_SKETCH = buildEsp32BridgeSketch(
  DEFAULT_ESP32_WIFI_CONFIG
);

export const ESP32_BLE_BRIDGE_SKETCH = `#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

#define BLE_NAME     "BWJ-FLASH-BLE"
#define SERVICE_UUID "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHAR_RX_UUID "6E400002-B5A3-F393-E0A9-E50E24DCCA9E" // แอป -> ESP32
#define CHAR_TX_UUID "6E400003-B5A3-F393-E0A9-E50E24DCCA9E" // ESP32 -> แอป

const int KLINE_RX = 16;
const int KLINE_TX = 17;
const int LED_PIN  = 2;
const uint32_t KLINE_BAUD = 10400;

HardwareSerial KLine(2);
BLECharacteristic* pTxChar = nullptr;
volatile bool connected = false;
bool wasConnected = false;
volatile uint16_t mtuPayload = 20;
volatile uint8_t cmdFlag = 0; // 1=PING, 2=WAKE

// คิวพักข้อมูล BLE -> K-Line (กันไบต์หล่นตอนอัดกล่อง)
#define RXQ_SIZE 2048
uint8_t rxQ[RXQ_SIZE];
volatile size_t qHead = 0, qTail = 0;
portMUX_TYPE qMux = portMUX_INITIALIZER_UNLOCKED;

// พักข้อมูล K-Line -> BLE
uint8_t txBuf[256];
size_t txLen = 0;
unsigned long lastRxMs = 0;
unsigned long busyUntilMs = 0;

void clearQueues() {
  portENTER_CRITICAL(&qMux);
  qHead = qTail = 0;
  portEXIT_CRITICAL(&qMux);
  txLen = 0;
}

// เช็กเฉพาะคำสั่งสั้นๆ (4-7 ไบต์) ไม่ยุ่งกับเฟรม K-Line ดิบ
bool isCmd(const uint8_t* d, size_t n, const char* s) {
  while (n > 0 && (d[n - 1] == '\\r' || d[n - 1] == '\\n' || d[n - 1] == ' ')) n--;
  size_t sn = strlen(s);
  if (n != sn) return false;
  for (size_t i = 0; i < sn; i++) {
    char c = (char)d[i];
    if (c >= 'a' && c <= 'z') c -= 32;
    if (c != s[i]) return false;
  }
  return true;
}

void sendText(const char* txt) {
  if (!connected || !pTxChar) return;
  pTxChar->setValue((uint8_t*)txt, strlen(txt));
  pTxChar->notify();
}

void sendBytes(const uint8_t* d, size_t len) {
  if (!connected || !pTxChar || len == 0) return;
  uint16_t chunk = mtuPayload < 20 ? 20 : (mtuPayload > 240 ? 240 : mtuPayload);
  for (size_t i = 0; i < len && connected; ) {
    size_t n = (len - i > chunk) ? chunk : (len - i);
    pTxChar->setValue((uint8_t*)(d + i), n);
    pTxChar->notify();
    i += n;
    if (i < len) delay(4);
  }
}

// ปลุกสาย K-Line (Fast Init: LOW 75ms / HIGH 130ms)
void wakePulse() {
  clearQueues();
  busyUntilMs = millis() + 260;
  KLine.end();
  pinMode(KLINE_TX, OUTPUT);
  digitalWrite(KLINE_TX, LOW);
  delay(75);
  digitalWrite(KLINE_TX, HIGH);
  delay(130);
  KLine.begin(KLINE_BAUD, SERIAL_8N1, KLINE_RX, KLINE_TX);
  while (KLine.available()) (void)KLine.read();
}

class SrvCb : public BLEServerCallbacks {
  void onConnect(BLEServer* s) {
    connected = true;
    mtuPayload = 20;
    cmdFlag = 0;
    clearQueues();
  }
  void onDisconnect(BLEServer* s) {
    connected = false;
    mtuPayload = 20;
    cmdFlag = 0;
    clearQueues();
  }
  void onMtuChanged(BLEServer* s, esp_ble_gatts_cb_param_t* param) {
    if (param->mtu.mtu > 3) {
      uint16_t p = param->mtu.mtu - 3;
      mtuPayload = p < 20 ? 20 : (p > 240 ? 240 : p);
    }
  }
};

class RxCb : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* c) {
    uint8_t* d = c->getData();
    size_t n = c->getLength();
    if (!d || n == 0) return;

    if (n >= 4 && n <= 7) {
      if (isCmd(d, n, "PING")) { cmdFlag = 1; return; }
      if (isCmd(d, n, "WAKE") || isCmd(d, n, "PULSE")) { cmdFlag = 2; return; }
    }

    portENTER_CRITICAL(&qMux);
    for (size_t i = 0; i < n; i++) {
      size_t next = (qHead + 1) % RXQ_SIZE;
      if (next != qTail) {
        rxQ[qHead] = d[i];
        qHead = next;
      }
    }
    portEXIT_CRITICAL(&qMux);
  }
};

void setup() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  KLine.begin(KLINE_BAUD, SERIAL_8N1, KLINE_RX, KLINE_TX);
  while (KLine.available()) (void)KLine.read();

  BLEDevice::init(BLE_NAME);
  BLEDevice::setMTU(247);

  BLEServer* srv = BLEDevice::createServer();
  srv->setCallbacks(new SrvCb());

  BLEService* svc = srv->createService(SERVICE_UUID);
  pTxChar = svc->createCharacteristic(CHAR_TX_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  pTxChar->addDescriptor(new BLE2902());

  BLECharacteristic* pRx = svc->createCharacteristic(
    CHAR_RX_UUID,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  pRx->setCallbacks(new RxCb());

  svc->start();

  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  adv->setMinPreferred(0x06);
  adv->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  // กะพริบ 2 ครั้งยืนยันบอร์ดพร้อม
  for (int i = 0; i < 2; i++) {
    digitalWrite(LED_PIN, HIGH); delay(80);
    digitalWrite(LED_PIN, LOW);  delay(80);
  }
}

void loop() {
  // ตัดการเชื่อมต่อแล้วประกาศชื่อ BLE ใหม่อัตโนมัติ
  if (!connected && wasConnected) {
    delay(250);
    BLEDevice::startAdvertising();
    wasConnected = false;
  }
  if (connected && !wasConnected) wasConnected = true;

  // คำสั่งฮาร์ดแวร์ (PING / WAKE)
  uint8_t cmd = cmdFlag;
  if (cmd) {
    cmdFlag = 0;
    if (cmd == 1) {
      char buf[64];
      snprintf(buf, sizeof(buf), "{\\"ok\\":true,\\"mode\\":\\"BRIDGE\\",\\"mtu\\":%u}\\n", (unsigned)mtuPayload);
      sendText(buf);
      busyUntilMs = millis() + 180;
    } else if (cmd == 2) {
      wakePulse();
      sendText("{\\"ok\\":true,\\"wake\\":\\"DONE\\"}\\n");
    }
  }

  // ส่งตรง BLE -> K-Line (ทุกไบต์ไม่แตะต้อง)
  uint8_t out;
  bool has;
  do {
    portENTER_CRITICAL(&qMux);
    has = (qTail != qHead);
    if (has) { out = rxQ[qTail]; qTail = (qTail + 1) % RXQ_SIZE; }
    portEXIT_CRITICAL(&qMux);
    if (has) {
      KLine.write(out);
      busyUntilMs = millis() + 200;
    }
  } while (has);

  // ส่งตรง K-Line -> BLE (เต็มบัฟเฟอร์ก็ส่งทันทีไม่ค้าง)
  while (KLine.available()) {
    txBuf[txLen++] = (uint8_t)KLine.read();
    lastRxMs = millis();
    busyUntilMs = lastRxMs + 200;
    if (txLen >= sizeof(txBuf)) {
      sendBytes(txBuf, txLen);
      txLen = 0;
    }
  }
  if (txLen > 0 && (txLen >= mtuPayload || (millis() - lastRxMs) >= 4)) {
    sendBytes(txBuf, txLen);
    txLen = 0;
  }

  // สถานะไฟ LED ขา D2: ช้า=รอเชื่อม, ติดค้าง=ต่อแล้ว, เร็ว=ข้อมูลวิ่ง
  unsigned long now = millis();
  if (now < busyUntilMs)       digitalWrite(LED_PIN, ((now / 50) % 2) == 0 ? HIGH : LOW);
  else if (connected)          digitalWrite(LED_PIN, HIGH);
  else                         digitalWrite(LED_PIN, ((now % 1000) < 150) ? HIGH : LOW);

  yield();
}
`;
