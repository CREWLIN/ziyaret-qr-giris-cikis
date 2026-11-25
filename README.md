# QR Kodlu Ziyaretçi Giriş-Çıkış ve Dijital İmza Sistemi

Google Sheets'i veri tabanı, Google Apps Script Web App'ini arayüz olarak kullanan, telefondan parmakla imza alabilen, kart bazlı giriş/çıkış takip sistemi. Harici API anahtarı, ücretli servis, framework veya derleme adımı yoktur.

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| `Code.gs` | `doGet`, `girisKaydet`, `cikisYap`, `iceridekileriGetir`, başlık oluşturma/doğrulama, sunucu tarafı doğrulamalar, saat damgası, imzayı hücreye yerleştirme |
| `Index.html` | Mobil öncelikli responsive form, canvas imza alanı (dokunma + fare), çıkış paneli, istemci doğrulamaları |
| `README.md` | Kurulum, dağıtım, QR üretimi ve test adımları |

`clasp` kullanmanız gerekmez: iki dosyanın içeriğini doğrudan Apps Script editörüne kopyalayabilirsiniz. Yerel dosyaları düzenleyip `clasp push` ile de senkronize edebilirsiniz (opsiyonel).

## 1. Google Sheets hazırlığı

1. Yeni bir Google Sheets dosyası açın.
2. **Uzantılar → Apps Script** menüsünden betik editörünü açın (betik dosyaya *bağlı* olmalı; aksi halde `SpreadsheetApp.getActiveSpreadsheet()` çalışmaz).
3. Proje adını örn. `ZiyaretciTakip` yapın.
4. `Code.gs` dosyasının varsayılan içeriğini silin ve bu depodaki `Code.gs` içeriğiyle değiştirin.
5. **Dosya → Yeni → HTML** → adı `Index` (uzantı otomatik eklenir) ve `Index.html` içeriğini yapıştırın.
6. (Opsiyonel) Editörde `sayfaHazirla` fonksiyonunu seçip **Çalıştır** ile bir kez çalıştırın; `Ziyaretçiler` sayfası ve başlıklar hemen oluşur. Çalıştırmasanız da ilk istekte otomatik oluşturulur.

Sayfa boşsa ilk satıra şu başlıklar yazılır:

`Giriş Tarih/Saat` · `Kart No` · `Adı Soyadı` · `Doğum Yılı` · `Görüşülecek Bölüm` · `Ziyaret Detayı` · `Açıklama` · `İmza` · `Ayrılış Saati` · `Durum`

Başlıklar mevcutsa birebir doğrulanır; beklenmeyen bir değişiklik veri kaybı olmaması için hata verir. Giriş satırında `Durum = İçeride`, çıkışta `Ayrılış Saati` doldurulur ve `Durum = Çıkış Yaptı` olur. İmza hücresi `SpreadsheetApp.newCellImage()` ile gerçek görsel olarak yerleştirilir.

Tüm tarih/saatler sunucuda `Europe/Istanbul` saat dilimiyle `dd.MM.yyyy HH:mm:ss` biçiminde üretilir; ziyaretçinin cihaz saati önemli değildir.

## 2. Web app dağıtımı

1. Editörde **Dağıt → Yeni dağıtım**.
2. Tür: **Web uygulaması**.
3. **Yürüt:** hesabınız (örn. `siz@gmail.com`).
4. **Erişenler: `Herkes`** seçin (QR'ı okutan ziyaretçi Google hesabına giriş yapmak zorunda kalmasın).
5. **Dağıt** → izinleri onaylayın → `.../exec` ile biten URL'yi kopyalayın.
6. URL'yi tarayıcıda açın; form görünmelidir. `?kart=KART-01` eklerseniz kart alanı salt okunur gelir.

Kodda değişiklik yaptıktan sonra **Dağıt → Dağıtımları yönet → seçili dağıtım → Yeni sürüm** yapmayı unutmayın; `exec` adresi değişmez.

> Kurumunuzda Apps Script erişimi yönetici tarafından kısıtlanmış olabilir; dağıtım "Herkes" görünmüyorsa yöneticinize danışın.

## 3. Toplu QR kod üretimi

Ayrı bir Sheets sayfasında `A1 = KART NO`, `A2:A` içine `KART-01`, `KART-02`, ... yazın. `B1 = QR`, `B2` hücresine (Deployment ID'sini kendi URL'nizden değiştirin):

```
=IMAGE("https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=12&data=" & ENCODEURL("https://script.google.com/macros/s/DEPLOYMENT_ID/exec?kart=" & A2))
```

`B2`yi aşağıya sürükleyin; her satırda o karta özel QR oluşur. Alternatif (aynı şekilde çalışır):

```
=IMAGE("https://quickchart.io/qr?size=220&margin=2&text=" & ENCODEURL("https://script.google.com/macros/s/DEPLOYMENT_ID/exec?kart=" & A2))
```

Bu adresler yalnızca QR görselini çizer; uygulama verisi yine sizin Sheets dosyanızda kalır. QR'ları yazdırıp kapıya/ziyaretçi kartına yapıştırın. İntranet/çevrimdışı ortamda yerel bir QR oluşturucu ile aynı `?kart=...` URL'lerini kodlayabilirsiniz.

## 4. Kullanım

- **Giriş:** QR okutulur → kart otomatik doldurulur → ad, doğum yılı, bölüm, neden, isteğe bağlı açıklama girilir → parmak/fare ile imza atılır → **Girişi Kaydet**.
- **Çıkış:** Aynı QR tekrar okutulur → aktif kaydın adı ve giriş saati gösterilir → **Ayrılış Saatini Kaydet (Çıkış Yap)** butonuna tek dokunuş.
- QR yoksa kart alanına manuel yazabilir veya "İçerideki kartlardan seç" listesinden seçebilirsiniz.
- Aynı kart için aktif kayıt varken yeni giriş engellenir; önce çıkış yapılması istenir.

## 5. Test senaryoları

| Senaryo | Beklenen sonuç |
| --- | --- |
| `?kart=KART-01` ile açılış | Kart alanı `KART-01` ve `readonly` |
| Parametresiz açılış | Kart manuel/seçilebilir, alan düzenlenebilir |
| Doğum yılı `2010` | "18 yaşından küçük..." uyarısı, kayıt yok (tarayıcı + sunucu) |
| İmzasız gönderim | "İmza alanına ... imza atmanız gerekir", kayıt yok |
| Geçerli giriş | Yeni satır, `Durum=İçeride`, İmza hücresinde görsel, ad büyük harf |
| Aynı QR ile tekrar açılış | Ad + giriş saati içeren çıkış paneli öne çıkar |
| Çıkış butonu | `Ayrılış Saati` ve `Durum=Çıkış Yaptı` güncellenir |
| Çıkış yapmış karta tekrar çıkış | "içeride olan bir kayıt bulunamadı" uyarısı |
| Aktif karta tekrar giriş denemesi | "Önce çıkış işlemini tamamlayın" uyarısı |
| "Diğer" seçimi + boş ek alan | İlgili alanı doldurma uyarısı |
| Hızlı çift tıklama | Butonlar "Kaydediliyor..." ile kilitlenir, tek satır oluşur |
| Boş sheet | Başlıklar otomatik oluşur |

## 6. Teknik notlar

- Frontend saf HTML/CSS/JS; `google.script.run` ile çağrılan sunucu fonksiyonları: `girisKaydet`, `cikisYap`, `iceridekileriGetir`.
- Eşzamanlı gönderimlerde `LockService.getScriptLock()` kullanılır; sheet başlıkları her işlemde doğrulanır.
- Canvas `touchstart/touchmove/touchend` ve fare olaylarını destekler; `touch-action: none` ile imza sırasında sayfa kayması engellenir.
- Metin alanları sheet formül enjeksiyonuna karşı (`=`, `+`, `-`, `@` ile başlayan girdiler) korunur.
- QR'dan gelen kart değeri sunucuda normalize edilir: boşluklar `-` olur, büyük harfe çevrilir, en fazla 64 karakterdir.
