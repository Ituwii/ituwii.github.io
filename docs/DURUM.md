# Şu anki durum

> Her oturum sonunda güncelle: ne bitti, ne yarım kaldı, sıradaki adım. Uzun işlerde ara ara da güncelle (sıkıştırmaya karşı).

**Son güncelleme:** 2026-12-04

## Yayında

https://ituwii.github.io. Ana depo `ituwii/ituwii.github.io`, dal `main`. Eski adres yönlendiriyor.
- 🎾 Tenis: 1v1, 2v2, antrenman, 3 kort zemini.
- 🎳 Bowling: 1–4 kişi, CPU, 3 / 5 / 10 frame.
- ⛳ Golf: 1–4 kişi, CPU, 54 delik + Karışık, 3 hassasiyet seviyesi.
- 🥊 Boks (2026-12-04): 1v1 / CPU / pad antrenmanı, 1 ya da 2 telefon, kalibrasyon. `docs/oyunlar/boks.md`.
- Testler: 72/72 geçiyor.

## Gerçek cihazda doğrulanmayanlar (kullanıcıdan geri bildirim bekleniyor)

- **Boksun tamamı** (sadece sentetik veri + Playwright). Özellikle: kalibrasyon adımlarının akışı ve iPad'deki resimli talimatın anlaşılırlığı, eğilme ve gard algılaması, düz / kroşe / aparkat ayrımı, poz geçişlerinin yumruk sayılmaması, iOS'ta ivme işareti. Eğilme / gard zayıfsa yedek plan: iPad kamerası (`docs/oyunlar/boks.md`).

- Golf putter: geri çekmeye dayalı yeni güç (30° = %100), titreme koruması, deneme çubuğunun 3 sn'de silinmesi.
- Golf TUT: iPhone'da yeni dokunma olaylarıyla basılı tutma.
- Golf yüz ve yol işaretleri: ters çıkarsa "Golf yüz yönü" düğmesi var.
- Yeni adreste her şeyin çalışması: kullanıcı açtı ama oyun deneme raporu yok.

## Yarım iş

Yok.

## 🎨 Sıradaki grafik işi: boks (kullanıcı onayladı 2026-12-04, yeni sohbette yapılacak)

Kullanıcı üç öneriyi de istedi. Başlatma: `/grafik boks düşme animasyonu, yüz ifadeleri, zil sesi`.

1. **Yere düşme animasyonu**
   - Şu an `render.js` → `animate()` içinde `f.down` (0..1) ile tüm gövde (`c.body`) x ekseninde geriye ~86° devriliyor; bacaklar havaya kalkıyor, doğal değil.
   - İstenen:
     - sendeleme → dizler bükülür → önce oturur → sırtüstü yatar
     - sayım sırasında kalkmaya çalışma kıpırtısı (`game.on('getup_try')` / `count` olayları var, host `js/host/boxing.js`'de)
     - kalkış animasyonu (`getup` olayı)
     - KO'da yerde kalma, kazananın sevinci (kollar havada)
   - Okunacak durum: `game.phase === 'knockdown'`, `game.down` (yerdeki boksör), `b.getUp {need, have, count, at}`, `game.result` (bitişte). Mantık değişmez.
2. **Yüz ifadeleri**
   - Kafa `createCharacter` (`js/games/tennis/characters.js`) içinden geliyor ve 3 oyunda ortak. Bu yüzden boksa özgü ifadeyi `boxing/render.js` içinde, kafaya (`c.headG`) ek parçalar takarak ya da göz / ağız meshlerini bularak yap; ortak dosyayı değiştirirsen tenis, bowling ve golfü de kontrol et.
   - İfadeler:
     - normal (odaklı kaşlar)
     - yumruk yiyince acı (gözler kısılır, ağız açık; `f.hit` var: `{t, type, k, side, body}`)
     - sersem (`b.stunUntil > game.time`: dönen yıldızlar / spiral gözler)
     - düşünce baygın (X gözler)
     - kazanınca sevinç
3. **Zil sesi** (`js/core/audio.js`, `sfx`)
   - Yeni `sfx.bell(n)`: metalik boks zili. Kodla üret, ör. birkaç ahenksiz kısmi frekans + uzun sönüm.
   - Raunt başı 1 vuruş: `js/host/boxing.js` → `phase === 'fight'`. Şu an `sfx.whistle()` var, değiştir.
   - Raunt sonu 3 vuruş: `break` olayı.
   - Nakavt / maç sonu: `over`.
- Doğrulama: Playwright betik örneği `docs/TEST.md` → boks satırı. Klavye: J/K/L yumruk, oklar poz. Nakavt için host'ta `__salla.game.boxers[1].hp = 2` yap ve yumruk at.
- Gerçek iPad fps'i henüz bilinmiyor (yeni salon ~200 çizim çağrısı). Kullanıcı yavaşlık bildirirse `arena.js`'te seyirci sayısını / huzmeleri kalite seviyesine bağla.

## Bilinen sorun

- **Seyrek kalan test (2026-12-04):** `npm test` bir kez 71/72 verdi, sonraki 16 koşuda hiç tekrarlamadı. Hangi testin kaldığı kaydedilmedi; rastgeleliğe bağlı bir simülasyon testi olabilir. Tekrar görülürse `not ok` satırını kaydet ve o testi tohumlu (seeded) yap.

## Önerilen sıradaki adımlar

1. **Boksu gerçek telefonla dene** ve geri bildirime göre ayarla (`/algoritma boks ...`). Görünüm 2026-12-04'te yenilendi (eldiven, salon, seyirci); iPad'de fps ölçülmeli. Sıradaki grafik işleri: düşme animasyonu, yüz ifadeleri, zil sesi, rakip boksörün vücudu (çıplak gövde / kaslar).
2. Kullanıcının golf putter ve TUT geri bildirimini al, gerekirse ayarla (algoritma hattı).
3. **Sensör kaydı** (boks için de çok faydalı) (kullanıcı onayladı; tasarım `docs/YOL_HARITASI.md` madde 1). Bundan sonraki bütün hassasiyet işlerini hızlandırır. Başlatma: `/algoritma sensör kaydı`.
4. Grafik hattında ilk iş için kullanıcıya hangi oyunun görüntüsünden başlamak istediğini sor.
5. Yeni oyun: kullanıcı seçecek (öneri: masa tenisi).
