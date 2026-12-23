// ============================================================================
// SECURE VAULT CONTAINER FOR ANDROID KOTLIN KEEHIN 48KB OTG FLASHER (KEY 612000)
// ============================================================================

const SECURE_VAULT_KEY = '612000';

function verifyVaultKey(key: string): boolean {
  return typeof key === 'string' && key.trim() === SECURE_VAULT_KEY;
}

const KEEHIN_48K_OTG_KOTLIN_CODE = `
import com.hoho.android.usbserial.driver.UsbSerialPort
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.IOException

object Keihin48KOtgFlasher {

    // 1. ชุดคำสั่งเข้าโหมดเขียน + ลบ ROM (10400 bps)
    private val INIT_ERASE_SEQ = listOf(
        "FE04728C" to "0E0472",
        "7205710018" to "020F71",
        "720500F099" to "020400",
        "7D08010250474D94" to "0D050200", // PGM
        "7D0801032D4649BB" to "0D050300", // -FI
        "7E060101007A" to "0E0501",
        "7E0501027A" to "0E070200",
        "7E070103000077" to "0E050300",
        "7E060101007A" to "0E050110",
        "7E0B010B000000FFFFFF6E" to "0E050B00",
        "7E060101007A" to "0E050120",
        "7E07010E0190DB" to "0E040EE0",
        "7E060104FF78" to "0E050400",       // ลบ ROM
        "7E05010577" to "0E050500",
        "7E060101007A" to "0E050130"        // พร้อมเขียน
    )

    // 2. ชุดคำสั่งปิดงานและรีเซ็ตกล่อง
    private val FINALIZE_SEQ = listOf(
        "7E05010874" to "0E050800",
        "7E060101007A" to "0E050140",
        "7E05010973" to "0E050900",
        "7E060101007A" to "0E050150",
        "7E05010A72" to "0E050A00",
        "7E060101007A" to "0E050150",
        "7E05010C70" to "0E050C00",
        "7E060101007A" to "0E05010F",
        "7E05010D6F" to "0E050D0F"
    )

    /**
     * ฟังก์ชันหลัก: สั่งอัดไฟล์ 48KB ลงกล่องผ่านพอร์ต USB OTG โดยตรง
     */
    suspend fun flash48KB(
        port: UsbSerialPort,
        rawBin: ByteArray,
        autoFixChecksum: Boolean = true,
        skipEmptyBlocks: Boolean = true,
        onProgress: (percent: Int, status: String) -> Unit
    ) = withContext(Dispatchers.IO) {
        if (rawBin.size != 49152) {
            throw IllegalArgumentException("ขนาดไฟล์ต้องเป็น 48KB (49,152 ไบต์) เท่านั้น")
        }

        // แก้ Checksum ตำแหน่ง 0x7600
        val binData = if (autoFixChecksum) fixChecksum48KB(rawBin) else rawBin.copyOf()
        onProgress(1, "เตรียมไฟล์ & ตรวจสอบ Checksum เรียบร้อย")

        // ตั้งค่าพอร์ต OTG ที่ 10400 bps (8-N-1)
        port.setParameters(10400, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE)
        port.purgeHwBuffers(true, true)

        // ขั้นตอนที่ 0: Fast Init ปลุกกล่อง (ดึง Low 70ms -> High 120ms)
        onProgress(3, "ปลุกกล่อง Fast Init (70ms / 120ms)...")
        performFastInit(port)

        // ขั้นตอนที่ 1: เข้าโหมดเขียนและลบ ROM
        for ((index, pair) in INIT_ERASE_SEQ.withIndex()) {
            val (cmdHex, expectHex) = pair
            val timeout = if (cmdHex == "7E060104FF78") 5000 else 1200 // ลบ ROM รอนานขึ้น
            val rxBytes = sendAndReceiveKLine(port, hexToBytes(cmdHex), timeout)
            val rxHex = bytesToHex(rxBytes)

            if (!rxHex.startsWith(expectHex)) {
                throw IOException("ติดขั้นตอน $cmdHex | คาดหวัง: $expectHex แต่ได้: \${rxHex.ifEmpty { "Timeout" }}")
            }
            val pct = 5 + ((index + 1) * 10 / INIT_ERASE_SEQ.size)
            onProgress(pct, "ปลุก & ลบ ROM [\${index + 1}/\${INIT_ERASE_SEQ.size}] OK")
        }

        // ขั้นตอนที่ 2: อัดข้อมูลทีละ 128 ไบต์ (ช่วง 0x4000 - 0xBFFF)
        val startAddr = 0x4000
        val endAddr = 0xC000
        val chunkSize = 128
        val totalBlocks = (endAddr - startAddr) / chunkSize // 256 บล็อก

        for (blockIdx in 0 until totalBlocks) {
            val addr = startAddr + (blockIdx * chunkSize)
            val chunk = binData.copyOfRange(addr, addr + chunkSize)

            // ข้ามบล็อกว่าง 0xFF ทั้งหมดเพื่อความเร็ว
            if (skipEmptyBlocks && chunk.all { it == 0xFF.toByte() }) {
                continue
            }

            val pkt139 = buildWritePacket139(addr, chunk)
            val rxBytes = sendAndReceiveKLine(port, pkt139, 1500)
            val rxHex = bytesToHex(rxBytes)

            if (!rxHex.startsWith("0E050600")) {
                throw IOException("อัดไม่ผ่านที่ Address 0x\${addr.toString(16).uppercase()} (ตอบกลับ: \$rxHex)")
            }

            val pct = 15 + ((blockIdx + 1) * 75 / totalBlocks)
            onProgress(pct, "กำลังอัด 0x\${addr.toString(16).uppercase()} (\${blockIdx + 1}/\$totalBlocks)")
        }

        // ขั้นตอนที่ 3: ปิดงานและรีเซ็ตกล่อง
        for ((index, pair) in FINALIZE_SEQ.withIndex()) {
            val (cmdHex, expectHex) = pair
            val rxBytes = sendAndReceiveKLine(port, hexToBytes(cmdHex), 1500)
            val rxHex = bytesToHex(rxBytes)

            if (!rxHex.startsWith(expectHex)) {
                throw IOException("ปิดงานไม่สำเร็จที่ \$cmdHex (ได้: \$rxHex)")
            }
            val pct = 92 + ((index + 1) * 8 / FINALIZE_SEQ.size)
            onProgress(pct, "ปิดงาน [\${index + 1}/\${FINALIZE_SEQ.size}] OK")
        }

        onProgress(100, "อัดไฟล์สำเร็จ 100%! ปิด-เปิดสวิตช์กุญแจได้เลย")
    }

    private suspend fun performFastInit(port: UsbSerialPort) {
        try {
            port.setBreak(false)
            delay(100)
            port.setBreak(true)
            delay(70)
            port.setBreak(false)
            delay(120)
        } catch (e: Exception) {
            port.setParameters(130, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE)
            port.write(byteArrayOf(0x00), 200)
            delay(75)
            port.setParameters(10400, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE)
            delay(120)
        }
        port.purgeHwBuffers(true, true)
        val trash = ByteArray(64)
        port.read(trash, 30)
    }

    private fun sendAndReceiveKLine(
        port: UsbSerialPort,
        txBytes: ByteArray,
        timeoutMs: Int
    ): ByteArray {
        port.write(txBytes, 500)
        val rxList = ArrayList<Byte>()
        val tempBuf = ByteArray(256)
        val startTime = System.currentTimeMillis()

        while (System.currentTimeMillis() - startTime < timeoutMs) {
            val len = port.read(tempBuf, 50)
            if (len > 0) {
                for (i in 0 until len) {
                    rxList.add(tempBuf[i])
                }
                if (rxList.size > txBytes.size + 1) {
                    val replyLen = rxList[txBytes.size + 1].toInt() and 0xFF
                    if (rxList.size >= txBytes.size + replyLen) {
                        break
                    }
                }
            }
        }
        return if (rxList.size > txBytes.size) {
            rxList.subList(txBytes.size, rxList.size).toByteArray()
        } else {
            ByteArray(0)
        }
    }

    private fun buildWritePacket139(address: Int, chunk128: ByteArray): ByteArray {
        val pkt = ByteArray(139)
        pkt[0] = 0x7E.toByte()
        pkt[1] = 0x8B.toByte()
        pkt[2] = 0x01.toByte()
        pkt[3] = 0x06.toByte()
        pkt[4] = ((address shr 16) and 0xFF).toByte()
        pkt[5] = ((address shr 8) and 0xFF).toByte()
        pkt[6] = (address and 0xFF).toByte()
        pkt[7] = 0x00
        pkt[8] = 0x00
        pkt[9] = 0x80.toByte()
        System.arraycopy(chunk128, 0, pkt, 10, 128)
        pkt[138] = calcPacketChecksum(pkt, 138)
        return pkt
    }

    private fun fixChecksum48KB(binFile: ByteArray): ByteArray {
        val data = binFile.copyOf()
        val ckOffset = 0x7600
        data[ckOffset] = 0x00
        data[ckOffset + 1] = 0x00

        var sum16 = 0
        for (i in 0x4000 until 0xC000 step 2) {
            val word = ((data[i].toInt() and 0xFF) shl 8) or (data[i + 1].toInt() and 0xFF)
            sum16 = (sum16 + word) and 0xFFFF
        }
        val fixVal = (0x10000 - sum16) and 0xFFFF
        data[ckOffset] = ((fixVal shr 8) and 0xFF).toByte()
        data[ckOffset + 1] = (fixVal and 0xFF).toByte()
        return data
    }

    private fun calcPacketChecksum(bytes: ByteArray, length: Int): Byte {
        var sum = 0
        for (i in 0 until length) {
            sum = (sum + (bytes[i].toInt() and 0xFF)) and 0xFF
        }
        return ((0x100 - sum) and 0xFF).toByte()
    }

    private fun hexToBytes(hex: String): ByteArray {
        return ByteArray(hex.length / 2) { i ->
            hex.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }
    }

    private fun bytesToHex(bytes: ByteArray): String {
        return bytes.joinToString("") { "%02X".format(it) }
    }
}
`;

export function getKeihin48KotlinFlasherSource(key: string): string {
  if (!verifyVaultKey(key)) {
    throw new Error('ACCESS_DENIED: Invalid security key for Keihin48 Kotlin vault');
  }
  return KEEHIN_48K_OTG_KOTLIN_CODE;
}
