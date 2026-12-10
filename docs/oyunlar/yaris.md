# 🏎️ Yarış

Telefonu direksiyon gibi tutup sağa/sola çevirerek oynanan araba yarışı. Asphalt / Forza hissi, kendi görünümümüz ve haritalarımız.

## Kullanıcı kararları (2026-12-10)

| Konu | Karar |
|---|---|
| Oyuncu | 1–4 kişi; iPad ekranı 1 / 2 / 4'e bölünür; boş yerleri CPU doldurur (pistte 6 araba) |
| Kontrol | Telefon yatay, direksiyon = ekran düzlemindeki dönüş. **GAZ** sağ başparmak, **FREN** sol başparmak (durunca geri vites), ortada **NİTRO** |
| Boost | Yerdeki nitro kutuları (çubuğu %35 doldurur, düğmeyle yakılır) + hız şeritleri (anında 1.4 sn itiş) |
| İdeal rota | Forza tarzı yerde çizgi: yeşil (gaz), sarı (gazı bırak), kırmızı (fren!). Renk = hızın / o noktadaki hedef hız |
| Fizik | Yarı-gerçekçi: lastik tutunması, ağırlık aktarımı, savrulma, fren mesafesi; hafif denge yardımı |
| Tur | Lobide 1 / 3 / 5 (varsayılan 3); bir tur ≈ 1 dk |
| Klavye | Yok (sadece telefon). Geliştirici testi için gizli klavye var |
| Haritalar | Birer birer eklenecek. 1.: **Gece Şehir** (neon, gökdelen, ıslak asfalt) |

## Dosyalar

- `js/games/racing/track.js` — `Track`: kapalı centripetal Catmull-Rom merkez çizgisi, 1 m örnek, tanjant, sağ normal, eğrilik, `project(x,z,hint)`.
- `js/games/racing/racingline.js` — `buildRacingLine`: yumuşatılmış ideal rota (yanal sapma `lat[i]`) ve hedef hız `v[i]`; `lineColorClass(oran)`.
- `js/games/racing/car.js` — `stepCar`: bisiklet modeli; `CAR` sabitleri.
- `js/games/racing/maps.js` — `MAPS`. Yeni harita = yeni girdi + render teması.
- `js/games/racing/game.js` — `RaceGame`: geri sayım, tur, sıra, duvar, çarpışma, kutu, şerit, CPU.
- `js/controller/steer.js` — `SteerWheel`: telefon direksiyonu.

## Yön kuralı

Yatay düzlem x–z. heading h: ileri f = (cos h, sin h), sağ = (−sin h, cos h). Pistte yanal sapma `lat` + = sağ, eğrilik + = sağa dönüş. Direksiyon +1 = sağ. three.js'te arkadan bakan kamerada +z sağ kalır.

## Fizik sabitleri (`CAR`)

| Sabit | Değer | Not |
|---|---|---|
| Kütle | 1300 kg | |
| Güç / çekiş | 130 kW, 7200 N | 0-100 ≈ 5-6 sn, son hız ≈ 225 km/s |
| Fren | 13 000 N, %30'u arkada | 100→0 ≈ 40-50 m |
| Tutunma μ | 1.15 | |
| Viraj sertliği | ön 85k, arka 125k N/rad | hafif önden kayma (güvenli) |
| Direksiyon | 0.55 rad / (1 + (v/24)²), en az 0.07 | hıza bağlı kilit (yardım) |
| Denge yardımı | ASSIST 0.5 | dönüş hızı μg/v'yi aşarsa ve gövde kayması > 0.12 rad ise sönümler |
| Nitro | güç ×1.45 + 3200 N, dolu çubuk 3.2 sn | |
| Şerit | +4200 N, 1.4 sn | |

## Kurallar

- Geri sayım 3.5 sn (3-2-1-BAŞLA); bu sürede arabalar kıpırdamaz.
- Tur sayımı kesintisiz mesafe (`dist`) ile: ızgara çizginin gerisindedir (dist < 0). `floor(dist / L)` en yüksek değeri tur sayısıdır; geri gidip yeniden geçmek saymaz. Duvarlar kestirmeyi engeller.
- Ters yön: pist yönündeki hız < −3 m/s 1 sn sürerse "Ters yön" olayı.
- Duvar: yol kenarında itme + %25 sekme + sürtünme kaybı.
- Arabalar arası: önde ve arkada birer daire (r 1 m), %30 esnek çarpışma.
- Yarış sonu: bütün insanlar bitirince (3 sn sonra), herkes bitirince ya da ilk bitirenden 25 sn sonra. Bitiren insanın arabasını CPU sürer.
- Telefondan 1.5 sn komut gelmezse gaz bırakılır.

## CPU

- İdeal rotayı saf takip (pure pursuit, bakış 7 + 0.5·v m), önündeki kısa bölgenin en düşük hedef hızı × tempo.
- Tempo: Kolay 0.84, Orta 0.91, Zor 0.975 (±%1.5 kişisel). Hafif lastik bant: önde 120 m'den fazla açılırsa %6 yavaş, 150 m geride kalırsa %3 hızlı.
- Önünde yavaş araba varsa 3.6 m yana kayar (sollama). Küçük rastgele hatalar (Kolay'da daha çok).
- Sıkışırsa geri vitesle kurtulur ve 3 sn diğer arabaların içinden geçebilir.
- Ölçüm (Gece Şehir): ideal tur 58.6 sn; Zor ≈ 60 sn, Orta ≈ 63 sn, Kolay ≈ 68 sn.

## Telefon direksiyonu (`SteerWheel`)

- Açı yerçekiminden: θ = atan2(gx, gy). Jiroskopun z hızıyla tamamlayıcı filtre (τ 0.12 sn). Jiroskop işareti kullanım sırasında ivmeyle karşılaştırılıp öğrenilir; uyumsuzsa kullanılmaz.
- Değer "Ortala" anına göredir → yatay-sol/sağ tutuş ve iOS/Android işaret farkı sorun olmaz.
- Ekrana bakana göre saat yönü = sağ. Ölü bölge 3°, tam kilit 40° (hassasiyet 0 → 55°, 1 → 25°), üs 1.25.
- 75°'den uzakta 0.4 sn kalırsa (dikeyden yataya geçiş) kendiliğinden yeniden ortalanır.
- Telefon yere paralelse (|gz|/|g| > 0.8) son değer korunur.

## Gerçek cihazda doğrulanmayanlar

Hepsi (2026-12-10): direksiyon yönü ve 40° tam kilit rahat mı, gecikme, düğme yerleri, iPad fps (bölünmüş ekran), fizik hissi.

## Sonraki haritalar (fikir)

Sahil yolu (gün batımı), dağ ve orman, çöl kanyonu. Kullanıcı sırayı seçecek.
