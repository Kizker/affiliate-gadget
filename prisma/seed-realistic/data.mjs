const U = (id, w = 800) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80`

export const IMG = {
  phoneApple: ['1511707171634-5f897ff02aa9', '1580910051074-3eb694886505', '1592750475338-74b7b21085ab', '1678685888221-cda773a3dcdb', '1565849904461-04a58ad377e0', '1605236453806-6ff36851218e', '1567581935884-3349723552ca', '1585060544812-6b45742d762f', '1574944985070-8f3ebc6b79d2', '1592899677977-9c10ca588bbd', '1616348436168-de43ad0db179', '1510557880182-3d4d3cba35a5', '1556656793-08538906a9f8', '1512499617640-c74ae3a79d37', '1551650975-87deedd944c3', '1601972599720-36938d4ecd31', '1591337676887-a217a6970a8a'].map((i) => U(i)),
  phoneSamsung: ['1610945265064-0e34e5519bbf', '1610792516307-ea5acd9c3b00'].map((i) => U(i)).concat(['/images/banners/samsung-mobile-hero.jpg', '/images/banners/samsung-hero-flagship.jpg']),
  phoneAndroid: ['1546054454-aa26e2b734c7', '1601784551446-20c9e07cdbdb', '1598327105666-5b89351aff97', '1621330396173-e41b1cafd17f', '1567581935884-3349723552ca'].map((i) => U(i)),
  audio: ['1583394838336-acd977736f90', '1505740420928-5e560c06d30e', '1572569511254-d8f925fe2cbb', '1606220588913-b3aacb4d2f46', '1600294037681-c80b4cb5b434', '1603351154351-5e2d0600bb77'].map((i) => U(i)),
  watch: ['1523275335684-37898b6baf30', '1546868871-7041f2a55e12', '1575311373937-040b8e1fd5b6'].map((i) => U(i)),
  laptop: ['1517336714731-489689fd1ca8', '1496181133206-80ce9b88a853', '1541807084-5c52b6b3adef', '1611186871348-b1ce696e52c9', '1593642632559-0c6d3fc62b89'].map((i) => U(i)),
  tablet: ['1544244015-0df4b3ffc6b0', '1561154464-82e9adf32764', '1585790050230-5dd28404ccb9', '1589739900243-4b52cd9b104e'].map((i) => U(i)),
  workshop: ['1563770660941-20978e870e26', '1581092160607-ee22621dd758', '1597872200969-2b65d56bd16b', '1518770660439-4636190af475', '1581091226825-a6a2a5aee158', '1604754742629-3e5728249d73', '1472851294608-062f824d29cc', '1556742049-0cfed4f6a45d'].map((i) => U(i, 1000)),
  storeBanner: ['1472851294608-062f824d29cc', '1556742049-0cfed4f6a45d'].map((i) => U(i, 1200)),
  localBanner: ['/images/service/service-wtc.jpg', '/images/service/service-roxy.jpg', '/images/service/service-medan.jpg', '/images/service/service-jogja.jpg', '/images/service/service-bec.jpg', '/images/hero-slide-1.jpg', '/images/hero-slide-2.jpg', '/images/hero-slide-3.jpg'],
  adBanner: ['/images/banners/samsung-hero-flagship.jpg', '/images/banners/samsung-campaign-banner.jpg', '/images/banners/samsung-mobile-hero.jpg', '/images/banners/samsung-vision-ai.jpg', '/images/hero-slide-1.jpg', '/images/hero-slide-2.jpg', '/images/hero-slide-3.jpg'],
  avatar: ['1535713875002-d1d0cf377fde', '1494790108377-be9c29b29330', '1570295999919-56ceb5ecca61', '1438761681033-6461ffad8d80', '1507003211169-0a1dd7228f2d', '1534528741775-53994a69daeb', '1500648767791-00dcc994a43e', '1544005313-94ddf0286df2', '1519085360753-af0119f7cbe7', '1517841905240-472988babdf9', '1522075469751-3a6694fb2f61', '1548142813-c348350df52b', '1472099645785-5658abf4ff4e', '1567532939604-b6b5b0db2604', '1506794778202-cad84cf45f1d', '1524504388940-b1c1722653e1', '1519345182560-3f2917c472ef', '1529626455594-4ff0802cfb7e', '1513956589380-bad6acb9b9d4', '1531746020798-e6953c6e8e04', '1560250097-0b93528c311a', '1573496359142-b8d87734a5a2', '1580489944761-15a19d654956', '1573497019940-1c28c88b4f3e', '1559526324-4b87b5e36e44', '1488426862026-3ee34a7d66df', '1463453091185-61582044d556', '1492562080023-ab3db95bfbce', '1531123897727-8f129e1688ce', '1554151228-14d9def656e4', '1489424731084-a5d8b219a5bb', '1502685104226-ee32379fefbe', '1547425260-76bcadfb4f2c', '1580518337843-f959e992563b', '1546961329-78bef0414d7c', '1552058544-f2b08422138a', '1521119989659-a83eee488004', '1554727242-741c14fa561c', '1590086782792-42dd2350140d', '1485206412256-701ccc5b93ca', '1583195764036-6dc248ac07d9', '1558203728-00f45181dd84', '1524250502761-1ac6f2e30d43', '1566492031773-4f4e44671857', '1595152772835-219674b2a8a6', '1596075780750-81249df16d19', '1581382575275-97901c2635b7', '1590650153855-d9e808231d41'].map((i) => U(i, 300)),
}

export const CITIES = [
  { city: 'Jakarta Pusat', province: 'DKI Jakarta', zip: '10150', lat: -6.1754, lng: 106.8272, region: 'JKT' },
  { city: 'Jakarta Selatan', province: 'DKI Jakarta', zip: '12430', lat: -6.2615, lng: 106.8106, region: 'JKT' },
  { city: 'Tangerang', province: 'Banten', zip: '15111', lat: -6.1783, lng: 106.6319, region: 'JKT' },
  { city: 'Bekasi', province: 'Jawa Barat', zip: '17141', lat: -6.2383, lng: 106.9756, region: 'JKT' },
  { city: 'Depok', province: 'Jawa Barat', zip: '16411', lat: -6.4025, lng: 106.7942, region: 'JKT' },
  { city: 'Bandung', province: 'Jawa Barat', zip: '40117', lat: -6.9175, lng: 107.6191, region: 'BDG' },
  { city: 'Cimahi', province: 'Jawa Barat', zip: '40521', lat: -6.8722, lng: 107.5425, region: 'BDG' },
  { city: 'Surabaya', province: 'Jawa Timur', zip: '60271', lat: -7.2575, lng: 112.7521, region: 'SBY' },
  { city: 'Sidoarjo', province: 'Jawa Timur', zip: '61211', lat: -7.4478, lng: 112.7183, region: 'SBY' },
  { city: 'Malang', province: 'Jawa Timur', zip: '65111', lat: -7.9666, lng: 112.6326, region: 'MLG' },
  { city: 'Yogyakarta', province: 'DI Yogyakarta', zip: '55222', lat: -7.7956, lng: 110.3695, region: 'JOG' },
  { city: 'Sleman', province: 'DI Yogyakarta', zip: '55511', lat: -7.7325, lng: 110.3556, region: 'JOG' },
  { city: 'Semarang', province: 'Jawa Tengah', zip: '50134', lat: -6.9932, lng: 110.4203, region: 'SMG' },
  { city: 'Medan', province: 'Sumatera Utara', zip: '20112', lat: 3.5952, lng: 98.6722, region: 'MDN' },
  { city: 'Palembang', province: 'Sumatera Selatan', zip: '30126', lat: -2.9761, lng: 104.7754, region: 'PLG' },
  { city: 'Pekanbaru', province: 'Riau', zip: '28116', lat: 0.5071, lng: 101.4478, region: 'PKU' },
  { city: 'Makassar', province: 'Sulawesi Selatan', zip: '90111', lat: -5.1477, lng: 119.4327, region: 'MKS' },
  { city: 'Denpasar', province: 'Bali', zip: '80113', lat: -8.6705, lng: 115.2126, region: 'DPS' },
  { city: 'Pontianak', province: 'Kalimantan Barat', zip: '78111', lat: -0.0263, lng: 109.3425, region: 'PNK' },
  { city: 'Balikpapan', province: 'Kalimantan Timur', zip: '76112', lat: -1.2654, lng: 116.8312, region: 'BPN' },
]

// 12 toko resmi (kode key dipakai untuk email admin toko)
export const STORES = [
  { key: 'roxy', name: 'Affiliate Gadget - Roxy Mas Jakarta', company: 'PT Gadget Jaya Sentosa', ci: 0, addr: 'ITC Roxy Mas Lt. 2 No. 45-47, Jl. KH. Hasyim Ashari, Cideng', owner: true, weight: 5 },
  { key: 'sby', name: 'Affiliate Gadget - WTC Surabaya', company: 'PT Sinar Gadget Nusantara', ci: 7, addr: 'WTC Surabaya Lt. 3 No. 312, Jl. Pemuda No. 27-31', weight: 4 },
  { key: 'bdg', name: 'Affiliate Gadget - BEC Bandung', company: 'PT Digital Niaga Prima', ci: 5, addr: 'Bandung Electronic Center Lt. 1 Blok B-12, Jl. Purnawarman No. 13', weight: 4 },
  { key: 'mdn', name: 'Affiliate Gadget - Plaza Medan Fair', company: 'PT Surya Makmur Gadget', ci: 13, addr: 'Plaza Medan Fair Lt. 3 No. 21, Jl. Jend. Gatot Subroto No. 30', weight: 3 },
  { key: 'jog', name: 'Affiliate Gadget - Jogjatronik Mall', company: 'PT Mega Ponsel Nusantara', ci: 10, addr: 'Jogjatronik Lt. 2 No. 08, Jl. Affandi (Gejayan) No. 1', weight: 3 },
  { key: 'smg', name: 'Affiliate Gadget - Java Mall Semarang', company: 'PT Cahaya Teknologi Semarang', ci: 12, addr: 'Java Mall Lt. 2 No. 17, Jl. MT Haryono No. 992', weight: 2 },
  { key: 'mks', name: 'Affiliate Gadget - Panakkukang Makassar', company: 'PT Celebes Gadget Mandiri', ci: 16, addr: 'Mal Panakkukang Lt. 2 No. 14, Jl. Boulevard No. 1', weight: 2 },
  { key: 'dps', name: 'Affiliate Gadget - Denpasar Bali', company: 'PT Dewata Gadget Sejahtera', ci: 17, addr: 'Jl. Teuku Umar No. 88, Dauh Puri Kelod', weight: 2 },
  { key: 'plg', name: 'Affiliate Gadget - PS Mall Palembang', company: 'PT Musi Elektronik Indonesia', ci: 14, addr: 'Palembang Square Lt. 1 No. 33, Jl. POM IX', weight: 2 },
  { key: 'mlg', name: 'Affiliate Gadget - Malang Town Square', company: 'PT Arema Teknologi Prima', ci: 9, addr: 'Matos Lt. 2 No. 19, Jl. Veteran No. 2', weight: 2 },
  { key: 'pku', name: 'Affiliate Gadget - SKA Pekanbaru', company: 'PT Riau Gadget Utama', ci: 15, addr: 'Mal SKA Lt. 1 No. 27, Jl. Soekarno Hatta', weight: 1 },
  { key: 'pnk', name: 'Affiliate Gadget - Ayani Pontianak', company: 'PT Khatulistiwa Digital', ci: 18, addr: 'Ayani Mega Mall Lt. 2 No. 11, Jl. A. Yani', weight: 1 },
]

// [brand, model, category, harga second, ram/storage opsi, chip, layar, baterai, kamera, imgPool]
const P = (brand, model, category, price, caps, chip, display, battery, camera, pool) => ({ brand, model, category, price, caps, chip, display, battery, camera, pool })
export const CATALOG = [
  P('Apple', 'iPhone 11', 'Smartphone', 4600000, [['4GB', '64GB'], ['4GB', '128GB']], 'Apple A13 Bionic', '6.1" Liquid Retina', '3110 mAh', '12MP Dual', 'phoneApple'),
  P('Apple', 'iPhone 12', 'Smartphone', 6200000, [['4GB', '64GB'], ['4GB', '128GB']], 'Apple A14 Bionic', '6.1" Super Retina XDR', '2815 mAh', '12MP Dual', 'phoneApple'),
  P('Apple', 'iPhone 12 Pro Max', 'Smartphone', 9800000, [['6GB', '128GB'], ['6GB', '256GB']], 'Apple A14 Bionic', '6.7" Super Retina XDR', '3687 mAh', '12MP Triple + LiDAR', 'phoneApple'),
  P('Apple', 'iPhone 13', 'Smartphone', 8200000, [['4GB', '128GB'], ['4GB', '256GB']], 'Apple A15 Bionic', '6.1" Super Retina XDR', '3240 mAh', '12MP Dual', 'phoneApple'),
  P('Apple', 'iPhone 13 Pro', 'Smartphone', 11500000, [['6GB', '128GB'], ['6GB', '256GB']], 'Apple A15 Bionic', '6.1" ProMotion 120Hz', '3095 mAh', '12MP Triple', 'phoneApple'),
  P('Apple', 'iPhone 14', 'Smartphone', 10300000, [['6GB', '128GB'], ['6GB', '256GB']], 'Apple A15 Bionic', '6.1" Super Retina XDR', '3279 mAh', '12MP Dual', 'phoneApple'),
  P('Apple', 'iPhone 14 Pro Max', 'Smartphone', 15900000, [['6GB', '256GB'], ['6GB', '512GB']], 'Apple A16 Bionic', '6.7" Dynamic Island 120Hz', '4323 mAh', '48MP Triple', 'phoneApple'),
  P('Apple', 'iPhone 15', 'Smartphone', 12900000, [['6GB', '128GB'], ['6GB', '256GB']], 'Apple A16 Bionic', '6.1" Dynamic Island', '3349 mAh', '48MP Dual', 'phoneApple'),
  P('Apple', 'iPhone 15 Pro Max', 'Smartphone', 18900000, [['8GB', '256GB'], ['8GB', '512GB']], 'Apple A17 Pro', '6.7" ProMotion 120Hz', '4441 mAh', '48MP Triple Titanium', 'phoneApple'),
  P('Samsung', 'Galaxy S21 Ultra', 'Smartphone', 7900000, [['12GB', '256GB']], 'Exynos 2100', '6.8" Dynamic AMOLED 120Hz', '5000 mAh', '108MP Quad', 'phoneSamsung'),
  P('Samsung', 'Galaxy S23', 'Smartphone', 8900000, [['8GB', '128GB'], ['8GB', '256GB']], 'Snapdragon 8 Gen 2', '6.1" Dynamic AMOLED 120Hz', '3900 mAh', '50MP Triple', 'phoneSamsung'),
  P('Samsung', 'Galaxy S24 Ultra', 'Smartphone', 16900000, [['12GB', '256GB'], ['12GB', '512GB']], 'Snapdragon 8 Gen 3', '6.8" QHD+ 120Hz', '5000 mAh', '200MP Quad', 'phoneSamsung'),
  P('Samsung', 'Galaxy Z Flip 5', 'Smartphone', 9500000, [['8GB', '256GB']], 'Snapdragon 8 Gen 2', '6.7" Foldable AMOLED', '3700 mAh', '12MP Dual', 'phoneSamsung'),
  P('Samsung', 'Galaxy Z Fold 5', 'Smartphone', 17500000, [['12GB', '256GB'], ['12GB', '512GB']], 'Snapdragon 8 Gen 2', '7.6" Foldable AMOLED', '4400 mAh', '50MP Triple', 'phoneSamsung'),
  P('Samsung', 'Galaxy A54 5G', 'Smartphone', 3900000, [['8GB', '128GB'], ['8GB', '256GB']], 'Exynos 1380', '6.4" Super AMOLED 120Hz', '5000 mAh', '50MP Triple', 'phoneAndroid'),
  P('Xiaomi', 'Xiaomi 13T Pro', 'Smartphone', 6900000, [['12GB', '256GB']], 'Dimensity 9200+', '6.67" AMOLED 144Hz', '5000 mAh', '50MP Leica Triple', 'phoneAndroid'),
  P('Xiaomi', 'Redmi Note 12 Pro', 'Smartphone', 2900000, [['8GB', '128GB'], ['8GB', '256GB']], 'Dimensity 1080', '6.67" AMOLED 120Hz', '5000 mAh', '50MP Triple', 'phoneAndroid'),
  P('Xiaomi', 'POCO F5 Pro', 'Smartphone', 5200000, [['12GB', '256GB']], 'Snapdragon 8+ Gen 1', '6.67" WQHD+ AMOLED', '5160 mAh', '64MP Triple', 'phoneAndroid'),
  P('Oppo', 'Oppo Find X5 Pro', 'Smartphone', 7400000, [['12GB', '256GB']], 'Snapdragon 8 Gen 1', '6.7" LTPO AMOLED', '5000 mAh', '50MP Hasselblad', 'phoneAndroid'),
  P('Oppo', 'Oppo Reno 10 Pro', 'Smartphone', 5100000, [['12GB', '256GB']], 'Snapdragon 778G', '6.7" AMOLED 120Hz', '4600 mAh', '50MP Triple', 'phoneAndroid'),
  P('Vivo', 'Vivo X90 Pro', 'Smartphone', 8200000, [['12GB', '256GB']], 'Dimensity 9200', '6.78" AMOLED 120Hz', '4870 mAh', '50MP ZEISS Triple', 'phoneAndroid'),
  P('Vivo', 'Vivo V27 5G', 'Smartphone', 3600000, [['8GB', '256GB']], 'Dimensity 7200', '6.78" AMOLED 120Hz', '4600 mAh', '50MP Dual', 'phoneAndroid'),
  P('ASUS', 'ROG Phone 7', 'Smartphone', 9200000, [['16GB', '512GB']], 'Snapdragon 8 Gen 2', '6.78" AMOLED 165Hz', '6000 mAh', '50MP Dual', 'phoneAndroid'),
  P('Realme', 'Realme GT Neo 5', 'Smartphone', 4500000, [['12GB', '256GB']], 'Snapdragon 8+ Gen 1', '6.74" AMOLED 144Hz', '5000 mAh', '50MP Triple', 'phoneAndroid'),
  P('Google', 'Pixel 7 Pro', 'Smartphone', 6900000, [['12GB', '128GB'], ['12GB', '256GB']], 'Google Tensor G2', '6.7" LTPO OLED 120Hz', '5000 mAh', '50MP Triple', 'phoneAndroid'),
  P('Infinix', 'Infinix Zero 30 5G', 'Smartphone', 2700000, [['8GB', '256GB']], 'Dimensity 8020', '6.78" AMOLED 144Hz', '5000 mAh', '108MP Triple', 'phoneAndroid'),
  P('Apple', 'iPad Pro 11" M2', 'Tablet', 12900000, [['8GB', '128GB'], ['8GB', '256GB']], 'Apple M2', '11" Liquid Retina 120Hz', '28.65 Wh', '12MP Wide', 'tablet'),
  P('Apple', 'iPad Air 5', 'Tablet', 8400000, [['8GB', '64GB'], ['8GB', '256GB']], 'Apple M1', '10.9" Liquid Retina', '28.6 Wh', '12MP Wide', 'tablet'),
  P('Samsung', 'Galaxy Tab S8', 'Tablet', 7200000, [['8GB', '128GB'], ['8GB', '256GB']], 'Snapdragon 8 Gen 1', '11" LTPS 120Hz', '8000 mAh', '13MP Dual', 'tablet'),
  P('Xiaomi', 'Xiaomi Pad 6', 'Tablet', 4300000, [['8GB', '128GB'], ['8GB', '256GB']], 'Snapdragon 870', '11" 2.8K 144Hz', '8840 mAh', '13MP', 'tablet'),
  P('Apple', 'MacBook Air M1', 'Laptop', 9900000, [['8GB', '256GB'], ['8GB', '512GB']], 'Apple M1', '13.3" Retina', '49.9 Wh', '720p FaceTime', 'laptop'),
  P('Apple', 'MacBook Air M2', 'Laptop', 13900000, [['8GB', '256GB'], ['16GB', '512GB']], 'Apple M2', '13.6" Liquid Retina', '52.6 Wh', '1080p FaceTime', 'laptop'),
  P('Apple', 'MacBook Pro 14" M2 Pro', 'Laptop', 25900000, [['16GB', '512GB'], ['16GB', '1TB']], 'Apple M2 Pro', '14.2" Liquid Retina XDR', '70 Wh', '1080p FaceTime', 'laptop'),
  P('ASUS', 'ROG Zephyrus G14', 'Laptop', 18500000, [['16GB', '512GB'], ['32GB', '1TB']], 'Ryzen 9 7940HS', '14" QHD+ 165Hz', '76 Wh', '720p', 'laptop'),
  P('Apple', 'AirPods Pro 2', 'Audio', 2900000, [['-', '-']], 'Apple H2', 'ANC + Transparency', '6 jam', 'USB-C / MagSafe', 'audio'),
  P('Apple', 'AirPods 3', 'Audio', 1900000, [['-', '-']], 'Apple H1', 'Spatial Audio', '6 jam', 'Lightning', 'audio'),
  P('Samsung', 'Galaxy Buds2 Pro', 'Audio', 1700000, [['-', '-']], 'Samsung Seamless', 'ANC 24-bit', '5 jam', 'USB-C', 'audio'),
  P('Sony', 'WH-1000XM4', 'Audio', 2800000, [['-', '-']], 'Sony QN1', 'ANC Over-ear', '30 jam', 'USB-C', 'audio'),
  P('Apple', 'Apple Watch Series 8', 'Smartwatch', 4900000, [['-', '41mm'], ['-', '45mm']], 'Apple S8', 'Always-On Retina', '18 jam', 'GPS + Cellular', 'watch'),
  P('Apple', 'Apple Watch SE 2', 'Smartwatch', 3100000, [['-', '40mm'], ['-', '44mm']], 'Apple S8', 'Retina LTPO', '18 jam', 'GPS', 'watch'),
  P('Samsung', 'Galaxy Watch 6', 'Smartwatch', 2900000, [['-', '40mm'], ['-', '44mm']], 'Exynos W930', 'Super AMOLED', '425 mAh', 'Bluetooth/LTE', 'watch'),
]

export const COLORS = {
  Apple: ['Midnight', 'Starlight', 'Blue', 'Natural Titanium', 'Space Gray', 'Silver'],
  Samsung: ['Phantom Black', 'Cream', 'Lavender', 'Graphite', 'Titanium Gray'],
  default: ['Hitam', 'Putih', 'Biru', 'Hijau', 'Abu-abu'],
}

export const FIRST_M = ['Budi', 'Agus', 'Hendra', 'Doni', 'Fajar', 'Bayu', 'Eko', 'Arif', 'Rizky', 'Galih', 'Bambang', 'Aditya', 'Ilham', 'Yoga', 'Hadi', 'Andi', 'Reza', 'Dimas', 'Rian', 'Kevin', 'Fauzan', 'Wahyu', 'Teguh', 'Joko', 'Surya', 'Ferry', 'Rangga', 'Dedi', 'Irfan', 'Taufik']
export const FIRST_F = ['Dewi', 'Siti', 'Maya', 'Rina', 'Nurul', 'Dian', 'Ratna', 'Mega', 'Winda', 'Indah', 'Tri', 'Yuni', 'Desi', 'Putri', 'Anisa', 'Fitri', 'Intan', 'Lestari', 'Sari', 'Ayu', 'Nadia', 'Citra', 'Wulan', 'Laras', 'Amelia', 'Bella', 'Salsa', 'Rahma', 'Vina', 'Tiara']
export const LAST = ['Santoso', 'Wijaya', 'Pratama', 'Setiawan', 'Saputra', 'Kurniawan', 'Hidayat', 'Nugraha', 'Ramadhan', 'Lestari', 'Wulandari', 'Rahmawati', 'Siregar', 'Nasution', 'Simanjuntak', 'Hutapea', 'Gunawan', 'Halim', 'Susanto', 'Purnama', 'Maulana', 'Firmansyah', 'Anggraini', 'Utami', 'Permata', 'Kusuma', 'Irawan', 'Prasetyo', 'Wibowo', 'Hakim']

export const MITRA_NAMES = ['Service Center', 'Gadget Care', 'Fix It Lab', 'Doctor Phone', 'Ahli Ponsel', 'Teknisi Pro', 'Micro Solder Lab', 'Repair Kilat']
export const MITRA_SERVICES = [
  ['Ganti LCD / OLED Original', 'Layar presisi dengan seal anti-air', 'Rp 450.000 - Rp 3.200.000'],
  ['Ganti Baterai Health 100%', 'Baterai original, kalibrasi sensor daya', 'Rp 250.000 - Rp 900.000'],
  ['Ganti Port Charger & Mic', 'Atasi charger longgar dan suara tidak terdengar', 'Rp 180.000 - Rp 450.000'],
  ['Micro Soldering Motherboard', 'Reballing IC power, short, dan mati total', 'Rp 350.000 - Rp 1.800.000'],
  ['Face ID / Touch ID Repair', 'Perbaikan sensor biometrik tanpa kehilangan data', 'Rp 400.000 - Rp 1.500.000'],
  ['Recovery Data & Flashing', 'Pulihkan data, bootloop, dan update firmware resmi', 'Rp 150.000 - Rp 600.000'],
  ['Ganti Kaca Belakang (Laser)', 'Debonding laser rapi tanpa merusak frame', 'Rp 300.000 - Rp 950.000'],
  ['Servis Water Damage', 'Ultrasonic cleaning dan penggantian komponen korosi', 'Rp 250.000 - Rp 1.200.000'],
]

export const REVIEW_TEXT = {
  5: ['Unit persis seperti deskripsi, mulus 99% dan fullset. Packing aman, pengiriman cepat. Mantap!', 'Barang original, battery health bagus, IMEI aman. Penjual ramah dan fast respon.', 'Sudah beli ke-3 kalinya di sini, selalu puas. Garansi 30 hari bikin tenang.', 'Kondisi like new banget, bonus charger dan case lengkap. Recommended seller.', 'Pengiriman JNE cepat, asuransi ada. Unit diterima dalam kondisi sempurna.'],
  4: ['Barang sesuai, hanya ada sedikit lecet halus di frame. Overall puas dengan harganya.', 'Pengiriman agak lama tapi barang bagus dan sesuai deskripsi. Terima kasih.', 'Unit oke, baterai sehat. Dus kurang rapi tapi isi aman.'],
  3: ['Barang berfungsi normal tapi kondisi fisik tidak semulus foto. Lumayan untuk harga segini.', 'Respon penjual agak lambat, produk sesuai. Cukup.'],
  2: ['Ada minor issue di speaker, sudah diajukan garansi dan ditangani toko.'],
  1: ['Kecewa, unit datang dengan layar bergaris. Sudah ajukan retur ke toko.'],
}
export const SELLER_REPLY = ['Terima kasih atas ulasannya kak, senang bisa membantu! Ditunggu order berikutnya ya.', 'Terima kasih sudah berbelanja di toko kami. Garansi 30 hari tetap aktif ya kak.', 'Mohon maaf atas ketidaknyamanannya kak, tim after sales kami sudah menghubungi untuk solusi terbaik.']
export const MITRA_REVIEW = ['Servis ganti LCD selesai kurang dari 1 jam, hasil rapi dan touch normal. Garansi 30 hari.', 'Baterai diganti original, ketahanan kembali awet seharian. Teknisi menjelaskan dengan jelas.', 'HP mati total berhasil hidup lagi setelah micro soldering. Harga transparan, tidak ada biaya tambahan.', 'Tempat nyaman, bisa ditunggu. Port charger sudah normal kembali.', 'Pelayanan ramah, estimasi biaya sesuai di awal. Sangat direkomendasikan.']

export const BLOG = [
  ['Tips Membeli iPhone Second Agar Tidak Tertipu', 'Panduan', ['iphone', 'second', 'tips']],
  ['Cara Cek Battery Health dan IMEI Sebelum Membeli Gadget Bekas', 'Panduan', ['imei', 'baterai']],
  ['Perbandingan Samsung Galaxy S24 Ultra vs iPhone 15 Pro Max', 'Review', ['samsung', 'iphone']],
  ['5 Smartphone Gaming Terbaik Harga Di Bawah 6 Juta', 'Rekomendasi', ['gaming', 'android']],
  ['Kapan Waktu Tepat Mengganti Baterai Smartphone?', 'Perawatan', ['baterai', 'servis']],
  ['Mengenal Garansi 30 Hari Tukar Unit di Affiliate Gadget', 'Info', ['garansi']],
  ['MacBook Air M1 Masih Layak Dibeli di Tahun 2026?', 'Review', ['macbook', 'laptop']],
  ['Cara Merawat Layar OLED Agar Awet Bertahun-tahun', 'Perawatan', ['oled', 'layar']],
]
