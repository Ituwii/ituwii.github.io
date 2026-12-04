# Şu anki durum

> Her oturum sonunda güncelle: ne bitti, ne yarım kaldı, sıradaki adım. Uzun işlerde ara ara da güncelle (sıkıştırmaya karşı).

**Son güncelleme:** 2026-12-04

## Yayında

https://ituwii.github.io. Ana depo `ituwii/ituwii.github.io`, dal `main`. Eski adres yönlendiriyor.
- 🎾 Tenis: 1v1, 2v2, antrenman, 3 kort zemini.
- 🎳 Bowling: 1–4 kişi, CPU, 3 / 5 / 10 frame.
- ⛳ Golf: 1–4 kişi, CPU, 54 delik + Karışık, 3 hassasiyet seviyesi.
- 🥊 Boks (2026-12-04): 1v1 / CPU / pad antrenmanı, 1 ya da 2 telefon, kalibrasyon. `docs/oyunlar/boks.md`.
- Testler: 73/73 geçiyor.

## Gerçek cihazda doğrulanmayanlar (kullanıcıdan geri bildirim bekleniyor)

- **Boks kişiye özel kalibrasyon (2026-12-04):** Eski kayıtlar isimsiz anahtardaydı; herkes bir kez yeniden kalibre edecek. İki telefonla dene: lobide her birinin kendi saati görünmeli, kalibrasyonsuz olan için maç beklemeli.

- **Boksun tamamı** (sadece sentetik veri + Playwright). Özellikle: kalibrasyon adımlarının akışı ve iPad'deki resimli talimatın anlaşılırlığı, eğilme ve gard algılaması, düz / kroşe / aparkat ayrımı, poz geçişlerinin yumruk sayılmaması, iOS'ta ivme işareti. Eğilme / gard zayıfsa yedek plan: iPad kamerası (`docs/oyunlar/boks.md`).

- Golf putter: geri çekmeye dayalı yeni güç (30° = %100), titreme koruması, deneme çubuğunun 3 sn'de silinmesi.
- Golf TUT: iPhone'da yeni dokunma olaylarıyla basılı tutma.
- Golf yüz ve yol işaretleri: ters çıkarsa "Golf yüz yönü" düğmesi var.
- Yeni adreste her şeyin çalışması: kullanıcı açtı ama oyun deneme raporu yok.

## Yarım iş

- **🏓 Masa tenisi (2026-12-04, dal `claude/masa-tenisi`):** tasarım `docs/oyunlar/masatenisi.md`. Bitti: `js/games/pingpong/{constants,ball,scoring,game}.js`, `js/controller/pingpong.js`, testler `tests/pingpong*.test.mjs` (26 test geçiyor). Sırada: `render.js` (bölünmüş ekran), `js/host/pingpong.js`, host/play HTML bağlama, Playwright, belgeler, yayın.

## 🎨 Son grafik işi: boks düşme, yüz, zil (2026-12-04, yayında)

- Yere düşme animasyonu (sendeleme → oturma → yatma, sayımda kıpırtı, kalkış, KO'da yerde kalma, kazananın sevinci), yüz ifadeleri (`js/games/boxing/face.js`), zil sesi (`sfx.bell`). Ayrıntı `docs/GRAFIK.md` → Boks.
- Kendi boksörün düşünce kamera yandan sinematiğe geçer. Sonuç kartı KO'da 3.4 sn, sayıda 2.2 sn sonra açılır.
- Doğrulama betikleri (scratchpad'de, depoda değil): CPU'yu durdur `g.boxers[1].ai.next = 1e9`; yandan sabit kamera için `__salla.renderer.humans = []` ve `sideCam`'i değiştir; TKO için `g.boxers[1].kd = 2; g.knockdown(g.boxers[1])`. Maç bitince renderer.time ilerlemeyebilir: `waitForTimeout` kullan.
- Gerçek iPad'de görülmedi: zil sesinin tınısı, fps.
- Sıradaki grafik fikri: rakip boksörün vücudu (çıplak gövde / kaslar). Gerçek iPad fps'i düşükse `arena.js`'te seyirci / huzme sayısını kaliteye bağla.

## Bilinen sorun

- **Seyrek kalan test (2026-12-04):** `npm test` bir kez 71/72 verdi, sonraki 16 koşuda hiç tekrarlamadı. Hangi testin kaldığı kaydedilmedi; rastgeleliğe bağlı bir simülasyon testi olabilir. Tekrar görülürse `not ok` satırını kaydet ve o testi tohumlu (seeded) yap.

## Önerilen sıradaki adımlar

1. **Boksu gerçek telefonla dene** ve geri bildirime göre ayarla (`/algoritma boks ...`). Görünüm 2026-12-04'te yenilendi (eldiven, salon, seyirci); iPad'de fps ölçülmeli. Düşme, yüz ifadeleri ve zil yapıldı; sıradaki grafik işi: rakip boksörün vücudu (çıplak gövde / kaslar).
2. Kullanıcının golf putter ve TUT geri bildirimini al, gerekirse ayarla (algoritma hattı).
3. **Sensör kaydı** (boks için de çok faydalı) (kullanıcı onayladı; tasarım `docs/YOL_HARITASI.md` madde 1). Bundan sonraki bütün hassasiyet işlerini hızlandırır. Başlatma: `/algoritma sensör kaydı`.
4. Grafik hattında ilk iş için kullanıcıya hangi oyunun görüntüsünden başlamak istediğini sor.
5. Yeni oyun: kullanıcı seçecek (öneri: masa tenisi).
