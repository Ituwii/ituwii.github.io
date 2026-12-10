# Test ve doğrulama

## Birim ve simülasyon testleri

```bash
npm test        # node --test tests/*.test.mjs  (şu an 130 test, ~1-2 dk)
node --test --test-name-pattern="putter" tests/golfswing.test.mjs   # tek test
```

| Dosya | Ne test eder |
|---|---|
| `tests/tennis.test.mjs` | skor (deuce, tie-break), CPU maçları 1v1/2v2, insan zamanlaması, 200 ms geri sarma, rastgele sallayan kaybeder, servis hata oranı |
| `tests/bowling.test.mjs` | skor (mükemmel oyun 300, karışık oyun), split, falso kıvrılması (hızlı top az kıvrılır), lobutların kendiliğinden devrilmemesi, oluk topu, CPU oyunu bitirir |
| `tests/bowlswing.test.mjs` | sentetik sarkaç atışı: tutuştan ve ivme işaretinden bağımsızlık, kolu sola çekmek sola falso, karışık jiroskop eksenleri, geri sallarken bırakmak atış sayılmaz |
| `tests/golf.test.mjs` | 54 deliğin geçerliliği, sopa mesafeleri, falso yönü, putt mesafesi ve delik, CPU'lu 3 delik oyun |
| `tests/boxing.test.mjs` | savunma tablosu, iki telefonun birleşmesi, gecikme telafisi (geç gelen poz), açık kalma ve karşı yumruk, nakavt / KO / TKO, raunt arası ve kalibrasyon beklemesi, CPU zorluğu, pad antrenmanı |
| `tests/boxswing.test.mjs` | sentetik boks hareketleri (rastgele tutuş, sağ/sol el, karışık jiroskop eksenleri, çapraz duruş): kalibrasyon, poz algılama, yumruk türü, gövde yumruğu, geri çekme sayılmaz, titreme sayılmaz, güç, ileri yönün tazelenmesi, raunt başı gard kontrolü, kalite uyarısı |
| `tests/pingpong.test.mjs` | masa tenisi skoru (11/6 sayı, 2 fark, servis dönüşü, çiftler sırası), fizik (topspin kısa düşer, solveShot / solveServe hedefe iner, file, zemin), CPU maçları, çiftlerde sırayla vurma, doğru açı içeride / çok açık dışarı / çok kapalı file, rastgele sallayan kaybeder, 180 ms geri sarma, servis hatası, let, antrenman. Rastgelelik tohumlu (`seeded`). 2. tur: ters tarafla sallamak ıska, karakterin tutuş tarafına yerleşmesi, tutuş değişince yeniden planlama, telefon nişanının yönü. |
| `tests/pingpongswing.test.mjs` | sentetik oyuncu (art arda vuruşlar, yavaş poz geçişleri): yüz açısı (±6°), topspin / kesme / düz, güç, kıpırdama, kalibrasyon (3 tutuş/yön düzeni), forehand/backhand ayrımı, nişan (düz ~0, 18° sağ/sol), canlı tutuş değişimi, backhand'de aynı yüz uyarısı, karışık jiroskop eksenleri |
| `tests/racing.test.mjs` | yarış: pist izdüşümü, haritaların kendini kesmemesi ve ~1 dk tur, ideal rota ve hedef hız, araba 0-100 / son hız / fren mesafesi, sağa direksiyon sağa döner, nitro, savrulma yardımı, geri sayım, tur sayımı (geri gidip geçmek sayılmaz), kutu ve şerit, duvar, 6 CPU 3 turu bitirir, zor > kolay, insan bitirince biter, komut gelmezse gaz bırakılır |
| `tests/racesteer.test.mjs` | sentetik direksiyon: yatay-sol/sağ × Android/iOS işareti, ölü bölge ve 40° kilit, sonradan merkez, jiroskop öğrenme (ters / yanlış eksen), gürültü, düz tutuş, hassasiyet |
| `tests/golfswing.test.mjs` | sentetik golf sallaması (yüz, yol, güç), TUT mantığı, putter, kıpırdama ve titreme, çubuk sıfırlanması |

**İlkeler:**
- Hata düzeltirken önce hatayı yeniden üreten testi yaz ve **eski kodda başarısız olduğunu gör**. Bunun için dosyayı geçici olarak `git show HEAD:dosya > dosya` ile eski haline getir, testi çalıştır, sonra geri yükle.
- Node'da `navigator`, `performance` ve `localStorage` taklit edilir. `performance` ve `navigator` salt-okunur getter olduğu için `Object.defineProperty` kullanılır.
- Simülasyon testleri rastgeleliğe bağlıysa tohum kullan ya da eşiği istatistiksel olarak güvenli seç. Tenis maç testleri bu yüzden 'set' formatında ve 240 sn sınırla koşar.

## Tarayıcıda uçtan uca (Playwright)

- Chromium ve Playwright kurulu: `require('playwright')`. Yeniden kurma.
- WebGL için: `chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] })`.
- Sunucu: depo kökünde `python3 -m http.server 8765`.
- **Aynı tarayıcı bağlamında** host ve telefon sayfaları açılır. `?local=1` BroadcastChannel ile çalışır; farklı bağlamlar birbirini görmez.
  - Dokunmatik telefon için bağlamı `{ hasTouch: true }` ile aç.
  - Basılı tutmayı CDP `Input.dispatchTouchEvent` ile taklit et.
- **Örnek akış:**
  1. host: `host.html?local=1&room=1357`, spor çipine tıkla, seçenekleri seç.
  2. telefon: `play.html?local=1&room=1357`, `#name` doldur, `button[type=submit]`, `waitForURL(/go=1/)`, `#readyBtn`.
  3. host: `#startBtn`. Boksta telefonun kalibrasyonu yoksa maç bekler: host'ta `for (const m of __salla.members.values()) m.cal='ok'; __salla.boxCtx.onCal()`. Klavye: J/K/L yumruk, oklar poz.
  4. Oyun durumu `window.__salla.game` ile okunur ve sürülür. Ör. golf: `g.swing(p.idx, {power, face, path})`.
- Sayfa hatalarını topla: `page.on('pageerror')`, `page.on('console')` (error ve WebGL uyarıları).
- Swiftshader yavaştır; 3 delik golf 5 dakikayı aşar. Uzun koşuları arka planda çalıştır, bitmesini bekle, ekran görüntülerine `Read` ile bak.
- Betikleri depoya değil oturumun scratchpad klasörüne yaz.

## Gerçek cihaz

- Bu ortamda gerçek telefon yok. Sensör davranışı ancak kullanıcının denemesiyle doğrulanır.
- Kullanıcıya her değişiklikten sonra **neyi nasıl deneyeceğini** ve **telefonda hangi değeri okuyup bildireceğini** söyle. Örnekler: golfte `#gDbg` satırı ("yüz 3° kapalı · yol düz") ve `#lastSwing` satırı ("ω 950°/s · geri 180°"); bowlingde falso dökümü.

## Yayın doğrulama

```bash
# ana depo (main'e push sonrası): test + yayın koşusu
gh api "repos/ituwii/ituwii.github.io/actions/runs?per_page=2" --jq '.workflow_runs[] | "\(.name) \(.head_sha[0:7]) \(.status) \(.conclusion)"'
# yayınlanan adres
gh api "repos/ituwii/ituwii.github.io/deployments?per_page=1" --jq '.[0].id'   # → .../deployments/<id>/statuses
```

- `sleep` döngüsü yerine arka planda `until ...; do sleep 5; done` kullan.
- Bu ortam `*.github.io` adresini açamaz (proxy 403). Yayını Actions ve deployments API'si üzerinden doğrula.
