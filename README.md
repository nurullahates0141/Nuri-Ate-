# Nöbet Çizelgesi

Okul nöbet çizelgesi için Windows masaüstü uygulaması. Arayüz Türkçedir. Veriler önce bu bilgisayara kaydedilir; istenirse Cloudflare Worker + D1 ile başka bir bilgisayara eşitlenir.

İlk açılışta 21–25 Aralık 2026 örnek haftası, okuldaki yer düzeni ve çizelgede görünen adlarla gelir.

## Gereksinimler

- Windows 10/11 (çalıştırmak ve `.exe` üretmek için)
- Portable exe için Microsoft Edge WebView2 (Windows 10/11 kurulumlarında genelde hazırdır)
- Geliştirme için Node.js 20+
- Küçük portable exe üretmek için Go 1.22+ 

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

Küçük portable dosya için Go 1.22+ gerekir:

```bash
npm run dist:win:portable
```

Çıktılar `dist` klasöründedir:

- `NobetCizelgesi-1.0.0-portable.exe` — kurulumsuz çalışır. Aynı çizelge ekranını açar; kayıt, Excel, PDF, yazdırma ve isteğe bağlı senkron durur. Windows 10/11 içindeki Microsoft Edge WebView2 bileşenini kullanır, bu yüzden Electron paketinden küçüktür.
- NSIS kurulum dosyası — `npm run dist:win` ile üretilir, Chromium’u kendi içinde taşır ve masaüstü kısayolu oluşturur.

`npm run pack:win` küçük portable exe’yi üretir. Wine varsa NSIS kurulum dosyasını da üretir. Wine yoksa yalnızca portable exe oluşur.

## Ana sekmeler

1. **Nöbet çizelgesi** — haftalık sayfa düzeni: ana tablo, ÇIKIŞ tablosu, görev talimatnamesi, müdür adı. İlk nöbet haftası takvimden seçilir. Oluşturulan nöbetler ay sekmelerinde durur. Hafta hangi ayda başlıyorsa o ayın sekmesine girer: **30 Kasım 2026 – 4 Aralık 2026** Kasım 2026 sekmesindedir, **28 Aralık 2026 – 1 Ocak 2027** Aralık 2026 sekmesindedir. Ocak gelince sekme **Ocak 2027** olur. Seçili haftanın ay sekmesi açık gelir. Bir aralığa tıklanınca o haftanın çizelgesi açılır. Çizelge oluştuktan sonra **Sonraki hafta** veya **Yeni hafta**, sonraki haftayı idareci sırası, anasınıfı öğlen döngüsü, çıkış yakınlığı, sabitleme ve çift nöbet kurallarıyla doldurur. **Önceki hafta**, bir önceki haftayı aynı kuralların geri yönüyle doldurur. Çift nöbet hücreleri boş kalır; kullanıcı seçer veya düzeltir. Haftanın Cuma günü geldiğinde, o haftanın bitişiyle bir sonraki hafta yoksa aynı kurallarla kendiliğinden oluşur. Aynı hafta ikinci kez yaratılmaz. **Yeni hafta** ve **Çizelgeyi oluştur** elle çalışmaya devam eder. Oluşturulan çizelge **Sil** ile silinir. İlk örnek hafta ana çizelgedir: her öğretmenin olağan ana nöbet günü sabit kalır, nöbet yeri kurallara göre değişir. Çift nöbet yeri yalnızca ana tablodadır. ÇIKIŞ hücreleri çift nöbet yeri değildir ve yakınlık kuralıyla dolar. Günler Salı, Perşembe ve Cuma olarak kalır. Yeni haftada ana yerler olağan nöbet sırasıyla bir adım döner ve kullanıcı doldurana kadar boş kalır. Excel indir gerçek `.xlsx` çalışma kitabı verir. PDF indir ve Yazdır yatay tek sayfaya sığdırır.
2. **Öğretmenler** — ekleme, düzenleme, silme, Hariç işareti, Ortaokul işareti
3. **Sabitleme** — her öğretmen satırında Sabit yer ve Sabit gün. Örnek listedeki kırmızı olmayan olağan nöbet günleri Sabit gün olarak işaretlidir. Sabit yer varsayılan olarak Sabit değil kalır; yalnızca kullanıcı seçince uygulanır. Kırmızı çift nöbet yazımı sabit gün sayılmaz. Yeri ve günü sabit öğretmenin yeri değişmez. Döngü bu yeri atlar: KAT 1 sabitse sıra KAT ZEMİN’den KAT 2’ye geçer. Çift nöbet de sabit yere gelmez.
4. **Çift nöbet** — aynı haftada birden fazla nöbet tutanlar
5. **Ders programı** — toplu PDF ders programı listedeki öğretmen adlarıyla eşleşir. İlkokul sınıf çizelgesi ve ortaokul öğretmen çizelgesi birlikte kalır; biri diğerinin programını silmez. Öğretmen adına tıklanınca o öğretmenin ders programı açılır. Sınıflar istenildiği zaman düzenlenip kaydedilir. Çift nöbet uygun günleri programdaki ders günlerinden gelir; kullanıcı işareti değiştirebilir. Uygun günü kaydedilmemiş öğretmenler listede kalır. Metni okunamayan tarama PDF uyarı verir ve boş program kaydetmez. Ders programı kaydı kayıtlı nöbet haftalarını değiştirmez
6. **Ayarlar** — okul adı ve müdür imzası, dört görev notu, iş takvimi, nöbet yerleri, öğretmen işaretleri, sabitleme, nöbet kuralları, senkron ve yedek ayrı sekmelerdedir. Bir sekmeye tıklanınca o grup açılır. Nöbet kuralları bugünkü okul kurallarını yazar ve değiştirilebilir: idareci adları ve dönüşümü, anasınıfı sabah ve öğlen, yer sırası ve dönüş, sabit günler, çift nöbet günleri ve yeşil yer döngüsü, çift tur kuralı, çıkış yakınlık kuralı, resmi tatil davranışı, cuma otomatik hafta. Kural değişince kayıtlı haftalar aynı kalır; yeni oluşturulan haftalar yeni kuralı kullanır

Her sekmenin sağ üstündeki **Kaydet** düğmesi veriyi bu bilgisayara yazar. Kaydedilmiş haftadaki gün, yer, çift nöbet ve çıkış hücreleri olduğu gibi kalır. Uygulama açılışı, önceki veya sonraki hafta, örnek hafta ve takvim yükleme kayıtlı haftayı yeniden yazmaz. Kurallar yalnızca henüz kaydı olmayan yeni hafta kurulurken işler. **Çizelgeyi oluştur** o anki haftayı yeniden kurabilir.

NÖBETÇİ İDARECİ satırında Fatma Koç ve Nurullah Ateş gün gün yer değiştirir. Bir hafta Fatma ile başladıysa sonraki hafta Nurullah ile başlar; bu sıra her hafta devam eder.

ANASINIFI SABAH her hafta örnek çizelgedeki gibi kalır. ANASINIFI ÖĞLEN listedeki sırayla kesintisiz döner. Sıra yalnızca nöbet gününde ilerler; resmi tatil sırayı tüketmez. Bugünkü liste ESANUR EMREM, ZEYNEP E. SEVİMLİ, AYŞENUR Y. TURGUT ise 1. hafta ESANUR, ZEYNEP, AYŞENUR, ESANUR, ZEYNEP olur; 2. hafta AYŞENUR ile başlar. 1 Ocak Cuma resmi tatil olduğu için 4–8 Ocak yine ESANUR ile başlar.

Resmi tatil gününde o günün hücreleri boş kalır ve Resmi tatil yazar. O gün nöbetçi öğretmenlerin yeri değişmez. Yer döngüsü bir sonraki iş gününde kurala göre işler. Tam gün resmi tatiller uygulanır; arife yarım günleri nöbet günü kalır.

Ayarlar sekmesinden iş takvimi yüklenir. Dosya Excel (.xlsx), CSV veya PDF olur. Sütunlar Tarih veya Başlangıç ve Bitiş, Tür ve Açıklama’dır. PDF’de tarih ve tür metinden okunur. Tür resmi tatil, ara tatil, yarıyıl tatili veya arife olabilir. Ara tatil ve yarıyıl tatilinin iş günleri de çizelgede boş kalır ve Resmi tatil yazar. Metni okunamayan tarama PDF yüklenirse uyarı verilir ve boş takvim kaydedilmez. Takvim yüklenmezse 1 Ocak ve diğer sabit resmi tatiller geçerlidir. Üst yeşil çubukta gün adı ve ay adı yazıyla, güncel tarih ve saat durur. Biçim Cumartesi 26 Aralık 2026 ve saattir. Saat ilerler. Yerel kayıt ve Ayarlar düğmeleri durur. Mavi çizelge başlığında eğitim yılı ve hafta aralığı satırı yoktur. Gün adları satırı durur. Güncel saat çizelge başlığında, yazdırmada, Excel’de ve PDF’de yoktur. Çizelgenin altında uyarı kutusu yoktur. Sabit gün, uygun yer kalmadı ve benzeri uyarı satırları görünmez. Görev talimatnamesindeki dört not ve müdür adı durur.

Temel hafta 21–25 Aralık 2026, kullanıcının verdiği listeyle durur. Bu haftanın ÇIKIŞ adları, kullanıcı o günü değiştirene kadar listedeki gibidir. Önceki bir haftada çift nöbet yeri değişince, yazılan ortaokul öğretmeni yakınlığa göre o günün çıkışına da eklenir: bahçe kapıya yakınsa ÇIKIŞ BAHÇE KAPI, KAT 2’ye yakınsa ÇIKIŞ KAT 2. Ad kırmızı olur. Yeni haftada ÇIKIŞ yer döngüsü değildir. O gün ana nöbette olan ortaokul öğretmenleri kurala göre yazılır: BAHÇE KAPI yerine en yakın olan ÇIKIŞ BAHÇE KAPI’ya, KAT 2’ye en yakın olan ÇIKIŞ KAT 2’ye. Çift nöbet hücresine yazılmış ortaokul öğretmeni de o günün adayına girer. Ortaokul öğretmeni yoksa ve çift nöbetten de ortaokul öğretmeni gelmiyorsa hücre boş kalır; ilkokul öğretmeni yazılmaz. En yakın ilkokul öğretmenini kullanıcı seçer. Boş çıkış hücresi yeşil çift yeri olmaz. Çıkışa yazılan öğretmen o gün çift nöbet için seçildiyse adı kırmızı olur. Başka gün çıkışta yazılırsa adı siyah kalır. Çıkış yine çift nöbet yeri değildir. Aynı öğretmen iki çıkışa birden yazılmaz. Başka günün öğretmeni yazılmaz. Çıkış hücreleri haftadan haftaya kaydırılmaz; her yeni hafta o günkü ana nöbetten yeniden hesaplanır.

Çizelge hücreleri, Hariç olmayan havuz adlarından seçilir. Kapalı hücrede adın yanında çift nöbet numarası görünmez. Yalnızca çift nöbet olarak işaretlenen hücre açılınca, yeşil hücreye yazılmış çift nöbet sayısı görünür. Boş yeşil hücre sayıya girmez; sayı ancak o hücreye ad yazılınca artar. Sıradan görev, işaretlenmemiş çıkış görevi, idareci ve anasınıfı çift nöbet sayılmaz. Bir hücreye sağ tıklayınca hücre çift nöbet yeri olur, yeşil dolar ve o günkü öğretmen adı kırmızı yazılır. Çift nöbet sekmesinden atanan öğretmen kayda geçer ve çizelgede kırmızı dolgu ile görünür. Çift nöbet sekmesi tarihi ve yeri kendiliğinden kaydeder; bir tur bitmeden o turu tamamlayanlar listede yer almaz. Her hafta için bir çift nöbet yazılır. Sayı yalnızca ana tablodaki yeşil hücreye ad yazılınca artar. ÇIKIŞ, NÖBETÇİ İDARECİ, ANASINIFI SABAH ve ANASINIFI ÖĞLEN görevleri çift nöbete girmez. Yeni hafta kurulunca günler Salı, Perşembe ve Cuma kalır. Ana yer BAHÇE KAPI, BAHÇE ÜST, KAT ZEMİN, KAT 1, KAT 2 sırasıyla bir adım döner. Yeri ve günü sabit öğretmenin yeri bu döngüde değişmez; döngü o yeri atlar. KAT 1 sabitse KAT ZEMİN’deki öğretmen KAT 2’ye geçer. Çift nöbet yeri sabit öğretmene denk gelirse sabit öğretmen kaymaz ve başka günün öğretmeni silinmez; çift yer bir sonraki uygun ana yere geçer. Bu ana hücreler yeşil dolar ve boş kalır. ÇIKIŞ hücreleri yeşil olmaz; o günkü ortaokul öğretmeni yakınlık kuralıyla yazılır. Uygun ortaokul öğretmeni yoksa çıkış hücresi boş kalır ve yeşil olmaz. İlkokul öğretmenini kullanıcı seçer; çizelge bu hücreye ilkokul öğretmeni yazmaz. Sıradan çıkış görevi, işaretli çift nöbet hücresi değilse kayda girmez. Excel `.xlsx` ve PDF indirmeleri yalnızca çizelge sayfasını verir: hafta başlığı, gün sütunları, yer satırları ve renkler, ÇIKIŞ bandı ve tablosu, görev talimatnamesi, müdür imzası; yatay tek sayfa. İndirilen dosyada sekme, düğme veya uygulama başlığı yoktur. Görev notları ve müdür imzası Ayarlar sekmesinde düzenlenir; çizelge kayıtlı metni gösterir. Varsayılan imza Oktay ŞİRİN, Okul Müdürü’dür.

Varsayılan yerler birbirinden ayrıdır. NÖBETÇİ İDARECİ, ANASINIFI SABAH ve ANASINIFI ÖĞLEN kendi nöbet yerleridir; BAHÇE KAPI, BAHÇE ÜST, KAT ZEMİN, KAT 1, KAT 2 ve ÇIKIŞ yerlerinden de ayrıdır. Sabitleme ve çizelge hücreleri bu yer kimliklerini ayrı kullanır.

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
