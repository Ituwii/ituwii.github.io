# 🏓 Masa tenisi

> Durum: ilk sürüm yayında (2026-12-04). Gerçek telefonla henüz denenmedi.
> Spor kimliği kodda `pingpong`. Dosyalar: `js/games/pingpong/`, `js/host/pingpong.js`, `js/controller/pingpong.js`.

## Kullanıcı kararları (2026-12-04)

- **Modlar:** 1v1, 2v2 (çiftler), CPU'ya karşı (Kolay / Orta / Zor; boş yerleri CPU doldurur), 🎯 Antrenman (top makinesi).
- **Maç uzunluğu lobide seçilir:** 6 sayı (Wii gibi kısa), 11 sayı (gerçek kural), 3 oyundan 2 (11'er sayı). Hepsinde 2 fark.
- **Kontrol:** zamanlama + falso + raket açısı (önerilen seçenek).
  - Erken / geç vurmak yönü belirler (tenis gibi).
  - Aşağıdan yukarı sallamak topspin, yukarıdan aşağı sallamak kesme (backspin).
  - Telefonun (raketin) yüzü açık ya da kapalıysa top yükselir ya da alçalır; fazlası dışarı ya da fileye gider.
- **Kamera:** iki tarafta da insan oyuncu varsa bölünmüş ekran, her oyuncu kendi arkasından görür (boks 1v1 gibi). Tek tarafta insan varsa tek kamera o tarafın arkasından.

## Gerçek spor ve Wii karşılığı

- Masa 2,74 × 1,525 m, yükseklik 76 cm, file 15,25 cm. Top 40 mm.
- Servis: top avuçtan en az 16 cm atılır, önce kendi yarı sahana, sonra rakibin yarı sahasına sekmeli. Fileye değip doğru düşerse **let** (tekrar).
- Servis her 2 sayıda değişir; 10–10'dan sonra (6 sayılıkta 5–5) her sayıda.
- Çiftlerde servis sağ yarıdan çapraz sağ yarıya atılır; oyuncular **sırayla** vurur (servis atan → karşılayan → servis atanın eşi → karşılayanın eşi).
  Servis sırası: A1→B1, B1→A2, A2→B2, B2→A1 (gerçek kuraldaki dönüş).
- Wii'deki gibi karakter topa kendi gider; oyuncu sadece zamanlama ve vuruş şeklini yapar.

## Telefon kontrolü

| Hareket | Oyunda |
|---|---|
| Telefonu küçük bir raket gibi tut: alt ucundan kavra, ekran raketin yüzü | — |
| Top gelince bir kez salla | Vuruş. Her topa tek hak (rastgele sallama cezalı) |
| Erken / geç sallamak | Yöne küçük katkı (telefon nişanı yoksa tek belirleyici). Asıl yön: nişan (aşağıda 2. tur) |
| Hızlı sallamak | Güç: top daha hızlı ve derin |
| Aşağıdan yukarı sallamak | Topspin: top hızlı, inişte kıvrılır, sekince hızlanır |
| Yukarıdan aşağı sallamak | Kesme: yavaş, alçak, sekince yavaşlar |
| Raket yüzünün açısı (temas anında) | Topun kalkış açısı. Gelen falsoya göre "doğru açı" değişir |
| Servis: bir salla (top atılır), top düşerken tekrar salla | Servis. İdeal an atıştan ~0.5 sn sonra |

### Raket açısı (oyunun derinliği)

- Telefon yönelimi jiroskop + yerçekimi ile izlenir (boks ile aynı yöntem). Temas anında **vuran yüzün** (ekran ya da arka yüz; hareket yönünden bulunur) yatayla açısı ölçülür: + açık (yukarı bakıyor), − kapalı.
- **İdeal açı:** `ideal = −18° × gelen falso − 12° × kendi falson` (falso −1..+1). Gerçekteki gibi: topspin gelen topu kapalı yüzle karşıla, kesme gelen topu açık yüzle; topspin vurmak için yüzü kapat, kesmek için aç.
- Lobide **"Raket açısı"** seçimi tolerans verir: Kolay ±25°, Orta ±15°, Gerçekçi ±8°. Tolerans içinde açı topu etkilemez. Dışındaki her derece kalkış açısını 0,55° değiştirir; top gerçekten fileye ya da dışarı gider (fizikle).
- Telefon her vuruştan sonra açıyı gösterir: "Raket 22° açık (ideal 8°)".

## 2. tur (2026-12-04): tutuş, nişan, canlı raket — "videodaki gibi"

Kullanıcı bir Switch Sports masa tenisi videosu gösterdi. Mekanikler ve his hedeflendi; görünüm özgün kaldı.

| Telefonda | Oyunda |
|---|---|
| Raketi forehand ya da backhand **tutmak** (canlı) | Karakter topu o tarafına alacak şekilde yerleşir (yetişebildiği kadar). Ekrandaki raket telefonu birebir izler |
| Top gelirken tutuşu değiştirmek | Temasa ≥ 0.14 sn varsa plan yeni tarafa geçer (`setGrip` → yeniden planlama) |
| Topun geldiği tarafın tersiyle sallamak | **Iska** ("Ters taraf: backhand gerekiyordu!") |
| Raket yüzünü / savurmayı sağa-sola yöneltmek | Nişan: telefonun ölçtüğü `aim` (−1 sol … +1 sağ) yönü belirler; zamanlama %25 katkı verir |

- **Kalibrasyon (15 sn, kişiye özel, `salla.ppcal.<ad>`):** 3 düz forehand + 3 düz backhand (ekranın ortasına). Öğrenilen: hangi telefon yüzü forehand (`fhFace`), ileri yön F, her vuruş türünün "düz" yüz/savurma açıları. iPad'de resimli talimat (`js/host/ppcal.js`, boks paneli `item.kit` ile ortak).
  - Maç başında kalibrasyonsuz insan varsa maç bekler; iPad'de "Beklemeden başla" (`ttcalskip` telefonda kalibrasyonu kapatır; ilk vuruş "düz" sayılır).
  - Lobide her oyuncu için "✅ kalibre 14:32 / ⏳ kalibrasyon gerekli"; telefonda "🏓 Raket kalibrasyonu" düğmesi.
- **Sabitler** (`PP` in game.js): `HUMAN_SPEED` 2.8 m/s (eskiden 3.6; tutuş tarafına yerleşme sınırlı olsun), `GRIP_BIAS` 0.6, `AIM_TIMING` 0.25, `REPLAN_MIN` 0.14 sn. Telefonda (`PADDLE`): `gripOn` 0.25, `aimFull` 25°, `aimFace` 0.7, `fAdapt` 0.04.
- **Görünüm:** Boğaz kıyısında açık hava stadı (`venue.js`), videodaki gibi arkadan-yukarıdan kamera, hayalet kendi karakter (opaklık 0.24) ve opak büyük raket, falsoya göre renkli şerit iz (topspin turuncu, kesme mavi, düz beyaz, smaç sarı, servis mor), geniş çömelik duruş. Ayrıntı `docs/GRAFIK.md`.

## Fizik (`js/games/pingpong/ball.js`)

- Sabit adım 1/240 sn. Hava direnci `a = −KD·|v|·v` (KD 0.12). Magnus: falso `s` (−1..1, + topspin) için düşey düzlemde hıza dik ivme `KM·s·|v|²` (KM 0.05). Falso havada yavaş söner.
- Masa sekmesi: düşey katsayı 0.88 (topspinde biraz az), yatay hız `×(0.9 + 0.12·s)`, falso ×0.6.
- File: üst bant (son 2 cm) top geçer ama yavaşlar; aşağısı topu durdurur.
- `solveShot`: hedef iniş noktasına giden hızı, fiziği simüle ederek (aynı adım) bisection ile bulur; fileyi aşamıyorsa yavaşlatıp yükseltir.
- `solveServe`: önce kendi yarı sahada `z1`'e, sonra rakip yarı sahada hedefe sekecek hızı bulur.

## Kurallar ve motor (`js/games/pingpong/game.js`)

- Tenis motorundan uyarlandı: zamanlama penceresi, tek hak (`plan.burned`), gecikmeli vuruşu geri sarma (`retroHit`), CPU.
- Sayı kaybı: top kendi yarı sahana sekti (servis dışında), masaya hiç değmedi, fileden döndü, iki kez seken topu vuramadın.

## Görünüm

Temel görünüm `docs/GRAFIK.md` → Masa tenisi. Kendi karakterin kendi görüntünde yarı saydam (masayı kapatmasın).

## Açık sorular / sonraki adımlar

- Gerçek telefonda raket açısı ölçümü (ekran mı arka yüz mü vuruyor) doğru mu? Kayarsa "Raket açısı sıfırla" düğmesi eklenebilir.
- Top hızları ve zamanlama penceresi gerçek oyuncuyla ayarlanmalı.
