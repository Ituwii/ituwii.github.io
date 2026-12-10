# Şu anki durum

> Her oturum sonunda güncelle: ne bitti, ne yarım kaldı, sıradaki adım. Uzun işlerde ara ara da güncelle (sıkıştırmaya karşı).

**Son güncelleme:** 2026-12-10

## Yayında

https://ituwii.github.io. Ana depo `ituwii/ituwii.github.io`, dal `main`. Eski adres yönlendiriyor.
- 🎾 Tenis: 1v1, 2v2, antrenman, 3 kort zemini.
- 🎳 Bowling: 1–4 kişi, CPU, 3 / 5 / 10 frame.
- ⛳ Golf: 1–4 kişi, CPU, 54 delik + Karışık, 3 hassasiyet seviyesi.
- 🥊 Boks (2026-12-04): 1v1 / CPU / pad antrenmanı, 1 ya da 2 telefon, kalibrasyon. `docs/oyunlar/boks.md`.
- 🏓 Masa tenisi (2026-12-04): 1v1, 2v2, CPU, antrenman; 6 / 11 sayı / 3 oyundan 2; raket açısı toleransı lobide. `docs/oyunlar/masatenisi.md`.
- 🏓 Masa tenisi 2. tur (2026-12-04): tutuşa göre konumlanma, ters tarafta ıska, telefonla nişan, canlı raket, 15 sn kalibrasyon, Boğaz kıyısı stadı, videodaki gibi kamera.
- 🏎️ Yarış (2026-12-10): 1–4 kişi (iPad bölünür) + CPU = 6 araba, telefon direksiyonu, GAZ/FREN/NİTRO, nitro kutuları, hız şeritleri, Forza tarzı ideal rota çizgisi, 1/3/5 tur, CPU Kolay/Orta/Zor. Harita: 🌃 Gece Şehir. `docs/oyunlar/yaris.md`.
- Yarış direksiyonu 2. sürüm (2026-12-10): telefon yatık/düz tutulsa da döner; iPhone dik yön kilidinde kumanda kendini yan çevirir. Yarışta tutuş kilitli: sert direksiyon (90°+) uyarı çıkarmaz, merkezi bozmaz.
- Yarış fren düzeltmesi (2026-12-10): virajda tam frende savrulma yok (ABS + ESC gibi, ≤ ~5°). 3 kişide yayın kamerası binaya girince başka açıya / yükseğe kaçıyor.
- Testler: 149/149 geçiyor. (Bu oturumda tam `npm test` 12 koşuda bir kez 1 test kaldı, hangisi olduğu yakalanamadı; yarış testleri 6 ayrı koşuda hep geçti. Bkz. Bilinen sorun.)

## Gerçek cihazda doğrulanmayanlar (kullanıcıdan geri bildirim bekleniyor)

- **Yarışın tamamı (2026-12-10)** (sentetik veri + Playwright). Özellikle: **2. sürüm direksiyon artık dönüyor mu** (1. sürümde iPhone'da "hiç dönmüyor"), dik yön kilidinde kumandanın doğru yana dönmesi (FREN solda, GAZ sağda), direksiyon yönü (saat yönü = sağ), 40° tam kilidin rahatlığı, iPhone'da jiroskop ekseni (kendiliğinden öğrenilir), GAZ/FREN/NİTRO'ya aynı anda basma (iPhone dokunma), iPad fps (4'e bölünmüş ekranda), motor sesi, araba fiziğinin hissi (fazla mı kayıyor / az mı dönüyor), CPU zorluğu.

- **Masa tenisinin tamamı (2026-12-04)** (sentetik veri + Playwright). 2. turda eklenenler: kalibrasyon akışı, canlı tutuş (forehand/backhand) eşiği, ekrandaki raketin telefonu doğru izleyip izlemediği (ters/ayna?), nişanın hassasiyeti (25° = köşe), tutuş değiştirince karakterin yer değiştirmesi, saniyede 20 `ttpose` mesajının sunucu (MQTT) bağlantısında gecikmesi. Ayrıca: raket açısının işareti (açık/kapalı ters çıkıyor mu), topspin/kesme algılaması, zamanlama penceresi ve top hızı, servis zamanlaması (top düşerken), bölünmüş ekranda yarı saydam kendi karakterin rahatsız edip etmediği, iPad fps.

- **Boks kişiye özel kalibrasyon (2026-12-04):** Eski kayıtlar isimsiz anahtardaydı; herkes bir kez yeniden kalibre edecek. İki telefonla dene: lobide her birinin kendi saati görünmeli, kalibrasyonsuz olan için maç beklemeli.

- **Boksun tamamı** (sadece sentetik veri + Playwright). Özellikle: kalibrasyon adımlarının akışı ve iPad'deki resimli talimatın anlaşılırlığı, eğilme ve gard algılaması, düz / kroşe / aparkat ayrımı, poz geçişlerinin yumruk sayılmaması, iOS'ta ivme işareti. Eğilme / gard zayıfsa yedek plan: iPad kamerası (`docs/oyunlar/boks.md`).

- Golf putter: geri çekmeye dayalı yeni güç (30° = %100), titreme koruması, deneme çubuğunun 3 sn'de silinmesi.
- Golf TUT: iPhone'da yeni dokunma olaylarıyla basılı tutma.
- Golf yüz ve yol işaretleri: ters çıkarsa "Golf yüz yönü" düğmesi var.
- Yeni adreste her şeyin çalışması: kullanıcı açtı ama oyun deneme raporu yok.

## Yarım iş

Yok.

## 🎨 Son grafik işi: boks düşme, yüz, zil (2026-12-04, yayında)

- Yere düşme animasyonu (sendeleme → oturma → yatma, sayımda kıpırtı, kalkış, KO'da yerde kalma, kazananın sevinci), yüz ifadeleri (`js/games/boxing/face.js`), zil sesi (`sfx.bell`). Ayrıntı `docs/GRAFIK.md` → Boks.
- Kendi boksörün düşünce kamera yandan sinematiğe geçer. Sonuç kartı KO'da 3.4 sn, sayıda 2.2 sn sonra açılır.
- Doğrulama betikleri (scratchpad'de, depoda değil): CPU'yu durdur `g.boxers[1].ai.next = 1e9`; yandan sabit kamera için `__salla.renderer.humans = []` ve `sideCam`'i değiştir; TKO için `g.boxers[1].kd = 2; g.knockdown(g.boxers[1])`. Maç bitince renderer.time ilerlemeyebilir: `waitForTimeout` kullan.
- Gerçek iPad'de görülmedi: zil sesinin tınısı, fps.
- Sıradaki grafik fikri: rakip boksörün vücudu (çıplak gövde / kaslar). Gerçek iPad fps'i düşükse `arena.js`'te seyirci / huzme sayısını kaliteye bağla.

## Bilinen sorun

- **Seyrek kalan test (2026-12-04):** `npm test` bir kez 71/72 verdi, sonraki 16 koşuda hiç tekrarlamadı. Hangi testin kaldığı kaydedilmedi; rastgeleliğe bağlı bir simülasyon testi olabilir. Tekrar görülürse `not ok` satırını kaydet ve o testi tohumlu (seeded) yap.

## Önerilen sıradaki adımlar

0. **Yarış:** kullanıcı telefonla denesin; sonra **2. harita** (kullanıcı "tek tek ekleriz" dedi; aday: sahil yolu gün batımı / dağ-orman / çöl kanyonu — kullanıcıya sor). Yeni harita = `js/games/racing/maps.js`'e girdi + `render.js` `THEMES`'e tema sınıfı (city.js örnek) + `host.html` `#rcmapSeg` düğmesi. Grafik fikirleri `docs/GRAFIK.md` → Yarış.

1. **Boksu gerçek telefonla dene** ve geri bildirime göre ayarla (`/algoritma boks ...`). Görünüm 2026-12-04'te yenilendi (eldiven, salon, seyirci); iPad'de fps ölçülmeli. Düşme, yüz ifadeleri ve zil yapıldı; sıradaki grafik işi: rakip boksörün vücudu (çıplak gövde / kaslar).
2. Kullanıcının golf putter ve TUT geri bildirimini al, gerekirse ayarla (algoritma hattı).
3. **Sensör kaydı** (boks için de çok faydalı) (kullanıcı onayladı; tasarım `docs/YOL_HARITASI.md` madde 1). Bundan sonraki bütün hassasiyet işlerini hızlandırır. Başlatma: `/algoritma sensör kaydı`.
4. Grafik hattında ilk iş için kullanıcıya hangi oyunun görüntüsünden başlamak istediğini sor.
5. **Masa tenisini telefonla dene** (`/algoritma masa tenisi ...` / `/grafik masa tenisi ...`). Grafik sırası: hayalet karakterin yüz çizgileri, uzanma animasyonu, masa tenisine özgü ince karakter.
6. Yeni oyun: kullanıcı seçecek (öneri: beyzbol).
