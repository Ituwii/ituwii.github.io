# Grafik, animasyon ve arayüz tasarımı

Bu belge **Grafik / Animasyon / Tasarım** hattının temelidir.

## İlkeler

- **Özgün görünüm.** Wii Sports'un *hissi*: sevimli, temiz, parlak, okunaklı. Ama Nintendo karakterleri (Mii), logolar, ses ve müzik kopyalanmaz.
- **Kodla üretim.** Harici model, doku ya da ses dosyası yok. Geometri, kanvas dokuları, shader'lar ve WebAudio kodla üretilir. Dosya eklemek gerekirse küçük tut ve depoya koy; CDN kullanma.
- **Ana hedef cihaz iPad Safari** (60 fps hedefi). Telefonlar sadece arayüz gösterir, 3D yok.
- **Renderer sadece okur.** Oyun durumu (`game.*`) ve olayları (`game.on(...)`) okunur. Fizik, zamanlama ve skor kodu bu hatta değişmez. Yeni bir bilgi gerekiyorsa game'e salt-okunur olay ya da alan eklenir ve belgelenir.
- Her değişiklikten sonra ekran görüntüsü alıp **bak**: hem iPad yatay (1180×820) hem dikey (820×1180), telefon için 390×780.

## Ortak üç.js kurulumu (her `render.js`)

- `WebGLRenderer`, `setPixelRatio(min(dpr, 2))`, PCFSoftShadowMap, ACESFilmic ton eşleme (pozlama 1.05–1.1).
- **Uyarlanabilir kalite:** fps < ~38–40 olunca kalite düşer. Önce piksel oranı 1.25'e iner; sonra gölgeler, yansıma ve piksel oranı 1 kapatılır. `quality` alanında tutulur.
- `resize()` dikey ve yatay ekranda kamerayı ve görüş açısını ayarlar. Tenis: fov 62 dikey / 46 / 40 geniş ekran.
- `dispose()` lobiye dönüşte her şeyi temizler. Sprite'ların ortak geometrisini dispose etme (eski bir hata).

## Karakterler: `js/games/tennis/characters.js`

- `createCharacter({name, color, hand, seed})` → `{root, body, hips, torso, legs, arms, headG, ring, tag, racket}`.
  - Basit yuvarlak hatlı, sevimli insan.
  - Renk oyuncu renginden gelir, `seed` saç ve ten çeşitliliği verir.
- `animateCharacter(c, p, time)`: koşu, bekleme, tenis vuruşları (fh/bh/serve; smaç serve animasyonunu kullanır).
- Bowling ve golf aynı karakteri kullanır. Golf raketi gizler ve sopa ekler; poz `poseGolfer` ile sallama düzlemine göre ayarlanır.
- **Karakterde değişiklik üç oyunu da etkiler.** Üçünün de ekran görüntüsünü al.

## Oyun sahneleri

**Tenis** (`js/games/tennis/render.js`):
- Kort zeminleri: sert (mavi), çim, toprak.
- Kort çevresi: yan ve arka tribünler, instanced seyirci, hakem sandalyesi.
- Top: parlama sprite'ı ve iz (Points + shader, 22 nokta, oyun zamanına göre örneklenir).
- Göstergeler: topun düşeceği yerde halka (`predict` olayı), insan oyuncunun etrafında yeşil hale.
- Efektler: "SMAÇ!" / "MÜKEMMEL!" yazıları, toz.
- Kamera arka çizginin arkasında ve yüksek. Karakter ölçeği 1.5.

**Bowling** (`js/games/bowling/render.js`):
- Ahşap pist ve `Reflector` yansıması (kalite 0'da kapanır).
- Oluklar, lobut makinesi maskeleri, tavan, salon.
- Lobutlar fizik gövdelerinden okunur.
- Nişan kamerası ve atıştan sonra topu takip eden kamera.

**Golf** (`js/games/golf/render.js`, en büyük renderer ~1350 satır):
- **Gökyüzü ve ışık:** shader kubbe, bulutlar, PMREM ortam ışığı.
- **Zemin:**
  - Arazi, sınırlar içinde 1.5 m'lik tensör ızgara. Dışarıda seyrek; dağlar sadece görsel.
  - Zemin türü `DataTexture` alanından okunur (fairway, green, kum, su ağırlıkları; 0.5 m/teksel).
  - `onBeforeCompile` ile biçme şeritleri, green damaları, kum kenarı ve putt ızgarası.
- **Su:** alan maskeli düzlemler.
- **Ağaçlar:** instanced, temaya göre türler (meşe, söğüt, çam, karlı çam, palmiye).
- **Saha ögeleri:** tee kutusu, delik, rüzgârda dalgalanan bayrak, saha dışı kazıkları.
- **Nişan ve iniş göstergeleri:**
  - Greende eğim okları (instanced, animasyonlu).
  - Yere izdüşümlü kesikli nişan çizgisi ve iniş halkası.
  - Top izi ve gölgesi, patlama ve konfeti efektleri.
- **Kameralar:** giriş uçuşu, nişan, "Hedefe bak", uçuşta takip, iniş kamerası (ağaçların görüşü kapatmadığı açıyı arar), sonuç, delik, genel görünüm.
- **Golfçü:** `poseGolfer` sallama düzleminde eller ve sopa; `animSwing` modları live / strike / practice / cpu / finish.
  - Canlı mod telefondan gelen güç çubuğu açısını izler.

**Boks** (`js/games/boxing/render.js`, `arena.js`, `gloves.js`; 2026-12-04):
- **Kullanıcı kararları:** gece maçı atmosferi (karanlık salon, parlak ring), basit ama insan şeklinde seyirci, birinci şahıs kamera (kendi eldivenlerin önde).
- **Eldiven** (`gloves.js`, `createGlove(color, side)`):
  - Deforme küre yumruk: avuç düz, el sırtı dolgun, kıvrık parmaklar.
  - Başparmak, beyaz dikiş şeridi (TubeGeometry), bilek manşeti (Lathe), cırt bandı ve iki beyaz şerit, el sırtında "ITU".
  - `MeshPhysicalMaterial`: clearcoat ve kanvas bump ile deri parlaklığı.
  - Kolda y ekseninde 180° döndürülür: gardda el sırtı rakibe, avuç oyuncuya bakar.
- **Salon** (`arena.js`, `buildArena(scene, {names})` → `{update(dt,time,cheer), dispose}`):
  - Kanvas zemin dokusu (köşe üçgenleri, orta logo).
  - Parlayan etek yazısı, minderli köşe yastıkları, 4 sarkık halat ve ayraçları, merdivenler.
  - Bariyer (parlayan üst şerit), hakem masaları, 9 basamaklı 4 tribün.
  - Seyirci: 4 InstancedMesh (gövde, kafa, kollar aşağı / yukarı). Tezahürat (`cheer`) arttıkça daha çok kişi kollarını kaldırıp zıplar; 30 Hz güncellenir.
  - Işık iskelesi, toplamalı huzme konileri, isimli 4 yüzlü dev ekran, kamera flaşları (sprite; tezahüratta sıklaşır).
- **Işık:** ana spot 340 (tek gölge 1024), 4 gölgesiz köşe spotu, kısık hemisfer, tribüne mor/mavi nokta ışıklar. Pozlama 1.0. Seyirci renkleri ×0.28–0.44 (karanlık salon).
- **Kamera:** birinci şahıs, kendi gövden gizli (`bodyMeshes`), sadece eldivenlerin görünür. İki insan oyuncuda dikey bölünmüş ekran, hiç insan yoksa dönen yan kamera.
- **Yüz ifadeleri** (`face.js`, `createFace(headG, {guardColor})` → `{root, set(expr, t), dispose()}`; 2026-12-04):
  - Ortak karakter dosyasına dokunulmaz: varsayılan göz ve ağız gizlenir, kafaya yüzeye dik "yuvalar" eklenir.
  - `focus` odaklı (çatık kaş, düz ağız, göz kırpma), `pain` acı (> < gözler, açık ağız + renkli dişlik, ağız titrer), `dizzy` sersem (dönen spiral gözler + kafa çevresinde 4 sarı yıldız), `ko` baygın (X gözler), `joy` sevinç (^ ^ gözler, dişli gülüş), `sad` sayıyla yenilen (asık ağız).
  - Seçim `render.js` → `animate()` sonunda: maç sonu > yerde > son 0.42 sn'de yumruk yemiş > sersem (`stunUntil`) > odaklı.
  - Birinci şahısta yüz `face.root.visible` ile topluca gizlenir (`bodyMeshes`'e girmez; yoksa gizli parçalar yeniden görünür).
- **Yere düşme animasyonu** (`render.js` → `downState()` + `KD_STAGGER / KD_SIT / KD_LIE` anahtar pozları):
  - Bacaklara diz eklemi eklendi (baldır, ayakkabı ve taban `knee` grubuna taşınır; sadece boksta).
  - Zaman çizelgesi: 0–0.3 sn sendeleme (kollar savrulur) → 0.22–0.67 sn dizler bükülüp oturma → 0.6–1.2 sn sırtüstü yatma.
  - Sayımda kıpırtı: insan her yumruk denemesinde (`getUp.have` artınca) dirseklerinde doğrulur; `have/need` arttıkça daha dik kalır. CPU kalkacağı sayıdan 2 önce kıpırdamaya başlar.
  - Kalkış (`getUp.at`): ~1.3 sn'de ters sıra (oturur → dizler → ayağa), sonra sersem baş sallaması.
  - KO / TKO: yerde kalır, X gözler. Kazanan kollar havada zıplar (`f.win`). Sayıyla yenilen başını eğer (`f.sad`).
- **Kamera:** kendi boksörün yere düşünce ya da maç bitince 0.9 sn'de yandan dönen sinematik kameraya geçer (`f.cine`); bu sırada kendi gövden görünür. Odak: yerdeki boksör ya da kazanan. Rakip düşerse birinci şahısta bakış yere iner.
- Yaklaşık 200 çizim çağrısı (yüz parçaları ~+30, çoğu gizli). Gerçek iPad'de fps henüz ölçülmedi.

**Masa tenisi** (`js/games/pingpong/render.js`, `venue.js`; 2. tur 2026-12-04, kullanıcının gösterdiği videoya göre):
- **Mekân** (`venue.js`, özgün): Boğaz kıyısında açık hava stadı. Gökyüzü gradyanı + bulut sprite'ları, güneş (gölgeli DirectionalLight), dalgalı deniz (shader), karşı kıyıda tepeler ve örnekli evler, uzakta asma köprü (kuleler, kablolar, askılar), tekneler. Saha: biçilmiş çim (şeritli doku), mavi saha çemberi, turuncu dış zemin; tribün (deniz tarafı açık, ±54°), örnekli seyirci (gövde + kafa + saç; sayıya göre zıplar), "SALLA SPOR" duvar bandı (içeriden okunsun diye doku tekrarı −5), cam korkuluk, bayraklar. Takım 0 kamerası denizi ve köprüyü, takım 1 tribünü görür.
- **Kamera:** oyuncunun arkasından ve yukarıdan (yatay: masa ucu + 4.6 m, masa + 2.05 m, fov 38; dikey/bölünmüş: + 5.0 m, + 2.45 m, fov 52). Bakış masanın uzak yarısına. Kamera oyuncuyu ve topu yatayda biraz izler.
- **Kendi takımın** kendi görüntünde hayalet (opaklık 0.24), isim etiketi gizli; **raket opak ve büyük** (×1.45).
- **Canlı raket:** insan oyuncunun raketi `p.paddleQ`'yu (telefon, oyuncu çerçevesi) yumuşatarak izler (slerp, 22/sn). Kol omuzdan, raketin baş yönüne göre hesaplanan el noktasına döner (tek kemik: `setFromUnitVectors`). Gövde raketin yatay yönüne göre döner. Canlı veri 0.6 sn gelmezse animasyona döner.
- **Animasyon (CPU / veri yoksa):** hazır duruş forehand (raket sağda, kırmızı yüz ileri) ya da backhand (raket önde, siyah yüz ileri), planın tarafına göre. Vuruş: geri alma → temas (t≈0.3) → takip; dikey eksen etrafında forehand −1.0 → +1.25 rad, backhand tersi; smaç yukarıdan. Solak: x aynası.
- **Duruş:** bacaklar açık (±0.2 rad), gövde öne eğik (0.32 rad), sol kol denge için yanda; koşarken azalır.
- **Top izi:** kameraya dönük şerit (22 nokta, sona doğru incelir), renk son vuruşun falsosuna göre: topspin turuncu, kesme mavi, düz beyaz, smaç sarı, servis mor.
- Masa: mavi üst, beyaz çizgiler, lacivert kenar "SALLA SPOR" yazılı, eğik modern ayaklar.
- Bilinen: hayalet karakterin yüz çizgileri kafanın arkasından görünüyor; karakter modeli tenisten (tombul), masa tenisine özgü bacak/diz yok; uzak topa uzanma (lunge) animasyonu yok. Gerçek iPad fps'i ölçülmedi (seyirci ~1000 örnek, 2048 gölge haritası).

**Yarış** (`js/games/racing/render.js`, `carmodel.js`, `city.js`; 2026-12-10, temel görünüm):
- **Bölünmüş ekran:** telefonu olan oyuncu sayısı: 1 tam, 2 üst-alt, 3–4 dörtlü (3 kişide 4. bölme lideri izleyen yayın kamerası: liderin 30 m arkası + 18 m yan, 32 m yükseklik; araya bina girerse `camclear.js` ile aynı uzaklıkta başka açıya ±25/50/75/105/180° ya da 60/95 m yüksekliğe yumuşakça kaçar, asıl açı 1 sn açık kalınca geri döner; lider değişince ~1 sn'de kayar. Kullanıcı 2026-12-10: "binanın içinden geçerken arabaları göremiyoruz"). `viewRects()` kesirleri HUD ile ortak. Çoklu bölmede piksel oranı ≤ 1.5; yavaşsa (kare > 26 ms) 0.25 adımla 1'e iner.
- **Kamera:** kovalama; mesafe 6.3 + 0.035·v, yükseklik 2.25 + 0.008·v, fov 60 + 0.22·v (≤ +16) + nitroda 7. Yön 5.5/sn ile yumuşatılır (virajda dönüş hissi). Geri sayımda önden arkaya süzülür. Çarpma ve nitroda sarsıntı.
- **Araba** (`carmodel.js`, özgün): yan profil şekli genişlik boyunca çekilir, koyu cam kabin, arka kanat, ön farlar, arka ışık bandı (frende parlar), egzoz, dönen ve dönen-direksiyonlu tekerlekler, oyuncu renginde alt neon, yumuşak gölge lekesi, yolda far ışığı lekesi, nitroda mavi (şeritte sarı) alev. Yalpa/yunuslama.
- **Gece Şehir** (`city.js`): sis + gradyan gök + yıldız + ay; PMREM ile üretilen neon ortam yansıması (ıslak asfalt ve boya parlar). Yol: koyu asfalt dokusu + ıslaklık (roughnessMap), kenar ve kesikli şerit çizgileri. Kaldırım, beton bariyer + üstünde camgöbeği/pembe neon şerit. 34 m'de bir sokak lambası (örnekli) + yolda ışık havuzu. Binalar tek birleşik geometri (dünya ölçüsünde UV, yanan pencere dokusu emissive), uzak silüet, uçak ışıkları. Türkçe neon tabelalar tek atlas (GECE, ÇAY EVİ, DÖNER 24, SİNEMA…). Güneyde deniz, rıhtım, karşı kıyı ışıkları ve ışıklı asma köprü. Başlangıçta damalı çizgi ve "SALLA SPOR GRAND PRİX" takı.
- **İdeal rota çizgisi:** önündeki 140 m, her oyuncu yalnız kendi çizgisini görür (layers 1–4). Renk: o noktadaki hedef hıza inmek için gereken yavaşlama > 4.5 m/s² kırmızı, > 1.5 sarı, değilse yeşil. Ok (chevron) alfa dokusu ileri akar.
- Nitro kutuları (dönen parlayan küp + hale), hız şeritleri (akan ok dokusu), lastik dumanı (kayma > 0.13 rad ya da sert fren), duvar kıvılcımı, ekranda sabit boyutlu isim etiketleri (kendi etiketin görünmez).
- HUD (`#raceHud`, `js/host/racing.js`): her bölmede sıra, isim, tur, süre/en iyi tur, km/s + vites, nitro çubuğu, ortada mesaj (tur, + NİTRO, TERS YÖN, bitiş). Tek bölmede sağda sıralama tablosu. Sol altta mini harita. Telefon: yatay düzen, solda FREN, sağda GAZ, ortada direksiyon göstergesi, nitro çubuğu ve düğmesi, Ortala.
- Ses: `sfx.engines([...])` (her oyuncu için testere + kare dalga, devir/yük), `nitro`, `beep`, `pickup`, `boost`, `scrape`.
- Sıradaki grafik fikirleri: daha zengin araba modeli (jant, ayna, plaka), yağmur damlaları / su sıçraması, gerçek yansıma (Reflector, kaliteye bağlı), bloom benzeri parlama, köprü/tünel bölümü, seyirci ve havai fişek bitişte.

## HUD ve arayüz (`css/style.css`, `host.html`, `play.html`)

- **Renkler:**
  - koyu lacivert zemin `#0b1220`
  - limon yeşili vurgu `#c6f432` (`--accent`)
  - sarı `#fde047` / `#facc15`
  - kırmızı `#ef4444`
  - kartlar `rgba(11,18,32,.84)`, yuvarlak köşeler 16–26 px
- **Yazı:** kalın sistem fontu (900 ağırlık başlıklar). Türkçe metinler.
- iPad HUD öğeleri `pointer-events: none`. Düğmeler hariç.
- **Telefon pad'leri** (`#pad`, `#bowlPad`, `#golfPad`): büyük dokunma alanları ve titreşim (`vibrate`).
  - TUT alanında `touch-action: none`, `user-select: none`, `-webkit-touch-callout: none`.
- Dar ekran kırılımları 860 ve 640 px. Flex/grid çocuklarında `min-width: 0`.
- ⚠️ `#game #canvas` seçicisini genelleştirme. Eskiden `#game canvas` golf mini haritasını da tam ekran yapmıştı.

## Ses: `js/core/audio.js`

- WebAudio ile üretilen sesler (`sfx.*`): raket vuruşu, düdük, kalabalık, bowling top yuvarlanması, lobut çarpması, golf sopası (sopa türüne göre), "swish", iniş, kum, yaprak, su, delik, delik kenarı, ağaç.
- **Boks zili** `sfx.bell(n)` (2026-12-04): 1180 Hz temelli 8 ahenksiz kısmi (0.5, 1, 1.004, 1.51, 2, 2.74, 3.76, 5.4 kat; 1 ile 1.004 arası titreşim verir) + vuruş tıkırtısı. Vuruşlar 0.3 sn arayla; son vuruş uzun söner. Raunt başı 1 vuruş, raunt sonu ve maç sonu 3 vuruş (maç sonunda fanfar 1 sn sonra). Pad antrenmanında başlangıç 1 vuruş. Düdük boksta artık kullanılmıyor.
- iOS'ta ses ancak kullanıcı dokunuşundan sonra açılır (`unlockAudio()`).

## Görsel test

- Ayrıntı: `docs/TEST.md`.
- Swiftshader yavaş olduğu için betikler oyunu oyun zamanına göre sürer. Ekran görüntülerini `Read` ile aç ve gerçekten bak.
- WebGL uyarılarını da topla. "NaN" geometri uyarısı bir hatadır; golf bayrağındaki NaN böyle bulundu.
- Uzun e2e koşularını arka planda çalıştır ve tamamlanma bildirimini bekle.

## Fikir listesi (grafik hattı)

`docs/YOL_HARITASI.md` → "Grafik" bölümüne bak.
