// ============================================================================
// SECURE VAULT CONTAINER FOR SEPARATE ANDROID KOTLIN MODULES (KEY 612000)
// Complete production source for:
//   1. UsbSerialAdapterCatalog.kt (VID/PID catalog for K-Line USB-Serial chips)
//   2. OtgUsbManager.kt (10,400 bps 8N1, Break, baudBreakWake 130bps, xfer)
//   3. HondaKLineProtocol.kt (csHonda/cs8, all Hex Frames, Tail-Anchor Echo Guard)
//   4. HondaEcuFlasher.kt (Auto-CS, Seed-Key, Offset table, full startFlash)
// ============================================================================

const SECURE_VAULT_KEY = '612000';

function verifyVaultKey(key: string): boolean {
  return typeof key === 'string' && key.trim() === SECURE_VAULT_KEY;
}

export type HondaKotlinModuleName =
  | 'UsbSerialAdapterCatalog.kt'
  | 'OtgUsbManager.kt'
  | 'HondaKLineProtocol.kt'
  | 'HondaEcuFlasher.kt';

const USB_SERIAL_ADAPTER_CATALOG_KT = `
package com.bwj.remap.usb

enum class UsbChipFamily {
    FTDI,
    WCH_CH340,
    WCH_CDC,
    CP210X,
    PL2303,
    STM32_VCP,
    MCP2221,
    CDC_ACM,
}

data class UsbSerialAdapterProfile(
    val vendorId: Int,
    val productId: Int,
    val family: UsbChipFamily,
    val label: String,
    val isFtdi: Boolean = family == UsbChipFamily.FTDI,
)

object UsbSerialAdapterCatalog {
    const val VID_FTDI = 0x0403        // 1027 - FTDI FT232
    const val VID_WCH = 0x1A86         // 6790 - CH340/CH341/CH343/CH9102
    const val VID_CP210X = 0x10C4      // 4292 - Silicon Labs CP210x
    const val VID_PL2303 = 0x067B      // 1659 - Prolific PL2303
    const val VID_STM32 = 0x0483       // 1155 - STM32 VCP
    const val VID_MCP2221 = 0x04D8     // 1240 - Microchip MCP2221

    val CH340_LEGACY_PIDS = setOf(0x7523, 0x5523, 0x7522, 0x7521, 0x752D, 0x0000)

    fun identify(vendorId: Int, productId: Int): UsbSerialAdapterProfile {
        return when (vendorId) {
            VID_FTDI -> UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.FTDI, "FTDI FT232")
            VID_WCH -> if (productId in CH340_LEGACY_PIDS) {
                UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.WCH_CH340, "WCH CH340 / CH341")
            } else {
                UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.WCH_CDC, "WCH CH343 / CH9102 CDC")
            }
            VID_CP210X -> UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.CP210X, "Silicon Labs CP210x")
            VID_PL2303 -> UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.PL2303, "Prolific PL2303")
            VID_STM32 -> UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.STM32_VCP, "STM32 VCP")
            VID_MCP2221 -> UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.MCP2221, "Microchip MCP2221")
            else -> UsbSerialAdapterProfile(vendorId, productId, UsbChipFamily.CDC_ACM, "USB CDC-ACM")
        }
    }
}
`;

const OTG_USB_MANAGER_KT = `
package com.bwj.remap.usb

import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbEndpoint
import com.bwj.remap.protocol.HondaKLineProtocol
import kotlinx.coroutines.delay
import java.io.ByteArrayOutputStream

data class OtgLinkConfig(
    val conn: UsbDeviceConnection,
    val epIn: UsbEndpoint,
    val epOut: UsbEndpoint,
    val vendorId: Int,
    val productId: Int,
    val controlIndex: Int = 0,
    val ftdiPacketSize: Int = maxOf(64, epIn.maxPacketSize),
)

object OtgUsbManager {
    const val HONDA_KLINE_BAUD = 10_400
    const val BREAK_WAKE_BAUD = 130

    private fun ctrlOut(
        conn: UsbDeviceConnection,
        requestType: Int,
        request: Int,
        value: Int,
        index: Int,
        data: ByteArray? = null,
        timeoutMs: Int = 500,
    ): Int = conn.controlTransfer(requestType, request, value, index, data, data?.size ?: 0, timeoutMs)

    private fun ctrlIn(
        conn: UsbDeviceConnection,
        requestType: Int,
        request: Int,
        value: Int,
        index: Int,
        buf: ByteArray,
        timeoutMs: Int = 500,
    ): Int = conn.controlTransfer(requestType, request, value, index, buf, buf.size, timeoutMs)

    private fun le32(value: Int): ByteArray = byteArrayOf(
        (value and 0xFF).toByte(),
        ((value ushr 8) and 0xFF).toByte(),
        ((value ushr 16) and 0xFF).toByte(),
        ((value ushr 24) and 0xFF).toByte(),
    )

    fun configureSerialLine(
        conn: UsbDeviceConnection,
        vendorId: Int,
        productId: Int,
        controlIndex: Int = 0,
        baudRate: Int = HONDA_KLINE_BAUD,
        initVendor: Boolean = true,
    ) {
        // Allow down to 50 bps so 130 bps baudBreakWake produces the full ~69.2ms LOW pulse
        val safeBaud = baudRate.coerceAtLeast(50)
        val profile = UsbSerialAdapterCatalog.identify(vendorId, productId)

        when (profile.family) {
            UsbChipFamily.FTDI -> {
                val ftdiPortIndex = if (controlIndex > 0) controlIndex + 1 else 0
                if (initVendor) ctrlOut(conn, 0x40, 0x00, 0x0000, ftdiPortIndex) // Reset
                val divisor = if (safeBaud == HONDA_KLINE_BAUD) {
                    0x4120 // Exact fractional divisor: 288.5 -> 10,398.6 bps (0.013% error)
                } else {
                    ((3_000_000L / safeBaud).coerceIn(1L, 16_383L).toInt()) and 0x3FFF
                }
                ctrlOut(conn, 0x40, 0x03, divisor, ftdiPortIndex)
                ctrlOut(conn, 0x40, 0x04, 0x0008, ftdiPortIndex) // 8N1
                if (initVendor) {
                    ctrlOut(conn, 0x40, 0x09, 0x0001, ftdiPortIndex) // 1ms latency timer
                    ctrlOut(conn, 0x40, 0x01, 0x0303, ftdiPortIndex) // DTR & RTS
                }
            }

            UsbChipFamily.CP210X -> {
                if (initVendor) ctrlOut(conn, 0x41, 0x00, 0x0001, controlIndex) // Enable UART
                ctrlOut(conn, 0x41, 0x1E, 0x0000, controlIndex, le32(safeBaud))
                ctrlOut(conn, 0x41, 0x03, 0x0800, controlIndex) // Line Ctrl 8N1
                if (initVendor) ctrlOut(conn, 0x41, 0x07, 0x0303, controlIndex) // DTR & RTS
            }

            UsbChipFamily.WCH_CH340 -> {
                if (initVendor) ctrlOut(conn, 0x40, 0xA1, 0x0000, 0) // Serial init
                var factor = 1_532_620_800L / safeBaud
                var divisor = 3
                while (factor > 0xFFF0L && divisor > 0) {
                    factor = factor shr 3
                    divisor--
                }
                factor = (0x10000L - factor).coerceIn(0L, 0xFFFFL)
                val baudVal = (factor.toInt() and 0xFF00) or divisor or 0x0080
                ctrlOut(conn, 0x40, 0x9A, 0x1312, baudVal)
                ctrlOut(conn, 0x40, 0x9A, 0x0F2C, (76_800 / safeBaud).coerceIn(1, 255))
                ctrlOut(conn, 0x40, 0x9A, 0x2518, 0x00C3) // LCR 8N1 RX+TX
                if (initVendor) ctrlOut(conn, 0x40, 0xA4, 0x009F, 0) // DTR & RTS
            }

            UsbChipFamily.PL2303 -> {
                if (initVendor) {
                    val tmp = ByteArray(1)
                    ctrlIn(conn, 0xC0, 0x01, 0x8484, 0, tmp)
                    ctrlOut(conn, 0x40, 0x01, 0x0404, 0)
                    ctrlIn(conn, 0xC0, 0x01, 0x8484, 0, tmp)
                    ctrlIn(conn, 0xC0, 0x01, 0x8383, 0, tmp)
                    ctrlIn(conn, 0xC0, 0x01, 0x8484, 0, tmp)
                    ctrlOut(conn, 0x40, 0x01, 0x0404, 1)
                }
                configureCdcAcm(conn, controlIndex, safeBaud, initVendor)
            }

            UsbChipFamily.WCH_CDC,
            UsbChipFamily.STM32_VCP,
            UsbChipFamily.MCP2221,
            UsbChipFamily.CDC_ACM -> configureCdcAcm(conn, controlIndex, safeBaud, initVendor)
        }
    }

    private fun configureCdcAcm(
        conn: UsbDeviceConnection,
        controlIndex: Int,
        safeBaud: Int,
        setDtrRts: Boolean,
    ) {
        val coding = ByteArray(7)
        val baudLe = le32(safeBaud)
        System.arraycopy(baudLe, 0, coding, 0, 4)
        coding[4] = 0x00 // 1 stop bit
        coding[5] = 0x00 // no parity
        coding[6] = 0x08 // 8 data bits
        ctrlOut(conn, 0x21, 0x20, 0x0000, controlIndex, coding) // SET_LINE_CODING
        if (setDtrRts) {
            ctrlOut(conn, 0x21, 0x22, 0x0003, controlIndex) // SET_CONTROL_LINE_STATE (DTR & RTS)
        }
    }

    fun setSerialBreak(
        conn: UsbDeviceConnection,
        vendorId: Int,
        productId: Int,
        breakOn: Boolean,
        controlIndex: Int = 0,
    ) {
        val profile = UsbSerialAdapterCatalog.identify(vendorId, productId)
        when (profile.family) {
            UsbChipFamily.FTDI -> {
                val ftdiPortIndex = if (controlIndex > 0) controlIndex + 1 else 0
                ctrlOut(conn, 0x40, 0x04, if (breakOn) 0x4008 else 0x0008, ftdiPortIndex)
            }
            UsbChipFamily.CP210X -> {
                ctrlOut(conn, 0x41, 0x05, if (breakOn) 0x0001 else 0x0000, controlIndex)
            }
            UsbChipFamily.WCH_CH340 -> {
                val regBuf = ByteArray(2)
                val readLen = ctrlIn(conn, 0xC0, 0x95, 0x1805, 0, regBuf)
                val baseBreakReg = if (readLen >= 2) (regBuf[0].toInt() and 0xFF) else 0x01
                val baseLcrReg = if (readLen >= 2) (regBuf[1].toInt() and 0xFF) else 0xC3
                val nextBreakReg = if (breakOn) (baseBreakReg and 0xFE) else (baseBreakReg or 0x01)
                val nextLcrReg = if (breakOn) (baseLcrReg and 0xBF) else (baseLcrReg or 0x40)
                val word = ((nextLcrReg and 0xFF) shl 8) or (nextBreakReg and 0xFF)
                ctrlOut(conn, 0x40, 0x9A, 0x1805, word)
            }
            else -> {
                ctrlOut(conn, 0x21, 0x23, if (breakOn) 0xFFFF else 0x0000, controlIndex) // SEND_BREAK
            }
        }
    }

    fun drainInputBuffer(link: OtgLinkConfig) {
        val buf = ByteArray(maxOf(64, link.ftdiPacketSize))
        repeat(8) {
            val n = link.conn.bulkTransfer(link.epIn, buf, buf.size, 2)
            if (n <= 0) return
        }
    }

    fun stripFtdiModemStatusBytes(raw: ByteArray, length: Int, packetSize: Int): ByteArray {
        if (length <= 0) return ByteArray(0)
        val out = ByteArrayOutputStream(length)
        var off = 0
        val step = maxOf(64, packetSize)
        while (off < length) {
            val chunkLen = minOf(step, length - off)
            if (chunkLen > 2) {
                out.write(raw, off + 2, chunkLen - 2)
            }
            off += chunkLen
        }
        return out.toByteArray()
    }

    fun stillReceivingOnlyTxEcho(accumulated: ByteArray, tx: ByteArray): Boolean {
        if (accumulated.isEmpty()) return true
        if (accumulated.size <= tx.size) {
            var allEqual = true
            for (i in accumulated.indices) {
                if (accumulated[i] != tx[i]) {
                    allEqual = false
                    break
                }
            }
            if (allEqual) return true
        }
        if (tx.size >= 16 && accumulated.size in 4 until tx.size) {
            var hdrEqual = true
            for (i in 0 until 4) {
                if (accumulated[i] != tx[i]) {
                    hdrEqual = false
                    break
                }
            }
            if (hdrEqual) return true
        }
        return false
    }

    suspend fun wakeBreak(link: OtgLinkConfig, lowMs: Long = 75L, highMs: Long = 130L) {
        setSerialBreak(link.conn, link.vendorId, link.productId, true, link.controlIndex)
        delay(lowMs)
        setSerialBreak(link.conn, link.vendorId, link.productId, false, link.controlIndex)
        delay(highMs)
        drainInputBuffer(link)
    }

    suspend fun baudBreakWake(link: OtgLinkConfig, lowWaitMs: Long = 70L, restoreWaitMs: Long = 120L) {
        configureSerialLine(link.conn, link.vendorId, link.productId, link.controlIndex, BREAK_WAKE_BAUD, initVendor = false)
        drainInputBuffer(link)
        val zero = byteArrayOf(0x00)
        link.conn.bulkTransfer(link.epOut, zero, zero.size, 400)
        delay(lowWaitMs)
        configureSerialLine(link.conn, link.vendorId, link.productId, link.controlIndex, HONDA_KLINE_BAUD, initVendor = false)
        delay(restoreWaitMs)
        drainInputBuffer(link)
    }

    /**
     * Transmits one K-Line frame and returns the extracted valid ECU reply (or null).
     * Strips FTDI 2-byte modem status headers, filters TX echo (incl. Tail-Anchor Guard),
     * and validates write-block replies so ROM bytes cannot masquerade as ACK.
     */
    fun xfer(
        link: OtgLinkConfig,
        tx: ByteArray,
        listenMs: Long = 800L,
        maxRx: Int = 64,
    ): ByteArray? {
        drainInputBuffer(link)
        val sent = link.conn.bulkTransfer(link.epOut, tx, tx.size, 400)
        if (sent < 0) return null

        val isFtdi = link.vendorId == UsbSerialAdapterCatalog.VID_FTDI
        val pktBuf = ByteArray(maxOf(64, link.ftdiPacketSize))
        val acc = ByteArrayOutputStream(maxRx + tx.size + 32)
        val hardCap = maxRx + tx.size + 32
        val deadline = System.currentTimeMillis() + listenMs

        while (true) {
            val remaining = deadline - System.currentTimeMillis()
            if (remaining <= 0 || acc.size() >= hardCap) break
            val waitSlice = minOf(remaining, 15L).toInt().coerceAtLeast(1)
            val n = link.conn.bulkTransfer(link.epIn, pktBuf, pktBuf.size, waitSlice)
            if (n > 0) {
                val payload = if (isFtdi) {
                    stripFtdiModemStatusBytes(pktBuf, n, link.ftdiPacketSize)
                } else {
                    pktBuf.copyOf(n)
                }
                if (payload.isNotEmpty()) {
                    acc.write(payload)
                    val cur = acc.toByteArray()
                    if (stillReceivingOnlyTxEcho(cur, tx)) continue
                    val extracted = HondaKLineProtocol.extractValidReplyFrame(cur, tx)
                    if (extracted != null) return extracted
                }
            }
        }

        val finalRaw = acc.toByteArray()
        return HondaKLineProtocol.extractValidReplyFrame(finalRaw, tx)
    }
}
`;

const HONDA_KLINE_PROTOCOL_KT = `
package com.bwj.remap.protocol

object HondaKLineProtocol {
    // ---- Wake & Diagnostics ----
    val CMD_INIT_WAKE = byteArrayOf(0xFE.toByte(), 0x04, 0x72, 0x8C.toByte())
    val CMD_DIAG_F0 = byteArrayOf(0x72, 0x05, 0x00, 0xF0.toByte(), 0x99.toByte())
    val CMD_DIAG_F1 = byteArrayOf(0x72, 0x05, 0x00, 0xF1.toByte(), 0x98.toByte())
    val CMD_ECU_ID_7100 = byteArrayOf(0x72, 0x05, 0x71, 0x00, 0x18)
    val CMD_READ_ECM_ID = byteArrayOf(0x72, 0x07, 0x72, 0x00, 0x00, 0x05, 0x10)
    val CMD_KA_KEIHIN = byteArrayOf(0x7E, 0x06, 0x01, 0x01, 0x00, 0x7A)
    val CMD_FLASH_COUNT_KEIHIN = byteArrayOf(0x7D, 0x06, 0x01, 0x01, 0x03, 0x78)
    val CMD_FLASH_COUNT_SHINDENGEN = byteArrayOf(0x7B, 0x06, 0x02, 0x01, 0x03, 0x79)

    // ---- Keihin Pre-Write & Control Frames ----
    val KEIHIN_I1 = byteArrayOf(0x7D, 0x08, 0x01, 0x02, 0x50, 0x47, 0x4D, 0x94.toByte()) // "PGM"
    val KEIHIN_I2 = byteArrayOf(0x7D, 0x08, 0x01, 0x03, 0x2D, 0x46, 0x49, 0xBB.toByte()) // "-FI"
    val KEIHIN_C2 = byteArrayOf(0x7E, 0x05, 0x01, 0x02, 0x7A)
    val KEIHIN_C3 = byteArrayOf(0x7E, 0x07, 0x01, 0x03, 0x00, 0x00, 0x77)
    val KEIHIN_C11 = byteArrayOf(0x7E, 0x0B, 0x01, 0x0B, 0x00, 0x00, 0x00, 0xFF.toByte(), 0xFF.toByte(), 0xFF.toByte(), 0x6E)
    val KEIHIN_C14 = byteArrayOf(0x7E, 0x07, 0x01, 0x0E, 0x01, 0x90.toByte(), 0xDB.toByte())
    val KEIHIN_ERASE = byteArrayOf(0x7E, 0x06, 0x01, 0x04, 0xFF.toByte(), 0x78)
    val KEIHIN_START = byteArrayOf(0x7E, 0x05, 0x01, 0x05, 0x77)
    val KEIHIN_FLUSH = byteArrayOf(0x7E, 0x05, 0x01, 0x07, 0x75)

    // ---- Keihin Finalize, Transfer Exit & ECU Reset ----
    val KEIHIN_STEP8 = byteArrayOf(0x7E, 0x05, 0x01, 0x08, 0x74)
    val KEIHIN_STEP9 = byteArrayOf(0x7E, 0x05, 0x01, 0x09, 0x73)
    val KEIHIN_STEP10 = byteArrayOf(0x7E, 0x05, 0x01, 0x0A, 0x72)
    val KEIHIN_STEP12 = byteArrayOf(0x7E, 0x05, 0x01, 0x0C, 0x70)
    val KEIHIN_STEP13 = byteArrayOf(0x7E, 0x05, 0x01, 0x0D, 0x6F)
    val KEIHIN_TRANSFER_EXIT = byteArrayOf(0x7E, 0x05, 0x04, 0x01, 0x78)
    val KEIHIN_ECU_RESET = byteArrayOf(0x7E, 0x05, 0x05, 0x01, 0x77)

    // ---- Shindengen Pre-Write & Control Frames ----
    val SHIN_I1 = byteArrayOf(0x7B, 0x08, 0x02, 0x02, 0x50, 0x19, 0x76, 0x9A.toByte())
    val SHIN_I2 = byteArrayOf(0x7B, 0x08, 0x02, 0x03, 0x25, 0x37, 0x86.toByte(), 0x96.toByte())
    val SHIN_SEED = byteArrayOf(0x7B, 0x05, 0x02, 0x04, 0x7A)
    val SHIN_C1 = byteArrayOf(0x7C, 0x06, 0x02, 0x01, 0x00, 0x7B)
    val SHIN_C11 = byteArrayOf(0x7C, 0x0B, 0x02, 0x0B, 0x00, 0x00, 0x00, 0xFF.toByte(), 0xFF.toByte(), 0xFF.toByte(), 0x6F)
    val SHIN_C14 = byteArrayOf(0x7C, 0x07, 0x02, 0x0E, 0x01, 0x00, 0x6C)
    val SHIN_ERASE = byteArrayOf(0x7C, 0x06, 0x02, 0x04, 0xFF.toByte(), 0x79)
    val SHIN_START = byteArrayOf(0x7C, 0x05, 0x02, 0x05, 0x78)

    // ---- Shindengen Finalize, Transfer Exit & ECU Reset ----
    val SHIN_STEP8 = byteArrayOf(0x7C, 0x05, 0x02, 0x08, 0x75)
    val SHIN_STEP9 = byteArrayOf(0x7C, 0x05, 0x02, 0x09, 0x74)
    val SHIN_STEP10 = byteArrayOf(0x7C, 0x05, 0x02, 0x0A, 0x73)
    val SHIN_STEP12 = byteArrayOf(0x7C, 0x05, 0x02, 0x0C, 0x71)
    val SHIN_STEP13 = byteArrayOf(0x7C, 0x05, 0x02, 0x0D, 0x70)
    val SHIN_TRANSFER_EXIT = byteArrayOf(0x72, 0x04, 0x37, 0x53)
    val SHIN_ECU_RESET = byteArrayOf(0x72, 0x05, 0x11, 0x01, 0x77)

    // ---- DTC Clear & Bootloader Recovery Probes ----
    val CMD_DTC_CLEAR_1 = byteArrayOf(0x72, 0x05, 0x60, 0x01, 0x28)
    val CMD_DTC_CLEAR_2 = byteArrayOf(0x72, 0x05, 0x60, 0x00, 0x29)
    val RECOVERY_PROBE_KEIHIN = byteArrayOf(0x7E, 0x06, 0x01, 0x01, 0x00, 0x7A)
    val RECOVERY_PROBE_SHINDENGEN = byteArrayOf(0x7C, 0x06, 0x02, 0x01, 0x00, 0x7B)

    private val VALID_REPLY_HEADERS = setOf(0x02, 0x0B, 0x0C, 0x0D, 0x0E, 0x7B, 0x7C, 0x7D, 0x7E)
    private val VALID_WRITE_REPLY_HEADERS = setOf(0x0E, 0x0C, 0x02, 0x7E, 0x7C)
    private val VALID_WRITE_REPLY_STATUS = setOf(0x06, 0x01, 0x02, 0x00)

    fun csHonda(buf: ByteArray, len: Int, start: Int = 0): Int {
        var sum = 0
        val end = minOf(buf.size, start + len)
        for (i in start until end) sum += buf[i].toInt() and 0xFF
        return ((sum xor 0xFF) + 1) and 0xFF
    }

    fun validateChecksum(buf: ByteArray, len: Int = buf.size): Boolean {
        if (len <= 0 || len > buf.size) return false
        var sum = 0
        for (i in 0 until len) sum += buf[i].toInt() and 0xFF
        return (sum and 0xFF) == 0
    }

    fun cs8(buf: ByteArray, len: Int, start: Int = 0): Int {
        var sum = 0
        val end = minOf(buf.size, start + len)
        for (i in start until end) sum += buf[i].toInt() and 0xFF
        return (255 - (((sum - 1) shr 8) and 0xFF)) and 0xFF
    }

    fun buildShinSendKeyFrame(keyHigh: Int, keyLow: Int): ByteArray {
        val f = byteArrayOf(0x7B, 0x07, 0x02, 0x05, (keyHigh and 0xFF).toByte(), (keyLow and 0xFF).toByte(), 0)
        f[6] = csHonda(f, 6, 0).toByte()
        return f
    }

    fun buildLiveTableCmd(tableId: Int): ByteArray {
        val f = byteArrayOf(0x72, 0x05, 0x71, (tableId and 0xFF).toByte(), 0)
        f[4] = csHonda(f, 4, 0).toByte()
        return f
    }

    fun buildLiveExtendedCmd(serviceId: Int, tableId: Int): ByteArray {
        val f = byteArrayOf(0x72, 0x07, 0x72, (serviceId and 0xFF).toByte(), 0x00, (tableId and 0xFF).toByte(), 0)
        f[6] = csHonda(f, 6, 0).toByte()
        return f
    }

    fun buildReadDtcCmd(isPast: Boolean, page: Int): ByteArray {
        val cmd = if (isPast) 0x73 else 0x74
        val f = byteArrayOf(0x72, 0x05, cmd.toByte(), (page.coerceIn(0, 11)).toByte(), 0)
        f[4] = csHonda(f, 4, 0).toByte()
        return f
    }

    fun buildReadRom24Cmd(addr: Int, len: Int): ByteArray {
        val f = byteArrayOf(
            0x72, 0x08, 0x72,
            ((addr shr 16) and 0xFF).toByte(),
            ((addr shr 8) and 0xFF).toByte(),
            (addr and 0xFF).toByte(),
            (len and 0xFF).toByte(),
            0,
        )
        f[7] = csHonda(f, 7, 0).toByte()
        return f
    }

    fun buildReadRom16Cmd(addr: Int, len: Int): ByteArray {
        val f = byteArrayOf(
            0x72, 0x07, 0x71,
            ((addr shr 8) and 0xFF).toByte(),
            (addr and 0xFF).toByte(),
            (len and 0xFF).toByte(),
            0,
        )
        f[6] = csHonda(f, 6, 0).toByte()
        return f
    }

    fun isHondaReplyHeader(b: Int): Boolean = (b and 0xFF) in VALID_REPLY_HEADERS

    fun isFlashWriteBlockTx(tx: ByteArray): Boolean {
        if (tx.size < 16) return false
        val h0 = tx[0].toInt() and 0xFF
        val h3 = tx[3].toInt() and 0xFF
        return (h0 == 0x7E || h0 == 0x7C) && h3 == 0x06
    }

    fun isValidFlashWriteBlockReply(frame: ByteArray): Boolean {
        if (frame.size !in setOf(4, 5, 7)) return false
        val h0 = frame[0].toInt() and 0xFF
        val len = frame[1].toInt() and 0xFF
        if (len != frame.size) return false
        if (h0 !in VALID_WRITE_REPLY_HEADERS) return false
        val b2 = frame[2].toInt() and 0xFF
        val statusOk = when (len) {
            4 -> b2 == 0x00
            5, 7 -> b2 in VALID_WRITE_REPLY_STATUS
            else -> false
        }
        return statusOk && validateChecksum(frame, frame.size)
    }

    private fun indexOfSeq(haystack: ByteArray, needle: ByteArray, start: Int, endExclusive: Int): Int {
        if (needle.isEmpty()) return -1
        val limit = minOf(endExclusive, haystack.size) - needle.size
        var i = maxOf(0, start)
        while (i <= limit) {
            var ok = true
            for (j in needle.indices) {
                if (haystack[i + j] != needle[j]) {
                    ok = false
                    break
                }
            }
            if (ok) return i
            i++
        }
        return -1
    }

    /**
     * Strips TX echo (including Tail-Anchor Guard for 75B/139B flash blocks) and returns
     * the first valid checksummed Honda ECU reply frame, or null if incomplete/noisy.
     */
    fun extractValidReplyFrame(raw: ByteArray, txSent: ByteArray): ByteArray? {
        if (raw.isEmpty()) return null
        val isWriteBlock = isFlashWriteBlockTx(txSent)

        // 1. Strip up to 4 leading break-glitch 0x00 / 0xFF bytes
        var start = 0
        while (start < raw.size && start < 4) {
            val v = raw[start].toInt() and 0xFF
            if (v == 0x00 || v == 0xFF) start++ else break
        }

        // 2. Strip repeated wake echo FE 04 72 8C if present
        while (start + 4 <= raw.size &&
            (raw[start].toInt() and 0xFF) == 0xFE &&
            (raw[start + 1].toInt() and 0xFF) == 0x04 &&
            (raw[start + 2].toInt() and 0xFF) == 0x72 &&
            (raw[start + 3].toInt() and 0xFF) == 0x8C
        ) {
            start += 4
        }

        // 3. Exact prefix TX echo strip
        if (txSent.isNotEmpty() && indexOfSeq(raw, txSent, start, start + txSent.size) == start) {
            start += txSent.size
        } else if (txSent.size >= 16) {
            // 4. Tail-Anchor Guard for large flash write packets (75B / 139B)
            val headerPrefix = txSent.copyOfRange(0, 4)
            val tailAnchor = txSent.copyOfRange(txSent.size - 6, txSent.size)
            val hdrPos = indexOfSeq(raw, headerPrefix, start, raw.size)
            val minTailPos = if (hdrPos >= 0) hdrPos + maxOf(8, txSent.size - 24) else start
            val tailPos = indexOfSeq(raw, tailAnchor, minTailPos, raw.size)

            if (tailPos >= 0) {
                // Drop entire echo up through tail anchor even if leading header byte dropped
                start = tailPos + 6
            } else if (hdrPos >= 0) {
                val expectedEnd = hdrPos + txSent.size
                if (raw.size < expectedEnd + 4) return null // Still waiting for echo + reply
                start = expectedEnd
            } else if (isWriteBlock && (raw.size - start) in 16..(txSent.size + 2)) {
                // Mid-packet 16-byte echo slice guard: wait for more bytes instead of misreading ROM as ACK
                var txOff = 6
                while (txOff <= txSent.size - 20) {
                    val midSlice = txSent.copyOfRange(txOff, txOff + 16)
                    if (indexOfSeq(raw, midSlice, start, raw.size) >= 0) return null
                    txOff += 16
                }
            }
        } else if (txSent.isNotEmpty()) {
            // Fallback search for short TX echo in first 64 bytes
            val echoPos = indexOfSeq(raw, txSent, start, minOf(raw.size, start + 64))
            if (echoPos >= 0) {
                start = echoPos + txSent.size
            }
        }

        // 5. Scan remaining bytes for valid Honda reply header + length + checksum
        var i = start
        while (i + 3 < raw.size) {
            val h0 = raw[i].toInt() and 0xFF
            if (!isHondaReplyHeader(h0)) {
                i++
                continue
            }
            val frameLen = raw[i + 1].toInt() and 0xFF
            if (frameLen in 4..64 && i + frameLen <= raw.size) {
                val cand = raw.copyOfRange(i, i + frameLen)
                if (isWriteBlock) {
                    if (isValidFlashWriteBlockReply(cand)) return cand
                } else if (validateChecksum(cand, frameLen)) {
                    return cand
                }
            }
            i++
        }
        return null
    }
}
`;

const HONDA_ECU_FLASHER_KT = `
package com.bwj.remap.flash

import com.bwj.remap.protocol.HondaKLineProtocol
import com.bwj.remap.usb.OtgLinkConfig
import com.bwj.remap.usb.OtgUsbManager
import kotlinx.coroutines.delay

data class AutoFlashOffsets(
    val ecuType: Int,
    val startOffset: Int,
    val checksumOffset: Int, // -1 = auto (Shindengen Sum32)
)

data class KeyResult(
    val success: Boolean,
    val keyHigh: Int,
    val keyLow: Int,
)

data class FlashTimings(
    val countdownStepMs: Long,
    val eraseSettleMs: Long,
    val shinFinalizeStepMs: Long,
    val keihinFinalizeStepMs: Long,
) {
    companion object {
        fun normal() = FlashTimings(
            countdownStepMs = 1_000L,
            eraseSettleMs = 2_000L,
            shinFinalizeStepMs = 1_000L,
            keihinFinalizeStepMs = 300L,
        )

        fun fast() = FlashTimings(
            countdownStepMs = 250L,
            eraseSettleMs = 800L,
            shinFinalizeStepMs = 400L,
            keihinFinalizeStepMs = 150L,
        )
    }
}

data class EcuInfo(
    val connected: Boolean,
    val ecmIdHex: String,
    val flashCount: Int,
    val bootloaderRecoveryHint: Boolean,
)

data class FlashResult(
    val success: Boolean,
    val message: String,
    val chunksWritten: Int = 0,
    val totalChunks: Int = 0,
)

object HondaEcuFlasher {
    private val SHINDENGEN_TAIL = intArrayOf(90, 90, 90, 90) // 5A 5A 5A 5A ("ZZZZ")
    private val SHINDENGEN_RH850B = intArrayOf(165, 165, 165, 165, 0) // A5 A5 A5 A5 00 @ 40960
    private val SHINDENGEN_REC_SIG = intArrayOf(145, 145, 13, 0, 158, 141) // 91 91 0D 00 9E 8D
    private val KEIHIN_64B_TAIL = intArrayOf(0xFF, 0xFF, 0xAA, 0xAA)
    private val KEIHIN_256K_TAIL = intArrayOf(0xFF, 0xFF, 0xFF, 0xAA, 0xAA, 0xAA, 0xAA)

    private fun matchAt(buf: ByteArray, offset: Int, sig: IntArray): Boolean {
        if (offset < 0 || offset + sig.size > buf.size) return false
        for (i in sig.indices) {
            if ((buf[offset + i].toInt() and 0xFF) != sig[i]) return false
        }
        return true
    }

    private fun isKeySigAt(buf: ByteArray, i: Int): Boolean {
        if (i + 7 > buf.size) return false
        val b0 = buf[i].toInt() and 0xFF
        val b1 = buf[i + 1].toInt() and 0xFF
        val b2 = buf[i + 2].toInt() and 0xFF
        val b3 = buf[i + 3].toInt() and 0xFF
        val b4 = buf[i + 4].toInt() and 0xFF
        val b5 = buf[i + 5].toInt() and 0xFF
        val b6 = buf[i + 6].toInt() and 0xFF
        if (b0 != 17 || b1 != 18 || b2 != 19 || b3 != 20 || b4 != 21 || b6 != 23) return false
        if (b5 == 21) return true
        if (b5 == 22) {
            // Skip contiguous 16..24 lookup table sequences
            val prevIs16 = i > 0 && (buf[i - 1].toInt() and 0xFF) == 16
            val nextIs24 = i + 7 < buf.size && (buf[i + 7].toInt() and 0xFF) == 24
            return !(prevIs16 && nextIs24)
        }
        return false
    }

    private fun u16le(buf: ByteArray, pos: Int): Int =
        (buf[pos].toInt() and 0xFF) or ((buf[pos + 1].toInt() and 0xFF) shl 8)

    private fun u32le(buf: ByteArray, pos: Int): UInt =
        ((buf[pos].toInt() and 0xFF) or
            ((buf[pos + 1].toInt() and 0xFF) shl 8) or
            ((buf[pos + 2].toInt() and 0xFF) shl 16) or
            ((buf[pos + 3].toInt() and 0xFF) shl 24)).toUInt()

    private fun sum32le(buf: ByteArray, start: Int, endExclusive: Int): UInt {
        var sum = 0u
        var p = start
        while (p + 4 <= endExclusive && p + 4 <= buf.size) {
            sum += u32le(buf, p)
            p += 4
        }
        return sum
    }

    fun isBlankRom(bin: ByteArray): Boolean {
        if (bin.size < 32_768 || (bin.size % 64) != 0) return false
        val first = bin[0].toInt() and 0xFF
        if (first != 0xFF && first != 0x00) return false
        for (b in bin) {
            if ((b.toInt() and 0xFF) != first) return false
        }
        return true
    }

    fun keihinAutoChecksum(bin: ByteArray, checksumOffset: Int): ByteArray {
        val out = bin.copyOf()
        if (checksumOffset !in out.indices) return out
        var s = 0
        for (i in out.indices) {
            if (i == checksumOffset) continue
            s = (s + (out[i].toInt() and 0xFF)) and 0xFF
        }
        out[checksumOffset] = ((256 - s) and 0xFF).toByte()
        return out
    }

    fun shindengenAutoChecksum(bin: ByteArray): ByteArray {
        val out = bin.copyOf()
        val n = out.size
        if (n < 16 || (n and 3) != 0) return out
        for (i in 0 until n - 7) {
            if (!isKeySigAt(out, i)) continue
            for (j in i + 7 until n - 6) {
                if ((j and 1) == 0 && (out[j].toInt() and 0xFF) == 208 && (out[j + 1].toInt() and 0xFF) == 7) {
                    val aligned = ((j + ((j - 4) shr 31 ushr 30) - 4) and -4)
                    val base = if (j - aligned == 6) j - 6 else j
                    if (base < 4 || base > n) continue
                    val s1 = sum32le(out, 0, base - 4)
                    val s2 = sum32le(out, base, n)
                    val cs = 0u - (s1 + s2)
                    val slot = base - 4
                    out[slot] = (cs and 0xFFu).toByte()
                    out[slot + 1] = ((cs shr 8) and 0xFFu).toByte()
                    out[slot + 2] = ((cs shr 16) and 0xFFu).toByte()
                    out[slot + 3] = ((cs shr 24) and 0xFFu).toByte()
                    return out
                }
            }
        }
        return out
    }

    fun shindengenWriteKey(bin: ByteArray, seedHigh: Int, seedLow: Int): KeyResult {
        val seed = ((seedHigh and 0xFF) shl 8) or (seedLow and 0xFF)
        for (i in 0 until bin.size - 7) {
            if (!isKeySigAt(bin, i)) continue
            var p = i + 7
            while (p < bin.size - 10) {
                val b8 = bin[p + 8].toInt() and 0xFF
                val b9 = bin[p + 9].toInt() and 0xFF
                if (b8 == 238 && (b9 == 0 || b9 == 255)) {
                    val a = u16le(bin, p)
                    val bb2 = u16le(bin, p + 2)
                    val cc = u16le(bin, p + 4)
                    val k = (bb2 * ((seed + a) and 0xFFFF)) and 0xFFFF
                    val r = if (cc > 0) (k + (seed % cc)) and 0xFFFF else (k + seed) and 0xFFFF
                    return KeyResult(true, (r shr 8) and 0xFF, r and 0xFF)
                }
                p++
            }
        }
        return KeyResult(false, 0, 0)
    }

    fun shindengenRecoveryKey(bin: ByteArray, seedHigh: Int, seedLow: Int): KeyResult {
        val seed = ((seedHigh and 0xFF) shl 8) or (seedLow and 0xFF)
        for (i in 6 until bin.size - SHINDENGEN_REC_SIG.size) {
            if (!matchAt(bin, i, SHINDENGEN_REC_SIG)) continue
            val p = i - 6
            val a = u16le(bin, p)
            val bb2 = u16le(bin, p + 2)
            val cc = u16le(bin, p + 4)
            val k = (bb2 * ((seed + a) and 0xFFFF)) and 0xFFFF
            val r = if (cc > 0) (k + (seed % cc)) and 0xFFFF else (k + seed) and 0xFFFF
            return KeyResult(true, (r shr 8) and 0xFF, r and 0xFF)
        }
        return KeyResult(false, 0, 0)
    }

    fun detectEcuTypeAndOffsets(bin: ByteArray): AutoFlashOffsets {
        val n = bin.size
        if (n >= 4 && matchAt(bin, n - 4, SHINDENGEN_TAIL)) {
            if (n >= 40_960 + SHINDENGEN_RH850B.size && matchAt(bin, 40_960, SHINDENGEN_RH850B)) {
                return AutoFlashOffsets(ecuType = 5, startOffset = 0xA000, checksumOffset = -1)
            }
            return AutoFlashOffsets(
                ecuType = if (n >= 384 * 1024) 4 else 3,
                startOffset = 0x10000,
                checksumOffset = -1,
            )
        }
        val has64BTail = matchAt(bin, n - 4, KEIHIN_64B_TAIL)
        val has256KTail = matchAt(bin, n - 7, KEIHIN_256K_TAIL)
        return when (n) {
            32_768 -> AutoFlashOffsets(if (has64BTail) 1 else 0, 0x0, 0x7FEF)
            49_152 -> AutoFlashOffsets(0, 0x4000, 0x9FEF)
            57_344 -> AutoFlashOffsets(if (has64BTail) 1 else 0, 0x0, 0xDFEF)
            65_536, 98_304 -> AutoFlashOffsets(0, 0x8000, 0x0)
            131_072 -> AutoFlashOffsets(0, 0xE0000, 0xB000) // Verify model start offset before flashing
            262_144 -> AutoFlashOffsets(if (has256KTail) 2 else 0, if (has256KTail) 0x8000 else 0x0, 0x3FFF8)
            524_288 -> AutoFlashOffsets(0, 0x0, 0x7FFF8)
            1_048_576 -> AutoFlashOffsets(0, 0x0, if (has256KTail) 0xFFFF8 else 0x7FFF8)
            else -> AutoFlashOffsets(0, 0x0, 0x0)
        }
    }

    private fun isAllBlankChunk(bin: ByteArray, offset: Int, size: Int): Boolean {
        val end = minOf(bin.size, offset + size)
        for (i in offset until end) {
            if ((bin[i].toInt() and 0xFF) != 0xFF) return false
        }
        return true
    }

    suspend fun attachAndReadInfo(link: OtgLinkConfig): EcuInfo {
        suspend fun doInit(): ByteArray? {
            OtgUsbManager.wakeBreak(link, 75L, 130L)
            OtgUsbManager.drainInputBuffer(link)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_INIT_WAKE, listenMs = 135L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_DIAG_F0, listenMs = 800L)?.let { return it }
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_ECU_ID_7100, listenMs = 800L)?.let { return it }

            // Fallback: 130 bps baud-break wake pulse
            OtgUsbManager.baudBreakWake(link, 70L, 120L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_INIT_WAKE, listenMs = 135L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_DIAG_F0, listenMs = 600L)?.let { return it }
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_ECU_ID_7100, listenMs = 600L)?.let { return it }

            // Bootloader Recovery probes
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, listenMs = 600L)?.let { return it }
            return OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_C1, listenMs = 600L)
        }

        var alive = doInit()
        if (alive == null) {
            delay(400L)
            alive = doInit()
        }
        if (alive == null) return EcuInfo(false, "", -1, false)

        val recoveryHint = alive.size > 3 && (alive[3].toInt() and 0xFF) == 15
        val ecmReply = OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_READ_ECM_ID, listenMs = 800L)
            ?: OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_ECU_ID_7100, listenMs = 800L)
        val ecmIdHex = if (ecmReply != null && ecmReply.size >= 10) {
            ecmReply.copyOfRange(5, 10).joinToString(" ") { "%02X".format(it.toInt() and 0xFF) }
        } else {
            ""
        }

        val countReply = OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_FLASH_COUNT_KEIHIN, listenMs = 600L)
            ?: OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_FLASH_COUNT_SHINDENGEN, listenMs = 600L)
        val flashCount = if (countReply != null && countReply.size >= 7) {
            countReply[6].toInt() and 0xFF
        } else {
            -1
        }
        return EcuInfo(true, ecmIdHex, flashCount, recoveryHint)
    }

    private fun buildWriteBlockPacket(
        hdr0: Int,
        hdr1: Int,
        hdr2: Int,
        addr: Int,
        nextAddr: Int,
        bin: ByteArray,
        offset: Int,
        chunkSize: Int,
    ): ByteArray {
        val pkt = ByteArray(chunkSize + 11)
        pkt[0] = (hdr0 and 0xFF).toByte()
        pkt[1] = (hdr1 and 0xFF).toByte()
        pkt[2] = (hdr2 and 0xFF).toByte()
        pkt[3] = 0x06
        pkt[4] = ((addr shr 8) and 0xFF).toByte()
        pkt[5] = (addr and 0xFF).toByte()
        val copyLen = minOf(chunkSize, maxOf(0, bin.size - offset))
        if (copyLen > 0) System.arraycopy(bin, offset, pkt, 6, copyLen)
        val tailBase = 6 + chunkSize
        pkt[tailBase] = ((nextAddr shr 8) and 0xFF).toByte()
        pkt[tailBase + 1] = (nextAddr and 0xFF).toByte()
        // cs8(data+4@4) & csHonda(data+4@4) & csHonda(hdr1-1@0)
        val dataLenWithMeta = chunkSize + 4
        pkt[tailBase + 2] = HondaKLineProtocol.cs8(pkt, dataLenWithMeta, 4).toByte()
        pkt[tailBase + 3] = HondaKLineProtocol.csHonda(pkt, dataLenWithMeta, 4).toByte()
        pkt[tailBase + 4] = HondaKLineProtocol.csHonda(pkt, hdr1 - 1, 0).toByte()
        return pkt
    }

    suspend fun startFlash(
        link: OtgLinkConfig,
        rawBin: ByteArray,
        fastFlash: Boolean = false,
        forceRecoveryMode: Boolean = false,
        onStatus: (String) -> Unit = {},
        onProgress: (Int, Int) -> Unit = { _, _ -> },
    ): FlashResult {
        if (rawBin.size < 32_768 || (rawBin.size % 64) != 0) {
            return FlashResult(false, "Invalid BIN size: \${rawBin.size} bytes")
        }
        if (isBlankRom(rawBin)) {
            return FlashResult(false, "Blank ROM rejected (all 0xFF/0x00)")
        }

        val timings = if (fastFlash) FlashTimings.fast() else FlashTimings.normal()
        val detected = detectEcuTypeAndOffsets(rawBin)
        val isShin = detected.ecuType >= 3
        val startOff = detected.startOffset
        val csOff = detected.checksumOffset

        if (startOff % 16 != 0) return FlashResult(false, "Start offset must be 16-byte aligned")
        if (!isShin && startOff == 0 && csOff == 0 && rawBin.size >= 131_072) {
            return FlashResult(false, "Reset-vector safety guard blocked flash (offset 0x0 / cs 0x0)")
        }

        val rom = if (isShin) shindengenAutoChecksum(rawBin) else keihinAutoChecksum(rawBin, csOff)

        onStatus("Connecting to ECU...")
        val info = attachAndReadInfo(link)
        if (!info.connected) return FlashResult(false, "ECU did not respond to wake/init")

        // Pre-write & Erase
        onStatus("Unlocking & erasing ECU...")
        if (!isShin) {
            OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_I1, 800L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_I2, 800L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 600L)
            repeat(10) { delay(timings.countdownStepMs) }

            var c2Ok = false
            repeat(4) {
                val r = OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_C2, 800L)
                if (r != null && r.size >= 4 && (r[3].toInt() and 0xFF) != 0xF0) c2Ok = true
                if (c2Ok) return@repeat
                delay(100L)
            }
            OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_C3, 800L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 600L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_C11, 800L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 600L)
            val c14 = OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_C14, 800L)
            val c14St = if (c14 != null && c14.size >= 4) c14[3].toInt() and 0xFF else -1
            if (c14St !in setOf(0, 15)) return FlashResult(false, "Keihin C14 rejected (status=\$c14St)")

            val eraseAck = OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_ERASE, 3_000L)
            if (eraseAck == null || eraseAck.size < 4 || (eraseAck[3].toInt() and 0xFF) != 0) {
                return FlashResult(false, "Keihin ERASE failed")
            }
            delay(if (!fastFlash && rom.size <= 65_536) minOf(timings.eraseSettleMs, 250L) else timings.eraseSettleMs)

            var started = false
            for (poll in 1..20) {
                if (poll % 4 == 0) OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
                val st = OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_START, 800L)
                val code = if (st != null && st.size >= 4) st[3].toInt() and 0xFF else -1
                if (code == 250) return FlashResult(false, "ECU locked (status 250)")
                if (code == 0 || code == 15) {
                    started = true
                    break
                }
                delay(150L)
            }
            if (!started) return FlashResult(false, "Keihin START timed out")
            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
        } else {
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_I1, 800L)
            delay(30L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_I2, 800L)
            repeat(10) { delay(timings.countdownStepMs) }

            var unlocked = false
            for (attempt in 1..12) {
                val seedReply = OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_SEED, 800L)
                if (seedReply != null && seedReply.size >= 6) {
                    val sh = seedReply[4].toInt() and 0xFF
                    val sl = seedReply[5].toInt() and 0xFF
                    val primary = if (forceRecoveryMode) shindengenRecoveryKey(rom, sh, sl) else shindengenWriteKey(rom, sh, sl)
                    val secondary = if (forceRecoveryMode) shindengenWriteKey(rom, sh, sl) else shindengenRecoveryKey(rom, sh, sl)
                    for (k in listOf(primary, secondary)) {
                        if (!k.success) continue
                        val ack = OtgUsbManager.xfer(link, HondaKLineProtocol.buildShinSendKeyFrame(k.keyHigh, k.keyLow), 800L)
                        if (ack != null && ack.size >= 4 && (ack[3].toInt() and 0xFF) == 0) {
                            unlocked = true
                            break
                        }
                    }
                    if (unlocked) break
                }
                delay(150L)
            }
            if (!unlocked) return FlashResult(false, "Shindengen Seed-Key unlock failed")

            OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_C1, 800L)
            delay(40L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_C11, 800L)
            delay(40L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_C14, 800L)
            delay(40L)
            val eraseAck = OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_ERASE, 3_000L)
            if (eraseAck == null || eraseAck.size < 4 || (eraseAck[3].toInt() and 0xFF) != 0) {
                return FlashResult(false, "Shindengen ERASE failed")
            }
            delay(timings.eraseSettleMs)

            var started = false
            for (poll in 1..60) {
                if (poll % 5 == 0) OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
                val st = OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_START, 800L)
                val code = if (st != null && st.size >= 4) st[3].toInt() and 0xFF else -1
                if (code == 0 || code == 15) {
                    started = true
                    break
                }
                delay(150L)
            }
            if (!started) return FlashResult(false, "Shindengen START timed out")
        }

        // Write flash blocks
        var et = detected.ecuType
        var chunkSize = if (et == 1) 64 else 128
        var addrStep = if (chunkSize == 64) 4 else 8
        var hdr0 = if (isShin) 0x7C else 0x7E
        var hdr1 = if (chunkSize == 64) 0x4B else 0x8B
        var hdr2 = if (isShin) 0x02 else 0x01
        val skipBlanks = ((isShin && (fastFlash || et >= 3)) || (!isShin && et != 1 && fastFlash)) && !forceRecoveryMode
        val preDelay = when {
            isShin -> if (fastFlash) 80L else 150L
            et == 1 -> if (timings.keihinFinalizeStepMs > 0) (if (fastFlash) 6L else 15L) else 0L
            else -> if (timings.keihinFinalizeStepMs > 0) (if (fastFlash) 8L else 20L) else 0L
        }

        val totalChunks = rom.size / chunkSize
        val lastBlockAddr16 = (totalChunks - 1) * addrStep
        if (lastBlockAddr16 > 0xFFFF) return FlashResult(false, "Last block address exceeds 16-bit limit")

        var chunk = startOff / chunkSize
        var addr = (startOff / 16) and 0xFFFF
        var retries = 0
        var written = 0

        onStatus("Writing flash blocks...")
        while (chunk < totalChunks) {
            val fileOff = chunk * chunkSize
            if (skipBlanks && isAllBlankChunk(rom, fileOff, chunkSize)) {
                chunk++
                addr = (chunk * addrStep) and 0xFFFF
                onProgress(chunk, totalChunks)
                continue
            }

            val nextChunk = chunk + 1
            val nextAddr = if (nextChunk >= totalChunks) 0 else (nextChunk * addrStep) and 0xFFFF
            if (preDelay > 0L) delay(preDelay)

            val pkt = buildWriteBlockPacket(hdr0, hdr1, hdr2, addr, nextAddr, rom, fileOff, chunkSize)
            val reply = OtgUsbManager.xfer(link, pkt, listenMs = 1_200L)

            if (reply == null && et == 0 && chunk == startOff / chunkSize && chunkSize == 128) {
                // Auto-switch Keihin unknown type from 128B to 64B on first chunk failure
                et = 1
                chunkSize = 64
                addrStep = 4
                hdr1 = 0x4B
                chunk = startOff / 64
                addr = (chunk * 4) and 0xFFFF
                continue
            }

            if (reply != null && (reply.size == 5 || (reply.size == 4 && (reply[2].toInt() and 0xFF) == 0))) {
                if (chunkSize == 64 && (chunk + 1) % 2 == 0) {
                    OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_FLUSH, 600L)
                    delay(100L)
                } else if (isShin) {
                    delay(12L)
                }
                chunk = nextChunk
                addr = nextAddr
                retries = 0
                written++
                onProgress(chunk, totalChunks)
                continue
            }

            if (reply != null && reply.size == 7) {
                val b2 = reply[2].toInt() and 0xFF
                val b3 = reply[3].toInt() and 0xFF
                val b4 = reply[4].toInt() and 0xFF
                val b5 = reply[5].toInt() and 0xFF
                val echoedAddr = (b4 shl 8) or b5
                val isRetryable = (b4 == 0 && b5 == 0) ||
                    (b2 == 0x06 && b3 == 0x03 && (echoedAddr == nextAddr || echoedAddr == addr))
                if (isRetryable && retries < 5) {
                    retries++
                    OtgUsbManager.drainInputBuffer(link)
                    delay(if (b4 == 0 && b5 == 0) 40L else minOf(120L * retries, 480L))
                    continue
                }
                return FlashResult(false, "Write block rejected addr=0x\${addr.toString(16)} next=0x\${nextAddr.toString(16)} b2=\$b2 b3=\$b3", written, totalChunks)
            }

            if (retries < 3) {
                retries++
                OtgUsbManager.drainInputBuffer(link)
                delay(60L)
                continue
            }
            return FlashResult(false, "Write block timeout at chunk \$chunk / \$totalChunks", written, totalChunks)
        }

        // Finalize, Verify & Reset ECU
        onStatus("Finalizing & verifying checksum...")
        if (!isShin) {
            if (chunkSize == 64) {
                OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_FLUSH, 600L)
                delay(100L)
            }
            val effStep = if (!fastFlash && rom.size > 65_536) maxOf(timings.keihinFinalizeStepMs, 1_000L) else timings.keihinFinalizeStepMs
            for (cmd in listOf(HondaKLineProtocol.KEIHIN_STEP8, HondaKLineProtocol.KEIHIN_STEP9, HondaKLineProtocol.KEIHIN_STEP10, HondaKLineProtocol.KEIHIN_STEP12)) {
                OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
                OtgUsbManager.xfer(link, cmd, 800L)
                delay(effStep)
            }
            var verified = false
            repeat(3) {
                OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
                val v = OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_STEP13, 800L)
                if (v != null && v.size >= 4 && (v[3].toInt() and 0xFF) in setOf(15, 13)) verified = true
                if (verified) return@repeat
                delay(200L)
            }
            OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_TRANSFER_EXIT, 800L)
            delay(200L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.KEIHIN_ECU_RESET, 800L)
            return FlashResult(verified, if (verified) "Keihin flash complete" else "Keihin verify warning", written, totalChunks)
        } else {
            val step = timings.shinFinalizeStepMs
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_STEP8, 800L); delay(step)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_STEP9, 800L); delay(step)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_STEP10, 800L); delay(step)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_STEP12, 800L); delay(step * 3)
            var verified = false
            for (poll in 1..12) {
                if (poll % 3 == 0) OtgUsbManager.xfer(link, HondaKLineProtocol.CMD_KA_KEIHIN, 500L)
                val v = OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_STEP13, 800L)
                if (v != null && v.size >= 4 && (v[3].toInt() and 0xFF) in setOf(15, 13, 0)) {
                    verified = true
                    break
                }
                delay(200L)
            }
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_TRANSFER_EXIT, 800L)
            delay(200L)
            OtgUsbManager.xfer(link, HondaKLineProtocol.SHIN_ECU_RESET, 800L)
            return FlashResult(verified, if (verified) "Shindengen flash complete" else "Shindengen verify warning", written, totalChunks)
        }
    }
}
`;

const KOTLIN_MODULES: Record<HondaKotlinModuleName, string> = {
  'UsbSerialAdapterCatalog.kt': USB_SERIAL_ADAPTER_CATALOG_KT,
  'OtgUsbManager.kt': OTG_USB_MANAGER_KT,
  'HondaKLineProtocol.kt': HONDA_KLINE_PROTOCOL_KT,
  'HondaEcuFlasher.kt': HONDA_ECU_FLASHER_KT,
};

export function getHondaOtgKotlinModule(
  key: string,
  moduleName: HondaKotlinModuleName
): string {
  if (!verifyVaultKey(key)) {
    throw new Error('ACCESS_DENIED: Invalid security key for Honda OTG Kotlin spec vault');
  }
  return KOTLIN_MODULES[moduleName];
}

export function getAllHondaOtgKotlinModules(
  key: string
): Record<HondaKotlinModuleName, string> {
  if (!verifyVaultKey(key)) {
    throw new Error('ACCESS_DENIED: Invalid security key for Honda OTG Kotlin spec vault');
  }
  return { ...KOTLIN_MODULES };
}
