const TZ = 'Europe/Istanbul';
const SAYFA_ADI = 'Ziyaretçiler';
const BASLIKLAR = [
  'Giriş Tarih/Saat',
  'Kart No',
  'Adı Soyadı',
  'Doğum Yılı',
  'Görüşülecek Bölüm',
  'Ziyaret Detayı',
  'Açıklama',
  'İmza',
  'Ayrılış Saati',
  'Durum'
];
const BOLUMLER = [
  'İnsan Kaynakları',
  'Müdür / Yönetim',
  'Satınalma',
  'Depo Sorumlusu',
  'İSG Uzmanı',
  'İş Yeri Hekimi',
  'Muhasebe / Finans',
  'Üretim / Sevkiyat',
  'Diğer'
];
const DETAYLAR = [
  'İş Başvurusu',
  'Ziyaret',
  'Denetim',
  'Aylık Bakım',
  'Servis Hizmeti',
  'Nakliyeci',
  'Toplantı',
  'Diğer'
];
const DURUM_ICERIDE = 'İçeride';
const DURUM_CIKIS = 'Çıkış Yaptı';
const KART_MAX = 64;

function doGet(e) {
  const parametreler = (e && e.parameter) ? e.parameter : {};
  const kartNo = temizKartDegeri(parametreler.kart);

  const sablon = HtmlService.createTemplateFromFile('Index');
  sablon.kartNo = kartNo;
  sablon.yil = Number(Utilities.formatDate(new Date(), TZ, 'yyyy'));

  return sablon.evaluate()
    .setTitle('QR Kodlu Ziyaretçi Giriş - Çıkış')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function girisKaydet(data) {
  try {
    const d = data || {};
    const kartNo = temizKartDegeri(d.kartNo);
    if (!kartNo) {
      throw kullaniciHatasi('Kart numarası zorunludur. QR kodu okutun veya kartı seçin.');
    }

    const adSoyad = guvenliMetin(d.adSoyad, 120).toLocaleUpperCase('tr-TR');
    if (!adSoyad) {
      throw kullaniciHatasi('Adı Soyadı alanı zorunludur.');
    }

    const yilMetin = String(d.dogumYili === null || d.dogumYili === undefined ? '' : d.dogumYili).trim();
    if (!/^\d{4}$/.test(yilMetin)) {
      throw kullaniciHatasi('Doğum yılı 4 haneli sayı olmalıdır (örn. 1990).');
    }
    const dogumYili = Number(yilMetin);
    const buYil = Number(Utilities.formatDate(new Date(), TZ, 'yyyy'));
    if (dogumYili < 1900 || dogumYili > buYil) {
      throw kullaniciHatasi('Doğum yılı 1900 ile ' + buYil + ' arasında olmalıdır.');
    }
    if (buYil - dogumYili < 18) {
      throw kullaniciHatasi('18 yaşından küçük ziyaretçiler kaydedilemez. Doğum yılınızı kontrol edin.');
    }

    const bolum = secimDogrula(d.bolum, d.bolumDiger, BOLUMLER, 'Görüşülecek bölüm');
    const detay = secimDogrula(d.detay, d.detayDiger, DETAYLAR, 'Ziyaret detayı');
    const aciklama = guvenliMetin(d.aciklama, 300);

    const imza = String(d.imza === null || d.imza === undefined ? '' : d.imza);
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/.test(imza)) {
      throw kullaniciHatasi('İmza verisi okunamadı. Lütfen kutunun içine tekrar imza atın.');
    }
    if (imza.length > 1000000) {
      throw kullaniciHatasi('İmza görseli çok büyük. Daha kısa bir imza deneyin.');
    }

    const kilit = LockService.getScriptLock();
    kilit.waitLock(10000);
    try {
      const sheet = sayfaHazirla();
      if (aktifKayitBul(sheet, kartNo)) {
        throw kullaniciHatasi('Bu kart için henüz çıkış yapılmamış bir giriş var. Önce çıkış işlemini tamamlayın.');
      }

      const satir = sheet.getLastRow() + 1;
      const girisSaati = tarihSaati();

      sheet.getRange(satir, 1, 1, 7).setValues([[
        girisSaati,
        kartNo,
        adSoyad,
        dogumYili,
        bolum,
        detay,
        aciklama
      ]]);

      try {
        const cellImage = SpreadsheetApp.newCellImage()
          .setSourceUrl(imza)
          .setAltText('Ziyaretçi imzası')
          .build();
        sheet.getRange(satir, 8).setValue(cellImage);
      } catch (imgErr) {
        console.error('İmza hücreye yerleştirilemedi: ' + imgErr.message);
        sheet.getRange(satir, 8).setValue('İmza alındı; görsel yüklenemedi.');
      }

      sheet.getRange(satir, 9, 1, 2).setValues([['', DURUM_ICERIDE]]);
      SpreadsheetApp.flush();

      return {
        ok: true,
        message: 'Giriş kaydedildi: ' + adSoyad,
        kartNo: kartNo,
        adSoyad: adSoyad,
        girisSaati: girisSaati
      };
    } finally {
      kilit.releaseLock();
    }
  } catch (err) {
    return hataSonucu(err, 'Giriş kaydedilemedi.');
  }
}

function cikisYap(data) {
  try {
    const kartNo = temizKartDegeri(
      (data && typeof data === 'object') ? data.kartNo : data
    );
    if (!kartNo) {
      throw kullaniciHatasi('Çıkış için kart numarası gereklidir.');
    }

    const kilit = LockService.getScriptLock();
    kilit.waitLock(10000);
    try {
      const sheet = sayfaHazirla();
      const kayit = aktifKayitBul(sheet, kartNo);
      if (!kayit) {
        throw kullaniciHatasi('Bu karta ait içeride olan bir kayıt bulunamadı. Çıkış zaten kaydedilmiş olabilir.');
      }

      const cikisSaati = tarihSaati();
      sheet.getRange(kayit.satir, 9, 1, 2).setValues([[cikisSaati, DURUM_CIKIS]]);
      SpreadsheetApp.flush();

      return {
        ok: true,
        message: 'Çıkış kaydedildi: ' + kayit.adSoyad,
        kartNo: kartNo,
        adSoyad: kayit.adSoyad,
        girisSaati: kayit.girisTarihi,
        cikisSaati: cikisSaati
      };
    } finally {
      kilit.releaseLock();
    }
  } catch (err) {
    return hataSonucu(err, 'Çıkış işlemi tamamlanamadı.');
  }
}

function iceridekileriGetir(kartNo) {
  try {
    const kart = temizKartDegeri(kartNo);
    const sheet = sayfaHazirla();
    return aktifKayitlariGetir(sheet, kart);
  } catch (err) {
    console.error(err);
    throw new Error('İçerideki kayıtlar okunamadı: ' + (err.message || 'bilinmeyen hata'));
  }
}

function sayfaHazirla() {
  const dosya = SpreadsheetApp.getActiveSpreadsheet();
  if (!dosya) {
    throw new Error('Aktif bir Google Sheets dosyası bulunamadı. Betiği bir Sheets dosyasına bağlayın.');
  }

  let sheet = dosya.getSheetByName(SAYFA_ADI);
  if (!sheet) {
    sheet = dosya.insertSheet(SAYFA_ADI);
  }

  const mevcut = sheet.getRange(1, 1, 1, BASLIKLAR.length).getDisplayValues()[0];
  const bosMu = mevcut.every(function (deger) {
    return String(deger).trim() === '';
  });

  if (bosMu) {
    sheet.getRange(1, 1, 1, BASLIKLAR.length).setValues([BASLIKLAR]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, BASLIKLAR.length).setFontWeight('bold');
    sheet.setColumnWidth(1, 170);
    sheet.setColumnWidth(2, 110);
    sheet.setColumnWidth(3, 190);
    sheet.setColumnWidth(4, 110);
    sheet.setColumnWidth(5, 180);
    sheet.setColumnWidth(6, 170);
    sheet.setColumnWidth(7, 240);
    sheet.setColumnWidth(8, 260);
    sheet.setColumnWidth(9, 170);
    sheet.setColumnWidth(10, 120);
  } else {
    for (let i = 0; i < BASLIKLAR.length; i++) {
      const beklenen = BASLIKLAR[i].trim().toLocaleLowerCase('tr-TR');
      const gelen = String(mevcut[i]).trim().toLocaleLowerCase('tr-TR');
      if (gelen !== beklenen) {
        throw new Error('Tablo başlıkları beklenen düzenle eşleşmiyor. ' +
          (i + 1) + '. sütun "' + BASLIKLAR[i] + '" olmalı, "' + mevcut[i] + '" bulundu.');
      }
    }
  }

  return sheet;
}

function aktifKayitlariGetir(sheet, kart) {
  const sonSatir = sheet.getLastRow();
  if (sonSatir < 2) {
    return [];
  }

  const sol = sheet.getRange(2, 1, sonSatir - 1, 3).getValues();
  const sag = sheet.getRange(2, 9, sonSatir - 1, 2).getValues();
  const kayitlar = [];

  for (let i = sol.length - 1; i >= 0; i--) {
    if (!durumIcerideMi(sag[i][1])) {
      continue;
    }
    const kartNo = temizKartDegeri(sol[i][1]);
    if (kart && kartNo !== kart) {
      continue;
    }
    kayitlar.push({
      kartNo: kartNo,
      adSoyad: String(sol[i][2] || ''),
      girisTarihi: String(sol[i][0] || ''),
      satir: i + 2
    });
    if (kart) {
      break;
    }
  }

  return kayitlar;
}

function aktifKayitBul(sheet, kart) {
  const kayitlar = aktifKayitlariGetir(sheet, kart);
  return kayitlar.length ? kayitlar[0] : null;
}

function durumIcerideMi(deger) {
  const durum = String(deger || '').trim().toLocaleLowerCase('tr-TR');
  const beklenen = DURUM_ICERIDE.toLocaleLowerCase('tr-TR');
  return durum === beklenen || durum === 'iceride';
}

function tarihSaati() {
  return Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy HH:mm:ss');
}

function temizKartDegeri(deger) {
  return String(deger === null || deger === undefined ? '' : deger)
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, KART_MAX)
    .toLocaleUpperCase('tr-TR');
}

function guvenliMetin(deger, maxUzunluk) {
  let metin = String(deger === null || deger === undefined ? '' : deger)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxUzunluk);
  if (/^[=+\-@]/.test(metin)) {
    metin = "'" + metin;
  }
  return metin;
}

function secimDogrula(deger, ekDeger, liste, etiket) {
  const secim = String(deger === null || deger === undefined ? '' : deger).trim();
  if (liste.indexOf(secim) === -1) {
    throw kullaniciHatasi(etiket + ' için geçerli bir seçenek seçin.');
  }
  if (secim !== 'Diğer') {
    return secim;
  }
  const ek = guvenliMetin(ekDeger, 120);
  if (!ek) {
    throw kullaniciHatasi('"Diğer" seçildiği için ilgili açıklama alanını doldurun.');
  }
  return 'Diğer: ' + ek;
}

function kullaniciHatasi(mesaj) {
  const err = new Error(mesaj);
  err.kullaniciHatasi = true;
  return err;
}

function hataSonucu(err, genelMesaj) {
  const mesaj = (err && err.kullaniciHatasi && err.message)
    ? err.message
    : genelMesaj + ' Ayrıntı: ' + ((err && err.message) || 'bilinmeyen hata');
  if (!err || !err.kullaniciHatasi) {
    console.error(err);
  }
  return { ok: false, message: mesaj };
}
