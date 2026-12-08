/**
 * WhatsApp message templates for Affiliate Gadget platform
 */

export function otpMessage(
  code: string,
  purposeText: string,
  expireMinutes = 5
): string {
  const isWithdrawal =
    purposeText.toLowerCase().includes('penarikan') ||
    purposeText.toLowerCase().includes('withdraw')
  const isAdminAction =
    purposeText.toLowerCase().includes('admin') ||
    purposeText.toLowerCase().includes('perubahan data')

  if (isAdminAction) {
    return `*AFFILIATE GADGET*
_Otorisasi Perubahan Data Superadmin_
━━━━━━━━━━━━━━━━━━━━

Halo Superadmin,
Sistem mendeteksi permintaan perubahan data di platform.
Gunakan kode OTP berikut untuk menyetujui aksi ini:

🔐 *Kode OTP:* *${code}*

⏱️ Berlaku selama *${expireMinutes} menit*.

⚠️ *Peringatan Keamanan:*
Aksi perubahan data hanya dapat diselesaikan dengan kode ini. Jika Anda tidak merasa melakukan aksi ini, segera amankan akun Anda.`
  }

  if (isWithdrawal) {
    return `*AFFILIATE GADGET*
_Otorisasi Keamanan Penarikan Dana_
━━━━━━━━━━━━━━━━━━━━

Halo,
Berikut kode OTP keamanan untuk otorisasi penarikan saldo toko:

🔐 *Kode OTP:* *${code}*

⏱️ Berlaku selama *${expireMinutes} menit*.

⚠️ *Peringatan Keamanan:*
Kode ini SANGAT RAHASIA untuk pencairan dana ke rekening bank. JANGAN PERNAH memberikan kode ini kepada siapa pun termasuk staf Affiliate Gadget.`
  }

  // Anti-spam: natural greeting/closing variation & short unique ref so consecutive OTPs are never byte-identical
  const refCode = Math.random().toString(36).slice(2, 6).toUpperCase()
  const greetings = [
    'Halo Kak,',
    'Hai Kak,',
    'Selamat datang di Affiliate Gadget,',
  ]
  const closings = [
    'Jangan bagikan kode ini kepada siapa pun demi keamanan akun Anda.',
    'Mohon jaga kerahasiaan kode ini dan jangan diberikan ke pihak lain.',
    'Kode bersifat rahasia, jangan berikan kepada siapa pun termasuk staf kami.',
  ]
  const pickIdx = parseInt(code.slice(-1), 10) || 0
  const greeting = greetings[pickIdx % greetings.length]
  const closing = closings[pickIdx % closings.length]

  return `*AFFILIATE GADGET* - Verifikasi ${purposeText}

${greeting}
Gunakan kode OTP berikut untuk melanjutkan ${purposeText}:

Kode OTP: *${code}*

Berlaku ${expireMinutes} menit. ${closing}
(Ref: ${refCode})`
}

export function orderCreatedMessage(
  customerName: string,
  orderNumber: string,
  totalFormatted: string,
  deadline: string
): string {
  return `*AFFILIATE GADGET*
_Notifikasi Pesanan Baru_
━━━━━━━━━━━━━━━━━━━━

Halo Kak *${customerName}*,
Pesanan Anda telah berhasil dibuat dan siap diproses:

📋 *No. Pesanan:* #${orderNumber}
💰 *Total Tagihan:* ${totalFormatted}
⏳ *Batas Waktu Pembayaran:* ${deadline}

Silakan selesaikan pembayaran agar pesanan dapat segera disiapkan oleh gerai toko fisik kami.

Terima kasih telah berbelanja di Affiliate Gadget!`
}

export function paymentVerifiedMessage(
  customerName: string,
  orderNumber: string,
  storeName: string
): string {
  return `*AFFILIATE GADGET*
_Pembayaran Terverifikasi_
━━━━━━━━━━━━━━━━━━━━

Halo Kak *${customerName}*,
Pembayaran untuk pesanan *#${orderNumber}* telah *BERHASIL* diverifikasi.

🏬 *Gerai Toko:* ${storeName}
📦 *Status:* Unit sedang dipersiapkan dan melewati proses QC fisik toko.

Nomor resi kurir akan otomatis kami kirimkan begitu paket diserahkan ke kurir ekspedisi. Terima kasih!`
}

export function orderShippedMessage(
  customerName: string,
  orderNumber: string,
  courier: string,
  awb: string,
  trackUrl: string
): string {
  return `*AFFILIATE GADGET*
_Paket Sedang Dikirim_
━━━━━━━━━━━━━━━━━━━━

Halo Kak *${customerName}*,
Paket pesanan *#${orderNumber}* sedang dalam perjalanan menuju alamat Anda:

🚚 *Kurir:* ${courier}
📄 *No. Resi (AWB):* ${awb}

📍 *Lacak Pengiriman Langsung:*
${trackUrl}

Paket Anda terlindungi 100% asuransi pengiriman resmi. Mohon pastikan penerima dapat dihubungi oleh kurir. Terima kasih!`
}

export function orderDeliveredMessage(
  customerName: string,
  orderNumber: string
): string {
  return `*AFFILIATE GADGET*
_Paket Telah Tiba_
━━━━━━━━━━━━━━━━━━━━

Halo Kak *${customerName}*,
Kurir melaporkan bahwa pesanan *#${orderNumber}* telah tiba di tujuan.

🛡️ *Langkah Selanjutnya:*
1. Periksa kelengkapan fisik unit gadget & paket bonus Anda.
2. Buka aplikasi dan klik *"Konfirmasi Pesanan Diterima"*.
3. Garansi 30 Hari Ganti Unit Baru akan otomatis aktif setelah konfirmasi penerimaan.

Terima kasih atas kepercayaan Anda berbelanja di Affiliate Gadget!`
}

export function orderCompletedMessage(
  customerName: string,
  orderNumber: string
): string {
  return `*AFFILIATE GADGET*
_Pesanan Selesai_
━━━━━━━━━━━━━━━━━━━━

Halo Kak *${customerName}*,
Transaksi untuk pesanan *#${orderNumber}* telah *SELESAI*.

🛡️ *Garansi Toko 30 Hari Aktif:*
Unit gadget Anda kini terlindungi garansi resmi toko. Simpan nomor pesanan ini sebagai bukti jika sewaktu-waktu membutuhkan konsultasi purna jual atau klaim garansi.

Terima kasih telah berbelanja di Affiliate Gadget!`
}

export function newDeviceAlertMessage(
  name: string,
  device: string,
  ip: string,
  location: string,
  revokeUrl?: string
): string {
  let msg = `*AFFILIATE GADGET*
_Peringatan Keamanan Akun_
━━━━━━━━━━━━━━━━━━━━

Halo *${name}*,
Terdeteksi aktivitas login baru pada akun Affiliate Gadget Anda:

📱 *Perangkat:* ${device}
📍 *Lokasi:* ${location}
🌐 *IP Address:* ${ip}
⏰ *Waktu:* ${new Date().toLocaleString('id-ID')} WIB`

  if (revokeUrl) {
    msg += `\n\nJika ini bukan Anda, segera amankan akun Anda di sini:\n${revokeUrl}`
  }

  return msg
}
