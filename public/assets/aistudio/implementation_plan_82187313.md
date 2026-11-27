# 8 BWJ.CONNECTSAVE — Satellite Telemetry Vault & Auto-Run Logger

Add top-level Menu **8. BWJ.CONNECTSAVE** (instead of sub-menu 7.1, keeping all existing menu titles 1–7 untouched) as an offline-first satellite run vault that automatically records multi-GNSS distance, speed, elapsed time, and engine telemetry whenever satellite search starts on the **BWJ.CONNECT** dashboard and auto-saves each run into **8 BWJ.CONNECTSAVE** when GPS tracking is paused.

## User Review & Critical Decisions

> [!IMPORTANT] Revised per user feedback: promoted from sub-menu 7.1 to top-level Menu **8 BWJ.CONNECTSAVE**, with zero changes to any existing menu names (1–7, 5.1, 5.2).

- **Confirmed Decision 1 (Menu 8 Naming & Existing Menus Preserved)**: Top-level Menu **8** is named strictly **BWJ.CONNECTSAVE**, and the dashboard cluster remains **BWJ.CONNECT** which auto-saves runs into **8 BWJ.CONNECTSAVE**. All existing menu names (Menus 1 through 7, 5.1, and 5.2) remain completely unchanged.
- **Confirmed Decision 2 (Automatic Capture & Save Lifecycle)**: Tapping the satellite search/start button (**จับดาวเทียม / จับระยะ**) on **BWJ.CONNECT** immediately opens an active recording session; tapping pause GPS (**พัก GPS**) immediately finalizes and auto-saves the run into **8 BWJ.CONNECTSAVE** without interrupting the rider with a naming dialog.
- **Confirmed Decision 3 (Captured Metrics & Visualization)**: Every saved run captures **GPS Distance**, **Top Speed**, **Elapsed Run Time**, a **Speed vs. Time Profile Graph**, plus live engine telemetry companions: **AFR Min / Max / Avg**, **Max RPM**, **Max Coolant Temperature (ECT)**, and satellite lock metadata.
- **Confirmed Decision 4 (Offline Room Persistence)**: All runs persist locally on-device using the existing **Room SQLite database** (schema migration with zero data loss), requiring zero login and working completely offline at tracks or dyno roads.

---

## 1. Overview & Core Concept

- **What It Does**: Bridges the **BWJ.CONNECT** multi-constellation GNSS dashboard cluster with top-level Menu **8 BWJ.CONNECTSAVE**. Whenever a tuner hits Search/Start Satellite on the **BWJ.CONNECT** dashboard, a background session recorder accumulates peak speeds, GPS distance pulses, and live OBD-II/Bench engine readings; pausing GPS writes a verified run record straight to Room inside **8 BWJ.CONNECTSAVE** for inspection, speed-curve charting, and deletion.
- **Target Audience / Persona**: Motorcycle ECU tuners, drag racers, and street riders running live road tests who need one-tap hands-free logging alongside ECU AFR and engine temperature health.
- **Key Value**: Eliminates manual logging steps on the bike while pairing Qstarz-class multi-constellation GNSS distance/Top Speed runs directly with engine AFR leaning/richness bounds and thermal peaks.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Discovery & Navigation**:
   - On the Home screen, the main vertical menu list becomes 8 items (**เมนูหลัก 8 หัวข้อ**), adding Menu **`8`** — **BWJ.CONNECTSAVE** right below Menu 7 (with Menus 1–7 preserving their exact existing titles).
   - Menu card `8` displays the live count of saved satellite runs (plus an active `REC` badge while recording). Users can also tap a quick **8 BWJ.CONNECTSAVE** shortcut pill right on the **BWJ.CONNECT** cluster satellite strip.
2. **Auto-Start Recording Flow (BWJ.CONNECT Dashboard)**:
   - User grants location permission (if not already granted) or taps **จับระยะ** on the **BWJ.CONNECT** cluster.
   - An active recording indicator (`REC • บันทึกเข้า BWJ.CONNECTSAVE`) appears on the GNSS strip alongside live elapsed timer `mm:ss`, current Top Speed, and Min/Max AFR tracking.
3. **Auto-Save Flow on GPS Pause**:
   - User taps **พัก GPS**.
   - If valid time/distance/telemetry samples were captured during the session, the recorder automatically persists the finalized run entry into **8 BWJ.CONNECTSAVE** and triggers a confirmation snackbar showing distance, Top Speed, and duration. (Zero-second empty accidental taps with < 1s and zero motion are safely skipped without clutter.)
4. **Vault & Speed Graph Inspection (Menu 8: BWJ.CONNECTSAVE)**:
   - Displays summary KPIs at the top (Total Saved Runs, Best Top Speed, Longest Distance).
   - Filter/search bar by ECU code or run summary.
   - Run cards displaying:
     - **Primary Strip**: Run timestamp, ECU code badge, **GPS Distance (`m`/`km`)**, **Top Speed (`km/h`)**, and **Elapsed Time (`mm:ss.d`)**.
     - **Speed Profile Graph**: Custom Compose `Canvas` area-line speed curve (`km/h` over session progress) with Top Speed peak marker and grid lines.
     - **Engine Health Companion Grid**: **AFR Min / Max** (or Lambda equivalent respecting global `FuelMixUnit` setting), **Max RPM**, **Max ECT (°C)**, **Max Throttle (TPS%)**, and peak **Satellites Locked** (`GPS • GLONASS • GALILEO • BeiDou • QZSS`).
   - Individual delete icon (`48dp+`) and "Clear All Runs" action with confirmation.

### Visual Identity & Theme

- **Aesthetic Direction**: High-contrast Pit-Lane Motorsport Telemetry Console matching the **BWJ.CONNECT** dark obsidian theme.
- **Color Palette & Tokens**:
  - Background Canvas: `ObsidianVoid` dark pit surface
  - Card Surfaces: `CarbonSurface` & `ElevatedPitSurface` with `PitBorder` hairlines
  - Primary Accents: `TelemetryCyan` (GNSS speed & graph curve), `SignalEmerald` (GPS lock, safe AFR, saved badges), `RacingAmber` (Menu 8 badge, duration & RPM highlights), `RedlineDanger` (live `REC` pulse dot & lean AFR / high ECT alerts)
- **Typography & Hierarchy**: Monospace numerals (`FontFamily.Monospace`) for distances, speeds, AFR min/max, and timers; crisp Thai section titles and `48dp` minimum touch targets on all action controls.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Top-Level Menu 8 (`BWJ.CONNECTSAVE`) vs. Sub-Menu 7.1**
  - *Chosen Approach*: Place **BWJ.CONNECTSAVE** as dedicated top-level Menu **8**, leaving Menus 1–7 (and sub-menus 5.1 / 5.2) completely unchanged.
  - *Why*: Directly honors user instruction to keep all existing menu names intact while giving the satellite telemetry vault top-level visibility alongside Menu 1–7.
- **Decision 2: Auto-Save Directly on Pause vs. Confirmation Dialog**
  - *Chosen Approach*: Start recording automatically on satellite search/start and save immediately to **8 BWJ.CONNECTSAVE** on GPS pause without a blocking modal.
  - *Why*: Zero-friction capture while riding or tuning on the street.
- **Decision 3: Speed Profile Serialization Strategy in Room**
  - *Chosen Approach*: Store downsampled speed timeline samples (capped at ~120 evenly spaced points per run) as a compact numeric string column inside the run session entity alongside precomputed aggregates (`topSpeedKmh`, `minAfr`, `maxAfr`, `maxRpm`, `maxEctC`).
  - *Why*: Avoids multi-table join overhead for fast scrollable lists while rendering smooth speed graphs per run immediately offline.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```text
┌──────────────────────────────────────────────────────────────────────┐
│                        UI Layer (Jetpack Compose)                    │
│                                                                      │
│  ┌──────────────────────┐   ┌─────────────────┐   ┌───────────────┐  │
│  │ BWJ.CONNECT Cluster  │   │  Home Menu 8    │   │ Menu 8 Screen │  │
│  │ (Search / Pause GPS) │   │BWJ.CONNECTSAVE  │   │ (Runs + Chart)│  │
│  └──────────┬───────────┘   └────────┬────────┘   └───────┬───────┘  │
└─────────────┼────────────────────────┼────────────────────┼──────────┘
              │ callbacks              │ navigate           │ state
              ▼                        ▼                    ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       RemapViewModel (StateFlow)                     │
│  • Active Session Accumulator (Start time, Min/Max AFR, Max RPM/ECT, │
│    Top Speed, Distance, Speed Timeline Points, Sat Count)            │
│  • Triggers: startSearch -> beginRun(), pauseGPS -> saveToMenu8()    │
└───────────────────┬─────────────────────────────┬────────────────────┘
                    │                             │
                    ▼                             ▼
┌───────────────────────────────────┐ ┌────────────────────────────────┐
│   GnssSatelliteTracker (Platform) │ │   RemapRepository (Data)       │
│   • LocationManager + GnssStatus  │ │   • Flow<List<BwjRunEntity>>   │
│   • GPS/GLONASS/Galileo/BDS/QZSS  │ │   • save / delete / clear runs │
└───────────────────────────────────┘ └───────────────┬────────────────┘
                                                      │
                                                      ▼
                                      ┌────────────────────────────────┐
                                      │ RemapDatabase (Room v7 -> v8)  │
                                      │  • Migration(7, 8) adds table  │
                                      │    `bwj_satellite_runs`        │
                                      └────────────────────────────────┘
```

### Data Model & State Mapping

- **New Room Table (`bwj_satellite_runs`, DB version 7 → 8 via safe `MIGRATION_7_8`)**:
  - `id` (Auto-generated `Long` primary key)
  - `ecuCode` (`String`: active target/connected ECU code)
  - `startedAtMillis` (`Long`), `endedAtMillis` (`Long`), `durationMillis` (`Long`)
  - `distanceMeters` (`Double`)
  - `topSpeedKmh` (`Float`), `avgSpeedKmh` (`Float`)
  - `minAfr` (`Float?`), `maxAfr` (`Float?`), `avgAfr` (`Float?`)
  - `maxRpm` (`Int`), `maxEctC` (`Float?`), `maxTpsPct` (`Float?`)
  - `maxSatellitesUsed` (`Int`), `constellations` (`String`)
  - `speedTimelineCsv` (`String` — sampled `speedKmh` points for the run graph)
- **Active Recorder State (`BwjActiveRunState`)** in ViewModel UI state:
  - Tracks live `isRecording`, `startedAtMillis`, live elapsed seconds, running `topSpeedKmh`, running `minAfr` / `maxAfr`, `maxRpm`, `maxEctC`, and sampled speed points on every telemetry/GNSS tick.
- **Lifecycle Wiring**:
  1. Location permission granted or **จับระยะ** tapped on **BWJ.CONNECT** → `startTracking()` + automatically initialize/activate `BwjActiveRunState`.
  2. Each GNSS & live telemetry update feeds running min/max bounds and speed samples while `isRecording == true`.
  3. **พัก GPS** tapped → `pauseTracking()` + finalize `BwjActiveRunState` → `repository.saveBwjSatelliteRun(...)` into **8 BWJ.CONNECTSAVE** (Room) → clear active buffer and show confirmation banner.

### Verification Plan

- Add Robolectric unit tests verifying:
  - Route constant `Routes.BWJ_CONNECT_SAVE` registration and Menu 1–7 title preservation
  - Room `MIGRATION_7_8` creation and DAO insert/observe/delete operations for `bwj_satellite_runs`
  - Auto-recording initialization on GNSS search start, accumulation of min/max AFR, max RPM, max ECT, Top Speed, speed samples, and automatic Room persistence into **BWJ.CONNECTSAVE** when pausing GPS tracking.
- Run full compilation check and `testDebugUnitTest` suite cleanly.
