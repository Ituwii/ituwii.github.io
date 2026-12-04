# 🥊 Boks

> Durum: ilk sürüm yapım aşamasında (2026-12-04). Gerçek telefonla henüz denenmedi.

## Kullanıcı kararları (2026-12-04)

- **Telefon sayısı:** Oyuncu 1 ya da 2 telefonla oynar.
  - Tek telefon: telefonun olduğu el yumruk atar; düz yumruklar iki el arasında kendiliğinden sırayla atılır (1-2 kombinasyonu).
  - İki telefon: her el bir telefon. İkinci telefon **aynı isimle** katılır ve diğer eli seçer; iPad ikisini tek boksör yapar.
- **Modlar:** 1v1 iki oyuncu (bölünmüş ekran), CPU'ya karşı (Kolay / Orta / Zor), Antrenman (pad çalışması).
- **Kurallar:** Wii gibi raunt ve nakavt. 3 raunt (lobide 1 ya da 3 seçilebilir).
- **Kalibrasyon:** Kullanıcının isteği: "Ne zaman gerekiyorsa söylesin. Mümkünse tam raunt ortasında söylemesin."
  - İlk boks maçından önce tam kalibrasyon zorunlu; telefona kaydedilir.
  - Telefon oyun sırasında kalibrasyon kalitesini izler. Bozulduysa **raunt arasında** "kalibrasyon önerilir" der; raunt ortasında asla sormaz.
  - Raunt arasında kalibrasyon başlatılırsa iPad sonraki raundu bekletir (en fazla 60 sn).
  - **Kişiye özel (2026-12-04):** Kullanıcı: "Bir kişi kalibrasyon yapınca diğer telefon için de aynısı oluyor; herkeste farklı kalibrasyon olsun." İki ayrı telefonda ikincisi kalibrasyon istemeden maça girmiş.
    - Kodda kalibrasyon zaten telefona özeldi. Asıl açık: ilk raunt kalibrasyonsuz oyuncuyu **en fazla 90 sn** bekleyip kendiliğinden başlıyordu.
    - Düzeltmeler:
      - Süre sınırı kalktı. iPad'de "⏳ Kalibrasyon bekleniyor" kartı ve "Beklemeden başla" düğmesi (`game.skipCalibration()`).
      - Kayıt anahtarı oyuncu adına bağlı: `salla.boxcal.<ad>`. Aynı telefonu başka isim alırsa yeniden istenir.
      - Lobide "✅ kalibre 14:32". İki telefonda aynı kalibrasyon kimliği (`bxcal.id`) görülürse uyarı.
- Kullanıcının ilk fikri: "Oyuna başlamadan önce elleri yere götürürüz, kafaya götürürüz vs. ona bağlı kalibrasyon." Savunma ve geri çekilme hareketlerinde verinin çok iyi kullanılması isteniyor.

## Telefon neyi ölçebilir (tasarımın temeli)

| Ölçüm | Doğruluk | Kullanım |
|---|---|---|
| Yerçekimine göre açı (eğim) | çok iyi | Gard pozu (yüksek / alçak / sola / sağa eğilme / kol aşağı) |
| Ani doğrusal ivme | çok iyi | Yumruk anı, hızı, yönü |
| Dönme hızı (jiroskop) | çok iyi | Kroşede yatay yay, aparkatta yukarı dönüş |
| Odadaki konum | zayıf | Kullanılmaz (çift integral kayar) |

## Kalibrasyon akışı (telefonda, ~25 sn)

1. **Gard:** telefonu tutan yumruk çenede, sabit dur (1 sn).
2. **Alçak gard:** yumruk karın önünde.
3. **Sola eğil:** gard yukarıda, gövdeyle sola.
4. **Sağa eğil.**
5. **Kol aşağı:** kol yanda serbest.
6. **3 düz yumruk** (ekrana doğru). İleri yön (F) buradan öğrenilir.
7. **3 kroşe** (yandan yay çizerek).
8. **3 aparkat** (aşağıdan yukarı).

Her poz için telefonun kendi çerçevesindeki yerçekimi yönü kaydedilir. Her yumruk türü için kişisel "imza" (özellik vektörü ortalaması) kaydedilir.
Doğrulama: pozlar gard'dan en az 8° farklı olmalı; yumruk imzaları birbirinden yeterince ayrık olmalı. Değilse o adım ipucuyla tekrarlanır.
Kayıt: `localStorage['salla.boxcal']`, el (`R`/`L`) ile birlikte. El değişirse kalibrasyon yenilenir.

### iPad'de resimli talimat (kullanıcı isteği, 2026-12-04)

- Kullanıcı: "Kalibrasyon talimatları iPad ekranında çıksın ki sadece oraya bakarak bu kalibrasyonu yapabilelim."
- Telefon her adımda `bxcalstep{step}` gönderir: adım değişince, sayaç ya da hata değişince, tutma çubuğu %10 ilerleyince.
- iPad (`js/host/boxcal.js`) tam ekran panel açar. Lobide de maçta da görünür; iki telefon aynı anda kalibre ediyorsa yan yana.
- Panelde: SVG figür, büyük başlık, talimat, ipucu, ilerleme çubuğu, hata mesajı.
- Figür **arkadan görünüş**: oyuncu aynı tarafa yapar, ayna karışıklığı yok. Yeşil eldiven telefonun olduğu el.
- Yumruk adımlarında figür hareketi canlandırır: iki kare dönüşümlü, kesikli ok.
- Bitince 2.5 sn "✅ Hazır" gösterilir. Vazgeçilirse panel kapanır.

## Kontrol eşlemesi

| Hareket | Oyunda |
|---|---|
| Gard pozunda dur | Kafa bloğu (düzü tam, kroşeyi yarı keser) |
| Alçak gard | Gövde bloğu ve aparkat bloğu |
| Sola / sağa eğil | Sıyrılma: düz ve kroşe ıskalar |
| Kol aşağı | Gard düşük: alınan hasar ×1.25 |
| Düz yumruk | Hızlı, az hasar |
| Kroşe | Orta hız, yüksek gardı kısmen aşar |
| Aparkat | Yavaş, yüksek gardı tamamen aşar |
| Alçak gardda yumruk | Gövdeye vuruş |
| Yumruk atıp kolu uzatık bırakmak | Açık kalırsın: gard pozuna dönüp sabitlenene kadar savunma yok |

Savunma tablosu (kafaya; çarpan = alınan hasar):

| Savunma \ Saldırı | Düz | Kroşe | Aparkat |
|---|---|---|---|
| Yüksek gard | 0.1 (blok) | 0.45 | 1.0 |
| Alçak gard | 1.1 | 1.1 | 0.3 (blok) |
| Eğilme | 0 (ıska) | 0 (ıska) | 1.0 |
| Açık / yumruk atarken | 1.0 | 1.0 | 1.0 |
| Kol aşağı | 1.25 | 1.25 | 1.25 |

Gövdeye: yüksek gard 1.0, alçak gard 0.15, eğilme 0.8, açık 1.0.
Başarılı blok ya da sıyrılmadan sonraki 0.7 sn içinde atılan yumruk **KARŞI** sayılır (×1.5).

## Kurallar

- Can 100. Raunt 60 sn. Raunt arası 8 sn, araya +20 can.
- Can biterse yere düşer, 10'a kadar sayılır. Kalkmak için sayım bitmeden yumruk atmak gerekir (6 + 4 × önceki düşüş sayısı).
- Kalkınca can 40 (her düşüşte 10 eksik, en az 15). Maçta 3. düşüş = TKO.
- Süre biterse en çok hasar veren kazanır.

## Gecikme

- Telefon yumruğu algılar algılamaz (başlangıçtan ~120–180 ms sonra) tek mesaj gönderir: `bxpunch{type, power, conf, hand}`.
- Poz değişimleri `bxpose{pose}` ile gider. iPad gecikmeyi (rtt/2) geri sarar: yumruğun ve pozun gerçek zamanı kullanılır.
- Yumruğun oyundaki yol süresi: düz 0.22 sn, kroşe 0.32 sn, aparkat 0.34 sn. İsabet, savunanın o andaki pozuna göre çözülür.

## Algoritma özeti (ayrıntı `docs/HAREKET.md` → Boks)

- Yönelim izleyici: jiroskop integrali + işletim sisteminin yerçekimiyle eğim düzeltmesi. Dünya çerçevesinde ivme.
- İleri yön F: kalibrasyondaki düz yumruklardan; oyunda gard pozunda dururken telefonun yönünden tazelenir (kayma düzelir).
- Yumruk: doğrusal ivme eşiği → en yüksek hız vektörü ve toplam dönüş → 6 boyutlu özellik → en yakın kişisel şablon.
- Rastgele sallama: en az hız, ileri/yukarı yön şartı, geri çekme sırasında yeni yumruk sayılmaz; oyunda kol toparlanma süresi ve açık kalma cezası.

## Yedek plan: iPad ön kamerasıyla duruş (kullanıcı fikri, 2026-12-04)

Kullanıcı: "Tabletin ön kamerasıyla insanların nasıl durduğunu incelesek? … Bence ilk normal algoritmayı deneyelim, olmazsa bu yönteme başvurabiliriz."
- **Karar:** Önce telefon algoritması gerçek cihazda denenecek. Duruş algılaması (eğilme / gard) zayıf kalırsa kamera **yardımcı** olarak eklenecek.
- **Hibrit tasarım:** Yumruk (an, hız, tür) telefonda kalır. Duruş (eğilme, çömelme, gard yüksekliği) tarayıcıda iskelet modeliyle (MediaPipe Pose / MoveNet, `js/vendor/` içine) okunur. Kamera görmezse telefonun pozu yedektir. Görüntü iPad'den çıkmaz.
- Kamera iyi: eğilme, çömelme, bileklerin yüze göre yüksekliği. Kötü: kameraya doğru giden düz yumruk, 30 kare/sn bulanıklığı. Gecikme tahmini ~80–120 ms.
- İki oyuncu yan yana ekrana bakar (birbirine değil). Soldaki = boksör 1. Aralarında ≥1.5 m boşluk uyarısı.
- Riskler: eski iPad'de kare hızı (3D + model), ışık / mesafe (belden yukarısı görünmeli, ~2–3 m), iki kişinin üst üste binmesi, kamera izni.

## Görünüm

Ayrıntı `docs/GRAFIK.md` → Boks. 2026-12-04 kullanıcı isteği: "Eldivenler, ring, seyirci daha net ve güzel olsun; eldivene çok az benziyor." → gerçekçi eldiven modeli ve gece maçı salonu.

2026-12-04 (2. grafik oturumu, kullanıcının onayladığı üç öneri):
- **Yere düşme:** sendeleme → dizler bükülür → oturur → sırtüstü yatar. Sayımda kalkma denemeleri dirseklerde doğrulma olarak görünür. Kalkış ters sırayla ve sersem baş sallamasıyla. KO'da yerde kalır; kazanan kolları havada zıplar.
- **Yüz ifadeleri:** odaklı, acı, sersem (spiral göz + yıldızlar), baygın (X göz), sevinç, yenik.
- **Zil:** raunt başı 1, raunt sonu / maç sonu 3 vuruş.
- Kendi boksörün düşünce kamera yandan sinematik görünüme geçer; sonuç kartı KO'da 3.4 sn, sayıda 2.2 sn sonra açılır (sevinç görünsün diye).

## Bilinen sorunlar / açık sorular

- Gerçek telefon verisiyle ayarlanmadı (bkz. sensör kaydı planı).
- Eğilme, telefonun eğimiyle algılanıyor. Sadece bilek çevirerek de eğilme sayılabilir.
