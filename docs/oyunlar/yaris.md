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
- `js/games/racing/camclear.js` — yayın kamerası (3 kişide 4. bölme) için kutu–ışın görüş kontrolü ve açık konum seçimi (`pickTvSpot`); saf, node testli.
- `js/controller/steer.js` — `SteerWheel`: telefon direksiyonu.

## Yön kuralı

Yatay düzlem x–z. heading h: ileri f = (cos h, sin h), sağ = (−sin h, cos h). Pistte yanal sapma `lat` + = sağ, eğrilik + = sağa dönüş. Direksiyon +1 = sağ. three.js'te arkadan bakan kamerada +z sağ kalır.

## Fizik sabitleri (`CAR`)

| Sabit | Değer | Not |
|---|---|---|
| Kütle | 1300 kg | |
| Güç / çekiş | 130 kW, 7200 N | 0-100 ≈ 5-6 sn, son hız ≈ 225 km/s |
| Fren | 13 000 N, %30'u arkada | 100→0 ≈ 39 m |
| Fren basıncı | 0.15 sn'de dolar, 0.08 sn'de boşalır (`BRAKE_RISE/FALL`) | düğme dijital, fren hidrolik gibi |
| EBD + frende ESC | arka fren ≤ arka tutunmanın %30'u; frende kayma eşiği 0.04 rad, sönüm ×8 | 2026-12-10: "frene basınca hemen kayıyor" → "gerçek hayattaki gibi" |
| Tutunma μ | 1.15 | |
| Viraj sertliği | ön 85k, arka 125k N/rad | hafif önden kayma (güvenli) |
| Direksiyon | 0.55 rad / (1 + (v/24)²), en az 0.07 | hıza bağlı kilit (yardım) |
| Virajda tam fren (150 km/s) | kayma: direksiyon 0.15 → 2.9° (önce 37.7°), 0.35 → 3.8° (önce 49.2°), 0.6 → 5.2° | araba yine döner; test `virajda tam fren savrulmaz` |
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
- Ölçüm (Gece Şehir): ideal tur 58.6 sn; Zor ≈ 60 sn, Orta ≈ 63 sn, Kolay ≈ 68 sn. Fren düzeltmesinden sonra (2026-12-10): Zor 59.5, Orta 62.5, Kolay 67.5 sn.

## Telefon direksiyonu (`SteerWheel`)

- **2. sürüm (2026-12-10, kullanıcı: iPhone'da "hiç dönmüyor"):** açı = telefonun **uzun kenarının eğimi** `e = asin(gy/|g|) × sign(gx)`. Telefon dik, geriye yatık ya da neredeyse düz (Asphalt gibi) tutulsa da çalışır; ekranı ileri-geri yatırmak direksiyonu oynatmaz. 1. sürüm ekran düzlemindeki dönüşü (atan2(gx, gy)) ölçüyor, telefon yatık tutulunca değeri donduruyordu; jiroskop da kaldırıldı (ivme yumuşatma τ 0.04 sn, gecikme ≈ 40 ms).
- `gy × sign(gx)` iOS/Android ivme işareti farkından etkilenmez. Sağ uç aşağı = sağa (+).
- Değer "Ortala" anına göredir (geri sayım 3'te ve düğmeyle). Dik tutuştan (|gy|/|g| > 0.8, 0.6 sn) yana geçince ya da ters yana çevirince kendiliğinden yeniden ortalanır; 75°'den uzakta 0.4 sn kalırsa da.
- Ölü bölge 3°, tam kilit 40° (hassasiyet 0 → 55°, 1 → 25°), üs 1.25.
- **Yarışta kilit (3. düzeltme, 2026-12-10; kullanıcı: "çok sola/sağa alınca ekrana bir şey gelip direksiyon bozuluyor"):** sert direksiyon (≈55°+) telefonu dik tutmaya benziyordu → 0.6 sn sonra "yan çevir" uyarısı çıkıyor, kumanda dönüyor, geri gelince merkez kayıyordu. Artık yarış başında (`lock(true)`) tutuşun yanı sabitlenir: yarışta otomatik yeniden ortalama, uyarı ve kumanda dönüşü yok; 90°'yi geçen açı sürekli uzatılır (110° = tam kilit). Geri sayımda telefon dik tutuluyorsa yana çevrildiği anda bir kez ortalanır. "Ortala" düğmesi (`recenter`) yanı da yeniden okur. Yarış dışında eski davranış.
- **Dik yön kilidi (iPhone):** sayfa dikey kalır, telefon yan tutulunca kumanda CSS ile ±90° döner (`layoutRacePad`, `.race-pad.turned`): FREN kullanıcının solunda, GAZ sağında. Yön: telefonun üstü solda → 90°, sağda → −90° (`uiRot`; `gz` işaretinden platform kuralı, ilk tahmin iOS → −1). Telefon 0.6 sn dik tutulursa "Telefonu yan çevir" uyarısı.

## Gerçek cihazda doğrulanmayanlar

Hepsi (2026-12-10): direksiyon yönü ve 40° tam kilit rahat mı, gecikme, düğme yerleri, iPad fps (bölünmüş ekran), fizik hissi.

## Sonraki haritalar (fikir)

Sahil yolu (gün batımı), dağ ve orman, çöl kanyonu. Kullanıcı sırayı seçecek.
