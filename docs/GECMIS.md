# Geçmiş: istekler, geri bildirimler, kararlar

Kronolojik. Kullanıcının sözleri tırnak içinde, özetle. Yeni oturumlar bunu okuyarak kullanıcının beklentisini ve hassas olduğu noktaları anlar. **Her oturum sonunda yeni girdileri ekle.**

## 2026-12-02 — Başlangıç: tenis

- **İstek:** Instagram'daki gibi "herkes telefonunu Wii kolu gibi bağlıyor, jiroskopla tenis oynuyor". iPad'den web sitesiyle, gecikme mümkün olduğunca az.
  - Önce tenis: 1v1 ve 2v2.
  - İleride masa tenisi, boks vb.
  - "Olabildiğince güzel ve kaliteli."
  - "Emin değilsen sor, %100 emin olana kadar ilerleme."
- **Kararlar** (kullanıcı seçti):
  - 1v1 ve 2v2, boşlara CPU
  - WebRTC P2P ve GitHub Pages
  - 3D, karakter topa kendisi koşar
  - iPhone ve Android karışık
  - gerçek tenis skoru, format seçilebilir
  - Türkçe arayüz, QR ile katılma
- **Kullanıcının durumu:** "Bilgisayara erişimim yok, sadece iPad. Her şeyi sen hallet." Netlify'a sürükle-bırak yapılamadı, GitHub Pages seçildi. Kullanıcı depoyu public yaptı ve Pages'i elle ayarladı.
- **Hata:** "Telefondan girenler lobiye giremiyor, Bağlanıyor'da kalıyor."
  - Neden: P2P (ICE) bazı ağlarda kurulmuyordu ve zaman aşımı yoktu.
  - Çözüm: MQTT aktarma yolu paralel eklendi.
- **Geri bildirim:**
  - iPhone'da salla → "Geri Al" penceresi çıkıyor. Çözüm: katıldıktan sonra yazı alanı olmayan sayfa.
  - "Servisler çok dışarı gidiyor." Çözüm: hata dağılımı küçültüldü, atış gecikmesi telafi edildi.
  - "Wii'nin tenis algoritmasına benzesin. Rastgele sallayarak da oynanabiliyor." Çözüm: her topa tek hak, dar zamanlama pencereleri, Wii benzeri açık hata olasılıkları.
- **Video:** Kullanıcı bir .mov yükledi. Videodaki oyun bir reklamdı; mekanik alındı, görünüm alınmadı.
  - Tenise eklenenler: antrenman modu, smaç, kort zeminleri, iniş halkası, top izi, yeni kamera, tribünler.
- **Wii oyunları değerlendirmesi** (`YOL_HARITASI.md`): Kullanıcı golfü istedi. Önce bowling önerildi; kullanıcı bowlingi seçti.

## 2026-12-02 — Bowling

- **İstek:** "Olabildiğince kaliteli, falso mekaniği gerçekçi olsun."
- **Geri bildirim:** "Telefonu normal tutup sola çekerek atıyorum, sağ falso ya da düz veriyor."
  - Çözümler: çekme falsosu, 48'li jiroskop eksen eşleme kalibrasyonu, ivme işareti düzeltmesi, ters çevirme düğmesi, falso dökümü.
- **Sonuç:** "Bowling oyunu da baya bi iyi yapmışsın."

## 2026-12-03 — Golf

- **İstek:**
  - "Raket (sopa) değişimi ve Wii'deki gibi tutma ve bırakma mantığı. Olabildiğince Wii'deki gibi."
  - "Çok fazla map olması lazım."
  - "Vurma şekli doğru ve accurate olmalı."
  - Daha önce: "2 kişiyle ayrı ayrı oynanabilecek golf, jiroskop verileri çok iyi incelenmeli."
- **Yapılan:** 54 delik + Karışık saha, TUT (A tuşu) mantığı, deneme sallaması, kuaterniyonlu sallama analizi, top fiziği, CPU.
- **Geri bildirim 1:** "TUT'a bassak da bazen vurma aşamasına geçmiyor. Sallamadan %40–50 güç gösteriyor ve sıfırlanmıyor."
  - Kullanıcı önce basıp sonra kaldırıyor. iPhone ve Android var. Deneme sallamasında da yüzde görünmeli ("vurmadan test etmek için lazım").
  - Çözüm: TUT her basışta yeni adres alıyor, küçük kıpırdama çubuğu oynatmıyor, vazgeçmede çubuk sıfırlanıyor, iOS dokunma olayları düzeltildi.
- **Geri bildirim 2:** "İlk vuruştan sonra otomatik 3W'ye geçiyor."
  - Bu kasıtlıydı (yerden en uzun sopa). Telefona açıklama eklendi.
- **Adres değişikliği:** "Linkte benim adım yazıyor, İTÜ Wii gibi bir şey olsun."
  - Kullanıcı GitHub'da `ituwii` organizasyonunu ve `ituwii.github.io` deposunu açtı. Site taşındı, eski adres yönlendiriyor.
  - Kullanıcı için tek ölçüt: "ping değişmesin".
- **Soru:** "Yüzdeyi nasıl hesaplıyoruz, nasıl oynamalıyız?"
  - Algoritma anlatıldı: güç = temas anındaki hız, yüz açısı ve yol, hassasiyet tablosu.
  - Sonraki soru: "Hızlı sallamak mı önemli, yukarıdan indirmek mi?" Cevap: temas anındaki hız; yavaşlayarak vurmak gücü düşürür.
- **Geri bildirim 3:** "Putter'da çubuk sıfırlanmıyor, sabit beklesek de. Putter her vuruş %115 gidiyor. Hassasiyeti bozmadan daha doğru olsun, gerçek hayat ve Wii gibi."
  - Çözüm: Putter gücü geri çekme uzunluğuna dayandırıldı (30° = %100); titreme ve kayma vuruş sayılmıyor; deneme sonucu 3 sn sonra siliniyor.

## 2026-12-03 — Proje düzeni

- **İstek:** İşi daha planlı yürütmek. Her yeni sohbette yapay zekanın sıfırdan her şeyi anlayacağı detaylı bir hafıza dosyası olsun; sıkıştırmada unutma olmasın. İşi ikiye ayırmak: grafik / animasyon / tasarım ve algoritma / hassasiyet, ayrı sohbetlerde.
- **Yapılan:**
  - `CLAUDE.md` ve `docs/` hafıza sistemi
  - `.claude/skills/` komutları: `/algoritma`, `/grafik`, `/yeni-oyun`, `/oturum-sonu`
  - ana depo `ituwii/ituwii.github.io`

## 2026-12-04

- **Kullanıcı kalıcı izin verdi:** "Testleri geçince sormadan yayınlayabilirsin."
- **Sensör kaydı planı onaylandı** ("öyleyse ben okeyim"). Tasarım `docs/YOL_HARITASI.md` madde 1.

## 2026-12-04 — Boks

- **İstek:** "Boks yapmak istiyorum… hareket, geri alma, savunma verileri çok önemli. Kalibrasyon aşaması: elleri yere götürürüz, kafaya götürürüz vs."
- **Kararlar:** 1 ya da 2 telefon; 1v1 + CPU + pad antrenmanı; Wii gibi raunt + nakavt. Kalibrasyon: "Ne zaman gerekiyorsa söylesin, mümkünse tam raunt ortasında söylemesin."
- **İstek:** "Kalibrasyon talimatları iPad ekranında, nasıl duracağımızı gösteren resimlerle çıksın." Yapıldı: arkadan görünen figürlü panel.
- **Geri bildirim:** "Kalibrasyonu açınca talimatlar iPad'de hâlâ gözükmüyor." Kodda ve yayında panel vardı; büyük olasılıkla açık kalmış eski sayfa. Çözüm: sürüm kontrolü + "Yenile" şeridi + lobide eski sürüm uyarısı.
- **Grafik:** "Boks eldivenleri, ring, arkadaki kişiler daha net ve güzel olsun." Kararlar: gece maçı, basit insan şekilli seyirci, birinci şahıs. Yapılanlar: yeni eldiven modeli, ring, tribün, ışık iskelesi, huzmeler, dev ekran, flaşlar.
- **Kamera fikri:** iPad ön kamerasıyla duruş algılama. Kullanıcı: önce normal algoritma denensin, olmazsa kamera. Değerlendirme `docs/oyunlar/boks.md` → Yedek plan.
- **Grafik (2. oturum):** Kullanıcı üç öneriyi onayladı: yere düşme animasyonu, yüz ifadeleri, zil sesi. Yapıldı (`face.js`, diz eklemi, anahtar pozlar, sinematik kamera, `sfx.bell`). Gerçek iPad'de görülmedi.
- **Ders:** Birinci şahısta gövdeyi `mesh.visible` ile gizleyip açmak, ifade için gizli tutulan parçaları da yeniden açar. Ayrı kontrol edilen parçaları (yüz) tek grupta topla ve grubu gizle.

- **Geri bildirim (2026-12-04):** "Bir kişi kalibrasyon yapınca diğer telefon için de aynısı oluyor." İkinci telefon kalibrasyonsuz maça girmiş. Neden: 90 sn sonra kendiliğinden başlama. Çözüm: süresiz bekleme + "Beklemeden başla", kişiye özel kayıt, lobide kalibrasyon saati ve aynı-kayıt uyarısı.

## 2026-12-04 — Masa tenisi

- **Seçim:** Yol haritasından masa tenisi (önerilen).
- **Kararlar:** 1v1 + CPU + antrenman + **2v2 çiftler**; maç uzunluğu lobide (6 / 11 sayı / 3 oyundan 2); kontrol "zamanlama + falso + raket açısı"; iki tarafta insan varsa bölünmüş ekran.
- **Yapılan:** gerçek top fiziği (hava direnci, Magnus, masa / file / zemin), gerçek kurallar (servis önce kendi tarafa, let, 2 fark, servis dönüşü, çiftlerde sırayla vurma), raket yüzü açısı ölçümü ve etkisi, CPU, antrenman, bölünmüş ekran, yarı saydam kendi karakter.
- Gerçek telefonda denenmedi.

## 2026-12-04 — Masa tenisi 2. tur: "videodaki gibi"

- **İstek:** Kullanıcı bir Switch Sports masa tenisi videosu yükledi: "Bu videonun direkt aynısını istiyorum… animasyonlar, raket tutuşu… backhand vuracaksa raketi backhand tutalım… her topa sadece zamanında salladığı için kazanmış gibi olmasın… sağa sola uzağa atma olsun."
- **Videodan çıkanlar:** ekrandaki raket kumandayı birebir izliyor (forehand/backhand yüzü dönüyor), yüksek ve arkadan kamera, hayalet gibi saydam kendi karakter, falsoya göre renkli top izi, güneşli açık hava stadı (çim, tribün, deniz), geniş ve çömelik duruş, uzak topa uzanma.
- **Özgünlük:** Birebir kopya yapılmaz (karakter, stat, logo bizim). Mekanikler ve his hedeflenir. Kullanıcıya söylendi.
- **Kararlar:**
  - Karakter telefondaki tutuşa göre konumlanır. Forehand tutuyorsan topu forehand'e alacak şekilde yerleşir; yetişemeyeceği kadar ters tarafa gelirse ve tutuşu değiştirmezsen **ıska**.
  - Yön: oyuncunun nereye atmaya çalıştığı algılanacak (raket yüzünün yatay yönü + savurma yönü). "Joy-Con neyle yapıyorsa telefonla da yap." Joy-Con'da da sadece jiroskop + ivmeölçer var.
  - Kalibrasyon: evet, ilk maçta ~15 sn, iPad'de resimli talimat, kişiye özel.
  - Mekân: Boğaz kıyısında açık hava stadı (güneşli, çim, tribün, deniz, köprü silüeti).

## 2026-12-10 — Yarış (yeni oyun)

- **İstek:** "Asphalt 8 gibi, telefonu sağa sola yaparak direksiyonu çevirelim." Olabildiğince gerçekçi ama güzel, tatlı grafikli; boost, yerde alınabilen boostlar; güzel haritalar. "1–2–3 map istiyorum; istersen tek tek ekleriz": bir harita yap, sonra yenisini ekle.
- **Kararlar** (kullanıcı seçti):
  - 1–4 kişi, iPad ekranı bölünür, boş yerlere CPU (pistte 6 araba).
  - Gaz ve fren **düğmeyle** (otomatik gaz değil). Ortada nitro.
  - Boost: yerdeki nitro kutuları (çubuğu doldurur + düğmeyle yakılır) ve hız şeritleri. Kullanıcının ek isteği: **"Forza / F1 oyunlarındaki ideal rota çizgisi: yeşil, hızlıysan kırmızı."**
  - Fizik yarı-gerçekçi; tur lobide 1/3/5; sadece telefon (klavye yok).
  - İlk harita: **Gece Şehir**.
- **Yapılan:** `docs/oyunlar/yaris.md`. Gerçek telefonda denenmedi.

## 2026-12-10 — Yarış: direksiyon ve dik yön kilidi

- **Geri bildirim (iPhone):** "Direksiyonda bir problem var, sağa sola çevirirken." Belirti sorusuna cevap: **"Hiç dönmüyor."** Ayrıca: "iPhone'da ekranı yana yatırıp kilitleyemiyorsun, dik kilitliyor."
- **Karar:** Kumanda telefonun tutuluşuna göre **kendisi yana dönsün** (kullanıcı önerileni seçti), FREN solda GAZ sağda.
- **Neden:** 1. sürüm ekran düzlemindeki dönüşü ölçüyordu; telefon yatık tutulunca (Asphalt gibi) değeri donduruyordu.
- **Yapılan:** direksiyon = uzun kenarın eğimi (dik/yatık/düz tutuşta çalışır), dik kilitli ekranda kumanda CSS ile ±90° döner. Testlerde ve Playwright'ta (dikey sayfa + sentetik sensör) geçti; gerçek telefonda denenmedi.

## 2026-12-10 — Yarış: sert direksiyonda bozulma

- **Geri bildirim:** "Çok sola ve sağa aldığında ekrana bir şey gelip direksiyon bozuluyor."
- **Sebep:** ≈55°'den sert çevirmek telefonu dik tutmaya benziyordu: "Telefonu yan çevir" uyarısı çıkıyor, kumanda dönüyor, geri gelince merkez kayıyordu.
- **Yapılan:** yarış süresince tutuş kilitlenir, sert direksiyon tam kilit olarak kalır, uyarı ve otomatik ortalama yok. Testlerde ve Playwright'ta geçti; gerçek telefonda denenmedi.

## 2026-12-10 — Yarış: fren ve 3 kişilik yayın kamerası

- **Geri bildirim:** "Frene basıldığında hemen kayıyor gibi." Ölçüm: 150 km/s'te biraz direksiyonla tam frende 38–49° savrulma. Kullanıcı: **"Gerçek hayatta nasıl olursa öyle olsun."** → ABS + ESC'li modern araba: fren 0.15 sn'de dolar, EBD, frende güçlü denge yardımı. Artık en fazla ~5° kayma, fren mesafesi aynı.
- **Geri bildirim:** 3 kişide sağ alttaki kamera binaların içinden geçiyor. Kullanıcı: **"Kamera çok güzel, sadece binaların içinden geçerken arabaları göremiyoruz, onu düzeltsin."** → aynı açı; araya bina girince başka açıya / yükseğe kaçıyor.
- Testlerde ve Playwright'ta geçti, gerçek cihazda denenmedi.

## Dersler (tekrar etme)

- Telefon hareketini tek bir tutuş varsayımıyla ölçme: kullanıcı telefonu dik, yatık ya da düz tutabilir. Ölçüyü tutuştan bağımsız seç ve testte birkaç tutuşu dene. iPhone'da ekran yönü kilidi açık olabilir: yatay arayüzü kendin döndür.

- Kullanıcı ayrıntıyı fark eder: çubuğun sıfırlanmaması, yanlış sopa, ters falso. Arayüz durumu **her zaman** sıfırlanmalı; zaman aşımı yedeği koy.
- "Canlı gösterge X'i gösterip sonuç Y'den hesaplanıyorsa" kullanıcının kafası karışır. Gösterge ile sonuç aynı şeyi ölçmeli.
- Sentetik testler geçse de gerçek telefonda sorun çıkabilir: titreme, jiroskop kayması, iOS dokunma iptali, tarayıcı eksen farkları. Bunları özellikle test et.
- Kullanıcıya algoritmayı sayılarla ve "nasıl oynamalı" talimatıyla anlat.
- Bu ortamdan github.io, Netlify, PeerJS ve MQTT erişilemez. Depo ayarlarını kullanıcı yapar; adım adım link ver.
