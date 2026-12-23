// ============================================================================
// HIPPOCAMPUS / SECURE VAULT CONTAINER (KEY 612000)
// Encapsulates usbDirectFlash.ts logic with required key verification
// ============================================================================

import {
  UsbOtgPortAdapter,
  DirectKlineFlasher,
  EcuFamily,
  DirectEcuDetectResult,
  KeyResult,
  runDirectFlashMenu1,
  type UsbSerialDeviceLike,
} from './usbDirectFlash';

const SECURE_VAULT_KEY = '612000';

function verifyVaultKey(key: string): boolean {
  return typeof key === 'string' && key.trim() === SECURE_VAULT_KEY;
}

export function accessUsbDirectFlashModule(key: string): {
  UsbOtgPortAdapter: typeof UsbOtgPortAdapter;
  DirectKlineFlasher: typeof DirectKlineFlasher;
  EcuFamily: typeof EcuFamily;
  runDirectFlashMenu1: typeof runDirectFlashMenu1;
} {
  if (!verifyVaultKey(key)) {
    throw new Error('ACCESS_DENIED: Invalid security key for usbDirectFlash vault');
  }
  return {
    UsbOtgPortAdapter,
    DirectKlineFlasher,
    EcuFamily,
    runDirectFlashMenu1,
  };
}

export {
  UsbOtgPortAdapter,
  DirectKlineFlasher,
  EcuFamily,
  runDirectFlashMenu1,
  type UsbSerialDeviceLike,
  type DirectEcuDetectResult,
  type KeyResult,
};
