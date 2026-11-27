import {
  BwjSatelliteRun,
  DtcFaultCode,
  EcuProfile,
  MapTableData,
  SensorDisableFlags,
  TuneFileItem,
} from '../types/remap';

export interface HondaModelFamilyDef {
  id: string;
  label: string;
}

export const HONDA_MODEL_FAMILIES: HondaModelFamilyDef[] = [
  { id: 'WAVE_110', label: 'Wave 110i' },
  { id: 'WAVE_125', label: 'Wave 125i' },
  { id: 'LEAD_125', label: 'Lead 125' },
  { id: 'GIORNO_125', label: 'Giorno+ 125' },
  { id: 'CLICK_125', label: 'Click 125i' },
  { id: 'CLICK_150', label: 'Click 150i' },
  { id: 'CLICK_160', label: 'Click 160' },
  { id: 'PCX_150', label: 'PCX 150' },
  { id: 'PCX_160', label: 'PCX 160' },
];

export interface HondaPerYearSpecSeed {
  familyId: string;
  code: string;
  partNumber: string;
  year: number;
  ccLabel: '110cc' | '125cc' | '150cc' | '160cc';
  seriesName: string;
  manufacturer: 'Keihin PGM-FI' | 'Shindengen PGM-FI' | 'Shindengen eSP+';
  flashProtocol: string;
  lockKeyHex: string;
  stockRevLimitRpm: number;
  revLimitRpm: number;
  romSizeBytes: 49152 | 57344 | 65536 | 262144 | 524288;
  mapBaseAddress: number;
  isShindengen?: boolean;
}

export const HONDA_PER_YEAR_CATALOG: HondaPerYearSpecSeed[] = [
  // ---- เวฟ 110i (Wave 110i · แยกทีละปี 2014–2026 และแยกรหัสทุกกล่อง) ----
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-KWW-643', partNumber: '38770-KWW-643', year: 2014, ccLabel: '110cc', seriesName: 'Wave 110i', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B2-14-64-03', stockRevLimitRpm: 8800, revLimitRpm: 10200, romSizeBytes: 49152, mapBaseAddress: 0x4200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-KWW-645', partNumber: '38770-KWW-645', year: 2015, ccLabel: '110cc', seriesName: 'Wave 110i', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B2-15-64-05', stockRevLimitRpm: 8800, revLimitRpm: 10200, romSizeBytes: 57344, mapBaseAddress: 0x0200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-KWW-B21', partNumber: '38770-KWW-B21', year: 2016, ccLabel: '110cc', seriesName: 'Wave 110i', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B2-16-B2-01', stockRevLimitRpm: 8800, revLimitRpm: 10200, romSizeBytes: 57344, mapBaseAddress: 0x0200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-KWW-B22', partNumber: '38770-KWW-B22', year: 2017, ccLabel: '110cc', seriesName: 'Wave 110i', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B2-17-B2-02', stockRevLimitRpm: 8800, revLimitRpm: 10200, romSizeBytes: 57344, mapBaseAddress: 0x0200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-KWW-B23', partNumber: '38770-KWW-B23', year: 2018, ccLabel: '110cc', seriesName: 'Wave 110i', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B2-18-B2-03', stockRevLimitRpm: 8800, revLimitRpm: 10200, romSizeBytes: 57344, mapBaseAddress: 0x0200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K58-TC1', partNumber: '38770-K58-TC1', year: 2019, ccLabel: '110cc', seriesName: 'Wave 110i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B5-19-TC-01', stockRevLimitRpm: 8900, revLimitRpm: 10300, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K58-TC2', partNumber: '38770-K58-TC2', year: 2020, ccLabel: '110cc', seriesName: 'Wave 110i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B5-20-TC-02', stockRevLimitRpm: 8900, revLimitRpm: 10300, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K1M-T01', partNumber: '38770-K1M-T01', year: 2021, ccLabel: '110cc', seriesName: 'Wave 110i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B9-21-T0-01', stockRevLimitRpm: 9000, revLimitRpm: 10400, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K1M-T02', partNumber: '38770-K1M-T02', year: 2022, ccLabel: '110cc', seriesName: 'Wave 110i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B9-22-T0-02', stockRevLimitRpm: 9000, revLimitRpm: 10400, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K1M-T11', partNumber: '38770-K1M-T11', year: 2023, ccLabel: '110cc', seriesName: 'Wave 110i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B9-23-T1-01', stockRevLimitRpm: 9000, revLimitRpm: 10400, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K1M-T12', partNumber: '38770-K1M-T12', year: 2024, ccLabel: '110cc', seriesName: 'Wave 110i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B9-24-T1-02', stockRevLimitRpm: 9000, revLimitRpm: 10400, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K1M-T21', partNumber: '38770-K1M-T21', year: 2025, ccLabel: '110cc', seriesName: 'Wave 110i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B9-25-T2-01', stockRevLimitRpm: 9000, revLimitRpm: 10400, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_110', code: 'KEIHIN-38770-K1M-T22', partNumber: '38770-K1M-T22', year: 2026, ccLabel: '110cc', seriesName: 'Wave 110i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'B9-26-T2-02', stockRevLimitRpm: 9000, revLimitRpm: 10400, romSizeBytes: 65536, mapBaseAddress: 0x8200 },

  // ---- เวฟ 125i (Wave 125i · แยกทีละปี 2014–2026 และแยกรหัสทุกกล่อง) ----
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-KYZ-901', partNumber: '38770-KYZ-901', year: 2014, ccLabel: '125cc', seriesName: 'Wave 125i ปลาวาฬ', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A1-14-90-01', stockRevLimitRpm: 9000, revLimitRpm: 10500, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-KYZ-902', partNumber: '38770-KYZ-902', year: 2015, ccLabel: '125cc', seriesName: 'Wave 125i ปลาวาฬ', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A1-15-90-02', stockRevLimitRpm: 9000, revLimitRpm: 10500, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-KYZ-T01', partNumber: '38770-KYZ-T01', year: 2016, ccLabel: '125cc', seriesName: 'Wave 125i ปลาวาฬ', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A1-16-T0-01', stockRevLimitRpm: 9000, revLimitRpm: 10500, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-KYZ-T02', partNumber: '38770-KYZ-T02', year: 2017, ccLabel: '125cc', seriesName: 'Wave 125i ปลาวาฬ', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A1-17-T0-02', stockRevLimitRpm: 9000, revLimitRpm: 10500, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K73-T61', partNumber: '38770-K73-T61', year: 2018, ccLabel: '125cc', seriesName: 'Wave 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A4-18-T6-01', stockRevLimitRpm: 9100, revLimitRpm: 10600, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K73-T62', partNumber: '38770-K73-T62', year: 2019, ccLabel: '125cc', seriesName: 'Wave 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A4-19-T6-02', stockRevLimitRpm: 9100, revLimitRpm: 10600, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K73-TA1', partNumber: '38770-K73-TA1', year: 2020, ccLabel: '125cc', seriesName: 'Wave 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A4-20-TA-01', stockRevLimitRpm: 9100, revLimitRpm: 10600, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K73-TA2', partNumber: '38770-K73-TA2', year: 2021, ccLabel: '125cc', seriesName: 'Wave 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A4-21-TA-02', stockRevLimitRpm: 9100, revLimitRpm: 10600, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K73-TE1', partNumber: '38770-K73-TE1', year: 2022, ccLabel: '125cc', seriesName: 'Wave 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A4-22-TE-01', stockRevLimitRpm: 9100, revLimitRpm: 10600, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K2P-T01', partNumber: '38770-K2P-T01', year: 2023, ccLabel: '125cc', seriesName: 'Wave 125i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A7-23-T0-01', stockRevLimitRpm: 9200, revLimitRpm: 10800, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K2P-T02', partNumber: '38770-K2P-T02', year: 2024, ccLabel: '125cc', seriesName: 'Wave 125i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A7-24-T0-02', stockRevLimitRpm: 9200, revLimitRpm: 10800, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K2P-T11', partNumber: '38770-K2P-T11', year: 2025, ccLabel: '125cc', seriesName: 'Wave 125i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A7-25-T1-01', stockRevLimitRpm: 9200, revLimitRpm: 10800, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'WAVE_125', code: 'KEIHIN-38770-K2P-T12', partNumber: '38770-K2P-T12', year: 2026, ccLabel: '125cc', seriesName: 'Wave 125i ใหม่', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'A7-26-T1-02', stockRevLimitRpm: 9200, revLimitRpm: 10800, romSizeBytes: 65536, mapBaseAddress: 0x8200 },

  // ---- ออโต้ · หลีด 125 (Lead 125 · ปี 2014 และ 2023–2026) ----
  { familyId: 'LEAD_125', code: 'SHINDENGEN-30400-K12-901', partNumber: '30400-K12-901', year: 2014, ccLabel: '125cc', seriesName: 'Lead 125 2V', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'D1-14-90-01', stockRevLimitRpm: 9000, revLimitRpm: 10000, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'LEAD_125', code: 'SHINDENGEN-30400-K2T-T02', partNumber: '30400-K2T-T02', year: 2023, ccLabel: '125cc', seriesName: 'Lead 125 4V eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'D4-23-T0-02', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'LEAD_125', code: 'SHINDENGEN-30400-K2T-T11', partNumber: '30400-K2T-T11', year: 2024, ccLabel: '125cc', seriesName: 'Lead 125 4V eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'D4-24-T1-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'LEAD_125', code: 'SHINDENGEN-30400-K2T-T12', partNumber: '30400-K2T-T12', year: 2025, ccLabel: '125cc', seriesName: 'Lead 125 4V eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'D4-25-T1-02', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'LEAD_125', code: 'SHINDENGEN-30400-K2T-T21', partNumber: '30400-K2T-T21', year: 2026, ccLabel: '125cc', seriesName: 'Lead 125 4V eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'D4-26-T2-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },

  // ---- ออโต้ · จีออโน่+ 125 (Giorno+ 125 · แยกทีละปี 2023–2026 และแยกรหัสทุกกล่อง) ----
  { familyId: 'GIORNO_125', code: 'SHINDENGEN-30400-K3M-T01', partNumber: '30400-K3M-T01', year: 2023, ccLabel: '125cc', seriesName: 'Giorno+ 125 eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'E8-23-T0-01', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'GIORNO_125', code: 'SHINDENGEN-30400-K3M-T02', partNumber: '30400-K3M-T02', year: 2024, ccLabel: '125cc', seriesName: 'Giorno+ 125 eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'E8-24-T0-02', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'GIORNO_125', code: 'SHINDENGEN-30400-K3M-T11', partNumber: '30400-K3M-T11', year: 2025, ccLabel: '125cc', seriesName: 'Giorno+ 125 eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'E8-25-T1-01', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'GIORNO_125', code: 'SHINDENGEN-30400-K3M-T12', partNumber: '30400-K3M-T12', year: 2026, ccLabel: '125cc', seriesName: 'Giorno+ 125 eSP+', manufacturer: 'Shindengen eSP+', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'E8-26-T1-02', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },

  // ---- ออโต้ · คลิก 125i (Click 125i · แยกจาก 150i/160 แยกทีละปี 2014–2024) ----
  { familyId: 'CLICK_125', code: 'KEIHIN-38770-KZR-601', partNumber: '38770-KZR-601', year: 2014, ccLabel: '125cc', seriesName: 'Click 125i ไฟเดี่ยว', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: '71-14-60-01', stockRevLimitRpm: 9000, revLimitRpm: 10100, romSizeBytes: 57344, mapBaseAddress: 0x0200 },
  { familyId: 'CLICK_125', code: 'KEIHIN-38770-K60-T01', partNumber: '38770-K60-T01', year: 2015, ccLabel: '125cc', seriesName: 'Click 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: '74-15-T0-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_125', code: 'KEIHIN-38770-K60-T02', partNumber: '38770-K60-T02', year: 2016, ccLabel: '125cc', seriesName: 'Click 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: '74-16-T0-02', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_125', code: 'KEIHIN-38770-K60-T61', partNumber: '38770-K60-T61', year: 2017, ccLabel: '125cc', seriesName: 'Click 125i LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: '74-17-T6-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-A71', partNumber: '30400-K59-A71', year: 2018, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-18-A7-01', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-A72', partNumber: '30400-K59-A72', year: 2019, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-19-A7-02', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-T01', partNumber: '30400-K59-T01', year: 2020, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-20-T0-01', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-T02', partNumber: '30400-K59-T02', year: 2021, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-21-T0-02', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-T11', partNumber: '30400-K59-T11', year: 2022, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-22-T1-01', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-T12', partNumber: '30400-K59-T12', year: 2023, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-23-T1-02', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_125', code: 'SHINDENGEN-30400-K59-T21', partNumber: '30400-K59-T21', year: 2024, ccLabel: '125cc', seriesName: 'Click 125i LED ใหม่', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '77-24-T2-01', stockRevLimitRpm: 9100, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },

  // ---- ออโต้ · คลิก 150i (Click 150i · แยกจาก 125i/160 แยกทีละปี 2018–2021) ----
  { familyId: 'CLICK_150', code: 'SHINDENGEN-30400-K59-T61', partNumber: '30400-K59-T61', year: 2018, ccLabel: '150cc', seriesName: 'Click 150i LED', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '78-18-T6-01', stockRevLimitRpm: 9200, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_150', code: 'SHINDENGEN-30400-K59-T62', partNumber: '30400-K59-T62', year: 2019, ccLabel: '150cc', seriesName: 'Click 150i LED', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '78-19-T6-02', stockRevLimitRpm: 9200, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_150', code: 'SHINDENGEN-30400-K0S-T01', partNumber: '30400-K0S-T01', year: 2020, ccLabel: '150cc', seriesName: 'Click 150i SmartKey', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '79-20-T0-01', stockRevLimitRpm: 9200, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'CLICK_150', code: 'SHINDENGEN-30400-K0S-T02', partNumber: '30400-K0S-T02', year: 2021, ccLabel: '150cc', seriesName: 'Click 150i SmartKey', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: '79-21-T0-02', stockRevLimitRpm: 9200, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },

  // ---- ออโต้ · คลิก 160 (Click 160 · แยกทีละปี 2022–2026 และแยกรหัสทุกกล่อง) ----
  { familyId: 'CLICK_160', code: 'KEIHIN-30400-K2S-T01', partNumber: '30400-K2S-T01', year: 2022, ccLabel: '160cc', seriesName: 'Click 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: '7A-22-T0-01', stockRevLimitRpm: 9400, revLimitRpm: 10600, romSizeBytes: 262144, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_160', code: 'KEIHIN-30400-K2S-T02', partNumber: '30400-K2S-T02', year: 2023, ccLabel: '160cc', seriesName: 'Click 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: '7A-23-T0-02', stockRevLimitRpm: 9400, revLimitRpm: 10600, romSizeBytes: 262144, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_160', code: 'KEIHIN-30400-K2S-T11', partNumber: '30400-K2S-T11', year: 2024, ccLabel: '160cc', seriesName: 'Click 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: '7A-24-T1-01', stockRevLimitRpm: 9400, revLimitRpm: 10600, romSizeBytes: 524288, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_160', code: 'KEIHIN-30400-K2S-T12', partNumber: '30400-K2S-T12', year: 2025, ccLabel: '160cc', seriesName: 'Click 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: '7A-25-T1-02', stockRevLimitRpm: 9400, revLimitRpm: 10600, romSizeBytes: 524288, mapBaseAddress: 0x8200 },
  { familyId: 'CLICK_160', code: 'KEIHIN-30400-K2S-T21', partNumber: '30400-K2S-T21', year: 2026, ccLabel: '160cc', seriesName: 'Click 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: '7A-26-T2-01', stockRevLimitRpm: 9400, revLimitRpm: 10600, romSizeBytes: 524288, mapBaseAddress: 0x8200 },

  // ---- ออโต้ · พีซีเอ็กซ์ 150 (PCX 150 · แยกจาก 160 แยกทีละปี 2014–2020) ----
  { familyId: 'PCX_150', code: 'KEIHIN-38770-K35-V01', partNumber: '38770-K35-V01', year: 2014, ccLabel: '150cc', seriesName: 'PCX 150 LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'C1-14-V0-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_150', code: 'KEIHIN-38770-K35-V02', partNumber: '38770-K35-V02', year: 2015, ccLabel: '150cc', seriesName: 'PCX 150 LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'C1-15-V0-02', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_150', code: 'KEIHIN-38770-K36-T01', partNumber: '38770-K36-T01', year: 2016, ccLabel: '150cc', seriesName: 'PCX 150 LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'C1-16-T0-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_150', code: 'KEIHIN-38770-K36-H81', partNumber: '38770-K36-H81', year: 2017, ccLabel: '150cc', seriesName: 'PCX 150 LED', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line ISO-9141 OTG', lockKeyHex: 'C1-17-H8-01', stockRevLimitRpm: 9100, revLimitRpm: 10200, romSizeBytes: 65536, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_150', code: 'SHINDENGEN-30400-K97-T01', partNumber: '30400-K97-T01', year: 2018, ccLabel: '150cc', seriesName: 'PCX 150 SmartKey', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'C2-18-T0-01', stockRevLimitRpm: 9200, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'PCX_150', code: 'SHINDENGEN-30400-K97-T02', partNumber: '30400-K97-T02', year: 2019, ccLabel: '150cc', seriesName: 'PCX 150 SmartKey', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'C2-19-T0-02', stockRevLimitRpm: 9200, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },
  { familyId: 'PCX_150', code: 'SHINDENGEN-30400-K97-T11', partNumber: '30400-K97-T11', year: 2020, ccLabel: '150cc', seriesName: 'PCX 150 SmartKey', manufacturer: 'Shindengen PGM-FI', flashProtocol: 'K-Line ISO-14230 OTG', lockKeyHex: 'C2-20-T1-01', stockRevLimitRpm: 9200, revLimitRpm: 10300, romSizeBytes: 262144, mapBaseAddress: 0x12000, isShindengen: true },

  // ---- ออโต้ · พีซีเอ็กซ์ 160 (PCX 160 · แยกทีละปี 2021–2026 และแยกรหัสทุกกล่อง) ----
  { familyId: 'PCX_160', code: 'KEIHIN-38770-K1Z-J11', partNumber: '38770-K1Z-J11', year: 2021, ccLabel: '160cc', seriesName: 'PCX 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: 'C3-21-J1-01', stockRevLimitRpm: 9400, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_160', code: 'KEIHIN-38770-K1Z-T01', partNumber: '38770-K1Z-T01', year: 2022, ccLabel: '160cc', seriesName: 'PCX 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: 'C3-22-T0-01', stockRevLimitRpm: 9400, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_160', code: 'KEIHIN-38770-K1Z-T02', partNumber: '38770-K1Z-T02', year: 2023, ccLabel: '160cc', seriesName: 'PCX 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: 'C3-23-T0-02', stockRevLimitRpm: 9400, revLimitRpm: 10400, romSizeBytes: 262144, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_160', code: 'KEIHIN-38770-K1Z-T11', partNumber: '38770-K1Z-T11', year: 2024, ccLabel: '160cc', seriesName: 'PCX 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: 'C3-24-T1-01', stockRevLimitRpm: 9400, revLimitRpm: 10400, romSizeBytes: 524288, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_160', code: 'KEIHIN-38770-K1Z-T21', partNumber: '38770-K1Z-T21', year: 2025, ccLabel: '160cc', seriesName: 'PCX 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: 'C3-25-T2-01', stockRevLimitRpm: 9400, revLimitRpm: 10400, romSizeBytes: 524288, mapBaseAddress: 0x8200 },
  { familyId: 'PCX_160', code: 'KEIHIN-38770-K1Z-T22', partNumber: '38770-K1Z-T22', year: 2026, ccLabel: '160cc', seriesName: 'PCX 160 eSP+', manufacturer: 'Keihin PGM-FI', flashProtocol: 'K-Line / CAN OTG', lockKeyHex: 'C3-26-T2-02', stockRevLimitRpm: 9400, revLimitRpm: 10400, romSizeBytes: 524288, mapBaseAddress: 0x8200 },
];

export function getHondaFamilyFromCode(ecuCode: string): string {
  const exact = HONDA_PER_YEAR_CATALOG.find((item) => item.code === ecuCode);
  if (exact) return exact.familyId;
  if (ecuCode.includes('KWW') || ecuCode.includes('K58') || ecuCode.includes('K1M')) return 'WAVE_110';
  if (ecuCode.includes('KYZ') || ecuCode.includes('K73') || ecuCode.includes('K2P')) return 'WAVE_125';
  if (ecuCode.includes('K12') || ecuCode.includes('K2T')) return 'LEAD_125';
  if (ecuCode.includes('K3M')) return 'GIORNO_125';
  if (ecuCode.includes('KZR') || ecuCode.includes('K60')) return 'CLICK_125';
  if (ecuCode.includes('K0S') || ecuCode.includes('K59-T6')) return 'CLICK_150';
  if (ecuCode.includes('K59')) return 'CLICK_125';
  if (ecuCode.includes('K2S')) return 'CLICK_160';
  if (ecuCode.includes('K35') || ecuCode.includes('K36') || ecuCode.includes('K97')) return 'PCX_150';
  if (ecuCode.includes('K1Z')) return 'PCX_160';
  return 'WAVE_125';
}

export const INITIAL_ECU_PROFILES: EcuProfile[] = HONDA_PER_YEAR_CATALOG.map((item) => ({
  code: item.code,
  modelName: `${item.seriesName} ปี ${item.year} (${item.ccLabel} · ${item.partNumber})`,
  manufacturer: item.manufacturer,
  flashProtocol: item.flashProtocol,
  flashCount: 0,
  isLocked: false,
  lockKeyHex: item.lockKeyHex,
  revLimitRpm: item.revLimitRpm,
  stockRevLimitRpm: item.stockRevLimitRpm,
}));

export const INITIAL_TUNE_FILES: TuneFileItem[] = [];

export const INITIAL_DTC_CODES: DtcFaultCode[] = [
  {
    code: 'P0131',
    descriptionTh: 'แรงดันเซ็นเซอร์ออกซิเจน (O2 Sensor) ต่ำกว่าเกณฑ์',
    descriptionEn: 'O2 Sensor Circuit Low Voltage (Bank 1 Sensor 1)',
    severity: 'MEDIUM',
    freezeRpm: 4250,
    freezeEctC: 86,
    freezeBatteryV: 13.8,
    isPending: false,
  },
  {
    code: 'P0118',
    descriptionTh: 'สัญญาณเซ็นเซอร์อุณหภูมิน้ำหล่อเย็น (ECT) สูงผิดปกติ',
    descriptionEn: 'Engine Coolant Temperature Circuit High Input',
    severity: 'HIGH',
    freezeRpm: 1650,
    freezeEctC: 108,
    freezeBatteryV: 13.4,
    isPending: true,
  },
];

export const INITIAL_DTC_CODES_BY_MODEL: Record<string, DtcFaultCode[]> = Object.fromEntries(
  HONDA_PER_YEAR_CATALOG.map((item) => [item.code, []])
);

export const INITIAL_SENSOR_FLAGS: SensorDisableFlags = {
  o2SensorOff: false,
  evapPurgeOff: true,
  egrValveOff: false,
  immobilizerBypass: false,
  bankAngleOff: false,
  fanTempOnC: 94,
  idleTargetRpm: 1550,
  quickShifterCutMs: 60,
};

export function getDefaultSensorFlagsForCode(code: string): SensorDisableFlags {
  const family = getHondaFamilyFromCode(code);
  if (family === 'WAVE_110') {
    return { ...INITIAL_SENSOR_FLAGS, o2SensorOff: true, fanTempOnC: 96, idleTargetRpm: 1450, quickShifterCutMs: 65 };
  }
  if (family === 'WAVE_125') {
    return { ...INITIAL_SENSOR_FLAGS, o2SensorOff: true, fanTempOnC: 94, idleTargetRpm: 1500, quickShifterCutMs: 60 };
  }
  if (family === 'LEAD_125' || family === 'GIORNO_125') {
    return { ...INITIAL_SENSOR_FLAGS, o2SensorOff: false, fanTempOnC: 93, idleTargetRpm: 1600, quickShifterCutMs: 60 };
  }
  if (family === 'CLICK_160' || family === 'PCX_160') {
    return { ...INITIAL_SENSOR_FLAGS, o2SensorOff: false, fanTempOnC: 92, idleTargetRpm: 1550, quickShifterCutMs: 58 };
  }
  return { ...INITIAL_SENSOR_FLAGS };
}

export const INITIAL_SENSOR_FLAGS_BY_MODEL: Record<string, SensorDisableFlags> = Object.fromEntries(
  HONDA_PER_YEAR_CATALOG.map((item) => [item.code, getDefaultSensorFlagsForCode(item.code)])
);

export const DEFAULT_SHIFT_GEAR_LABELS = [
  'ช่วง 1 → 2 (ออกตัว)',
  'ช่วง 2 → 3 (กลาง)',
  'ช่วง 3 → 4 (เร่งแซง)',
  'ช่วง 4 → 5 (ปลาย)',
];

export const INITIAL_MAP_DATA: MapTableData = {
  rpmBins: [2000, 3500, 5000, 6500, 8000, 9500, 10800],
  tpsBins: [10, 25, 50, 75, 100],
  fuelTrimPct: [
    [0, 1, 2, 2, 3, 2, 1],
    [1, 3, 4, 5, 5, 4, 3],
    [2, 4, 6, 8, 9, 8, 6],
    [3, 5, 8, 11, 12, 11, 9],
    [4, 6, 10, 13, 15, 14, 12],
  ],
  ignOffsetDeg: [
    [0.0, 0.5, 1.0, 1.0, 1.5, 1.0, 0.5],
    [0.5, 1.0, 1.5, 2.0, 2.0, 1.5, 1.0],
    [1.0, 1.5, 2.5, 3.0, 3.5, 2.5, 2.0],
    [1.0, 2.0, 3.0, 3.5, 4.0, 3.5, 2.5],
    [1.5, 2.5, 3.5, 4.0, 4.5, 4.0, 3.0],
  ],
  shiftGearLabels: [...DEFAULT_SHIFT_GEAR_LABELS],
  shiftRpmBins: [5500, 7000, 8500, 9600, 10600],
  shiftIgnDeg: [
    [0.0, -0.5, -1.5, -2.5, -3.5],
    [0.0, -0.5, -1.5, -2.5, -3.0],
    [0.5, 0.0, -1.0, -2.0, -2.5],
    [0.5, 0.0, -0.5, -1.5, -2.0],
  ],
  shiftFuelPct: [
    [1, 3, 5, 7, 8],
    [1, 3, 5, 6, 8],
    [2, 4, 6, 7, 9],
    [2, 4, 6, 8, 10],
  ],
};

function buildBaseMapForSpec(spec: HondaPerYearSpecSeed): MapTableData {
  const maxRpm = spec.revLimitRpm;
  const startRpm = spec.ccLabel === '110cc' ? 1800 : 2000;
  const step = Math.round((maxRpm - startRpm) / 6 / 50) * 50;
  const rpmBins = [
    startRpm,
    startRpm + step,
    startRpm + step * 2,
    startRpm + step * 3,
    startRpm + step * 4,
    startRpm + step * 5,
    maxRpm,
  ];
  const shiftStart = Math.round((maxRpm * 0.5) / 100) * 100;
  const shiftStep = Math.round((maxRpm - shiftStart) / 4 / 50) * 50;
  const shiftRpmBins = [
    shiftStart,
    shiftStart + shiftStep,
    shiftStart + shiftStep * 2,
    shiftStart + shiftStep * 3,
    maxRpm,
  ];

  return {
    rpmBins,
    tpsBins: [...INITIAL_MAP_DATA.tpsBins],
    fuelTrimPct: INITIAL_MAP_DATA.fuelTrimPct.map((row) => [...row]),
    ignOffsetDeg: INITIAL_MAP_DATA.ignOffsetDeg.map((row) => [...row]),
    shiftGearLabels: [...DEFAULT_SHIFT_GEAR_LABELS],
    shiftRpmBins,
    shiftIgnDeg: INITIAL_MAP_DATA.shiftIgnDeg!.map((row) => [...row]),
    shiftFuelPct: INITIAL_MAP_DATA.shiftFuelPct!.map((row) => [...row]),
  };
}

export const INITIAL_MAP_DATA_BY_MODEL: Record<string, MapTableData> = Object.fromEntries(
  HONDA_PER_YEAR_CATALOG.map((item) => [item.code, buildBaseMapForSpec(item)])
);

export function getDefaultMapDataForCode(code: string): MapTableData {
  return INITIAL_MAP_DATA_BY_MODEL[code] ?? INITIAL_MAP_DATA;
}

export const INITIAL_BWJ_RUNS: BwjSatelliteRun[] = [
  {
    id: 'run-seed-1',
    ecuCode: 'KEIHIN-38770-K2P-T01',
    startedAtMillis: Date.now() - 1000 * 60 * 60 * 5,
    endedAtMillis: Date.now() - 1000 * 60 * 60 * 5 + 24400,
    durationMillis: 24400,
    distanceMeters: 402.8,
    topSpeedKmh: 138.6,
    avgSpeedKmh: 94.2,
    minAfr: 12.4,
    maxAfr: 14.5,
    avgAfr: 13.1,
    maxRpm: 10680,
    maxEctC: 91.4,
    maxTpsPct: 100,
    maxSatellitesUsed: 26,
    constellations: 'GPS · GLONASS · GALILEO · BeiDou · QZSS',
    speedTimeline: [
      0, 18.4, 39.2, 56.8, 72.5, 84.1, 95.6, 104.2, 112.9, 119.4, 125.1, 130.2,
      134.8, 137.4, 138.6, 137.9, 129.0, 114.2, 92.5, 68.0, 42.1, 19.5, 0,
    ],
  },
  {
    id: 'run-seed-2',
    ecuCode: 'KEIHIN-38770-K1Z-T02',
    startedAtMillis: Date.now() - 1000 * 60 * 60 * 22,
    endedAtMillis: Date.now() - 1000 * 60 * 60 * 22 + 38200,
    durationMillis: 38200,
    distanceMeters: 1004.5,
    topSpeedKmh: 131.4,
    avgSpeedKmh: 94.7,
    minAfr: 12.7,
    maxAfr: 14.8,
    avgAfr: 13.5,
    maxRpm: 9980,
    maxEctC: 95.8,
    maxTpsPct: 100,
    maxSatellitesUsed: 23,
    constellations: 'GPS · GLONASS · GALILEO · BeiDou',
    speedTimeline: [
      0, 15.2, 33.8, 50.1, 66.4, 79.8, 91.2, 101.0, 108.5, 114.6, 119.8, 123.5,
      126.9, 129.1, 130.8, 131.4, 130.9, 126.4, 115.2, 96.0, 74.3, 45.8, 22.1, 4.0,
    ],
  },
  {
    id: 'run-seed-3',
    ecuCode: 'KEIHIN-30400-K2S-T02',
    startedAtMillis: Date.now() - 1000 * 60 * 60 * 48,
    endedAtMillis: Date.now() - 1000 * 60 * 60 * 48 + 19800,
    durationMillis: 19800,
    distanceMeters: 405.2,
    topSpeedKmh: 134.8,
    avgSpeedKmh: 96.6,
    minAfr: 12.5,
    maxAfr: 14.4,
    avgAfr: 13.2,
    maxRpm: 10450,
    maxEctC: 94.2,
    maxTpsPct: 100,
    maxSatellitesUsed: 28,
    constellations: 'GPS · GLONASS · GALILEO · BeiDou · QZSS',
    speedTimeline: [
      0, 18.5, 38.1, 56.3, 72.0, 86.4, 98.8, 108.2, 116.9, 123.7, 128.5,
      132.1, 134.8, 133.0, 124.2, 104.4, 78.6, 46.0, 15.2,
    ],
  },
];

export const MENU_DEFINITIONS = [
  {
    id: 'home' as const,
    numberLabel: '0',
    title: 'ภาพรวมระบบ & BWJ.CONNECT',
    subtitle: 'Dashboard Overview',
  },
  {
    id: 'menu4_tuning' as const,
    numberLabel: '1',
    title: 'ปรับจูนเครื่องยนต์',
    subtitle: 'Fuel & Ignition Maps · Rev Limit',
  },
  {
    id: 'menu2_dtc' as const,
    numberLabel: '2',
    title: 'เช็คโค้ด DTC',
    subtitle: 'DTC Diagnostics',
  },
  {
    id: 'menu3_sensors' as const,
    numberLabel: '3',
    title: 'ตาราง AF & เซ็นเซอร์แบบเรียลไทม์',
    subtitle: 'Live AFR Matrix & Sensors',
  },
  {
    id: 'menu1_vault' as const,
    numberLabel: '4',
    title: 'จัดการคลังไฟล์จูน',
    subtitle: 'Tune File Vault & K-Line Flash',
  },
];
