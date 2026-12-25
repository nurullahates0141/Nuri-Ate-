# Nöbet Çizelgesi

Okul nöbet çizelgesi için Windows masaüstü uygulaması. Arayüz Türkçedir. Veriler önce bu bilgisayara kaydedilir; istenirse Cloudflare Worker + D1 ile başka bir bilgisayara eşitlenir.

İlk açılışta 21–25 Aralık 2026 örnek haftası, okuldaki yer düzeni ve çizelgede görünen adlarla gelir.

## Gereksinimler

- Windows 10/11 (çalıştırmak ve `.exe` üretmek için)
- Geliştirme için Node.js 20+ 

Cloudflare hesabı zorunlu değildir. Senkron ayarı yoksa uygulama tamamen çevrimdışı çalışır.

## Uygulamayı çalıştırma

```bash
npm install
npm start
```

Tarayıcı önizlemesi (geliştirme):

```bash
npm run preview
```

Ardından `http://127.0.0.1:4173` adresini açın. Önizlemede kayıtlar tarayıcı `localStorage` içindedir.

## Windows EXE üretme

Windows üzerinde:

```bash
npm install
npm run dist:win
```

Çıktılar `dist` klasöründedir:

- `NobetCizelgesi-1.0.0-portable.exe` — kurulumsuz çalışır
- NSIS kurulum dosyası — masaüstü kısayolu oluşturur

Linux üzerinde Wine yoksa NSIS `.exe` üretilemez. Bu durumda:

```bash
npm run pack:win
```

`dist/win-unpacked` içinde Windows Electron uygulaması oluşur. Gerçek `.exe` için Windows veya Wine gerekir.

## Ana sekmeler

1. **Nöbet çizelgesi** — haftalık sayfa düzeni: ana tablo, ÇIKIŞ tablosu, görev talimatnamesi, müdür adı
2. **Öğretmenler** — ekleme, düzenleme, silme, Hariç işareti
3. **Sabitleme** — Yer ve Gün alt sekmeleri
4. **Çift nöbet** — aynı haftada birden fazla nöbet tutanlar

NÖBETÇİ İDARECİ satırında Fatma Koç ve Nurullah Ateş gün gün yer değiştirir. Bir hafta Fatma ile başladıysa sonraki hafta Nurullah ile başlar; bu sıra her hafta devam eder.

Çizelge hücreleri, Hariç olmayan havuz adlarından seçilir. Bir hücreye sağ tıklayınca hücre çift nöbet yeri olur, yeşil dolar ve o günkü öğretmen adı kırmızı yazılır. Çift nöbet hücresinde adın yanında 1., 2., 3. sıra görünür. Çift nöbet sekmesi tarihi ve yeri kendiliğinden kaydeder; bir tur bitmeden o turu tamamlayanlar listede yer almaz. Müdür adı sayfanın sağ altından değiştirilir.

Varsayılan yerler:

- Ana tablo: NÖBETÇİ İDARECİ, ANASINIFI SABAH, ANASINIFI ÖĞLEN, BAHÇE KAPI, BAHÇE ÜST, KAT ZEMİN, KAT 1, KAT 2
- ÇIKIŞ: BAHÇE KAPI, KAT 2
- Hafta içi: Pazartesi–Cuma

## Cloudflare senkronu

Hiçbir Cloudflare kimlik bilgisi uygulamaya gömülü değildir. Senkronu açmak için Worker’ı kendi hesabınıza kurun.

### 1. D1 veritabanı

```bash
cd cloudflare
npx wrangler login
npx wrangler d1 create nobet-cizelgesi
```

Çıkan `database_id` değerini `cloudflare/wrangler.toml` içindeki `REPLACE_WITH_YOUR_D1_DATABASE_ID` yerine yazın.

İsterseniz şemayı elle uygulayın:

```bash
npx wrangler d1 execute nobet-cizelgesi --remote --file=schema.sql
```

Worker ilk istekte tabloyu yoksa kendisi de oluşturur.

### 2. Gizli jeton

Jetonu koda yazmayın:

```bash
npx wrangler secret put SYNC_TOKEN
```

Uzun, rastgele bir değer girin. Bu değer uygulamadaki **Senkron jetonu** alanına yazılır.

### 3. Worker’ı yayınlama

```bash
npx wrangler deploy
```

Yayınlanan adres örneği: `https://nobet-cizelgesi.<hesap>.workers.dev`

Bu depodan sizin hesabınıza otomatik dağıtım yapılmaz.

### 4. Uygulamada açma

**Senkron ve yedek** ekranına şunları girin:

- Worker adresi
- Okul kodu (aynı çizelgeyi paylaşan bilgisayarlarda aynı olmalı)
- Senkron jetonu (`SYNC_TOKEN`)

**Buluta gönder** bu bilgisayardaki kaydı yükler. Diğer bilgisayarda aynı ayarlarla **Buluttan al** kullanılır. Jeton yalnızca yerel ayar dosyasında durur; çizelgeyle birlikte buluta yazılmaz.

Çakışmada uygulama üzerine yazmadan önce sorar.

USB veya dosya ile taşımak için JSON dışa / içe aktarma da vardır.

## Test

```bash
npm test
```

## Çevrimdışı kullanım

Worker adresi boş bırakılırsa uygulama yalnızca yerel dosyaya kaydeder:

- Windows: `%APPDATA%\nobet-cizelgesi\`
- Önizleme: tarayıcı deposu
