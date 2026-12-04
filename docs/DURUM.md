# Şu anki durum

> Her oturum sonunda güncelle: ne bitti, ne yarım kaldı, sıradaki adım. Uzun işlerde ara ara da güncelle (sıkıştırmaya karşı).

**Son güncelleme:** 2026-12-04

## Yayında

https://ituwii.github.io. Ana depo `ituwii/ituwii.github.io`, dal `main`. Eski adres yönlendiriyor.
- 🎾 Tenis: 1v1, 2v2, antrenman, 3 kort zemini.
- 🎳 Bowling: 1–4 kişi, CPU, 3 / 5 / 10 frame.
- ⛳ Golf: 1–4 kişi, CPU, 54 delik + Karışık, 3 hassasiyet seviyesi.
- Testler: 38/38 geçiyor.

## Gerçek cihazda doğrulanmayanlar (kullanıcıdan geri bildirim bekleniyor)

- Golf putter: geri çekmeye dayalı yeni güç (30° = %100), titreme koruması, deneme çubuğunun 3 sn'de silinmesi.
- Golf TUT: iPhone'da yeni dokunma olaylarıyla basılı tutma.
- Golf yüz ve yol işaretleri: ters çıkarsa "Golf yüz yönü" düğmesi var.
- Yeni adreste her şeyin çalışması: kullanıcı açtı ama oyun deneme raporu yok.

## Yarım iş

**🥊 Boks (2026-12-04, dal `claude/boks-oyunu`).** Tasarım `docs/oyunlar/boks.md`. Bitti: 1) `js/controller/boxing.js` + `tests/boxswing.test.mjs` 2) `js/games/boxing/{game,training}.js` + `tests/boxing.test.mjs`. Bağlama (host/boxing.js, main.js, host.html, play.html, controller/main.js, css) ve `render.js` yazıldı, tarayıcıda henüz denenmedi. Sıradaki: 5) Playwright uçtan uca 6) belgeler ve yayın. Kullanıcı 2026-12-04'te yeni bir fikir anlatmaya başladı (mesaj yarım kaldı), önce onu dinle.

## Önerilen sıradaki adımlar

1. Kullanıcının golf putter ve TUT geri bildirimini al, gerekirse ayarla (algoritma hattı).
2. **Sensör kaydı** (kullanıcı onayladı; tasarım `docs/YOL_HARITASI.md` madde 1). Bundan sonraki bütün hassasiyet işlerini hızlandırır. Başlatma: `/algoritma sensör kaydı`.
3. Grafik hattında ilk iş için kullanıcıya hangi oyunun görüntüsünden başlamak istediğini sor.
4. Yeni oyun: kullanıcı seçecek (öneri: masa tenisi).
