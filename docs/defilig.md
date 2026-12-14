# Defilig

Her aktif Defilig erişimi olanların ana ekranında ayrı bir mavi düğmeyle görünür. Başlıktaki dişli simgesi yalnızca o Defilig’in yönetimini açar. **Admin Paneli → Defilig** alanında yönetim yetkisi olan kayıtlar arasında geçiş yapılabilir. Yönetim açıkken maç teklifi düğmesi gizlenir. Yetki modeli [yarışma yönetimi belgesinde](competition-admin-access.md) açıklanır.

## Başlangıç ve ayarlar

**Yeni Defilig** ile ad ve son katılım tarihi belirlenir. Boş listeyle başlanabilir veya başka bir Defilig’in kategori seçimi, aktif oyuncuları, çiftleri ve sıralaması kopyalanabilir. Hesap eşleştirmeleri, yönetici atamaları, başvurular, teklifler, mesajlar ve sonuçlar kopyalanmaz.

İlk Defilig’de Lig’in turnuvadan alınmış başlangıç listesi bağımsız bir Defilig kopyası olarak saklanır. Erkek 32, Kadın 22, Double Kadın 4, Double Erkek 12 ve Double Mix 10 olmak üzere toplam 80 katılımcı/çift vardır. Çiftlerin oyuncu referansları korunur. Sonraki Lig veya turnuva değişiklikleri Defilig’i değiştirmez.

Başlangıçta X = **3 sıra**, yanıt süresi **72 saat**, kabulden sonra maç süresi **14 gün**. Admin bunları ve başlığı değiştirebilir. X, aynı kategorideki sıra farkıdır; oyuncunun seviye etiketi değildir.

Rövanş bekleme süresi **7 gün**dür. Varsayılan format iki set kazanan, 6 oyunluk setler, 7 puanlık set tie-breaki ve 10 puanlık karar maç tie-breakidir. Tek set/kısa set/normal karar seti, çiftler teklifleri, katılım başvuruları ve kulüp kural metni ayrı ayrı ayarlanır. Maçın formatı teklif anında kopyalanır; sonraki ayar değişikliği açık maçı değiştirmez. Tek set seçildiğinde normal set kullanılır.

İlk Defilig yalnızca yöneticilere açık başlar. Erişimi olan hesaplar **Mesajlar** bölümündeki kısayolu da kullanabilir. **Oyuncular maç teklifi gönderebilir** ayarı yeni teklifleri kontrol eder. Katılım ve görünürlük ayrıca belirlenir. Pasife alındığında bekleyen hatırlatmalar iptal edilir. Yeniden açıldığında yalnızca erişimi süren oyuncuların geçerli hatırlatmaları yeniden planlanır.

**Ayarlar** ve **Oyuncular** kapalı açılır. **Oyuncular** altında hesap eşleştirmeleri, kategori katılımcıları ve çiftler ile katılım başvuruları bulunur. Bekleyen başvuru sayısı başlıkta görünür.

Yönetici **Ayarlar → Lig kategorileri** bölümünden en az bir kategori seçer. Başlangıçta beş kategori de seçilidir. Sıralamada seçili kategoriler yan yana sekmelerde görünür. Kapatılan kategorideki liste ve maçlar korunur. Yeni teklifler ve başvurular durur. Bekleyen başvuruları onaylamak için kategoriyi yeniden açmak gerekir.

**Son katılım tarihi** başlangıçta 31 Aralık 2026 gün sonudur. Başvurular açık olduğunda seçilen tarih Türkiye saatine göre tam gün dahildir. Ertesi gün 00.00 itibarıyla katılma seçeneği kaybolur ve sunucu yeni başvuruları reddeder. Önceden yapılmış başvurular incelenebilir, maçlar devam edebilir. Yönetici tarihi değiştirebilir.

Eşleştirilmemiş kullanıcı **Defilig’e katıl / hesabımı eşleştir** alanından mevcut listedeki kimliğini veya yeni katılımını yönetici onayına gönderir. Çiftler başvurusunda partner seçilir. Yönetici **Oyuncular → Oyuncular ve hesap eşleştirmeleri** alanından doğrudan da eşleştirebilir. Otomatik isim benzerliğiyle hesap bağlanmaz; aynı oyuncunun bütün kategorileri ve çiftleri aynı hesabı kullanır. Adminler hesabı eşleştirilmemiş oyuncular adına da maç yönetebilir.

Yönetici bağımsız Defilig oyuncuları ve çiftleri ekleyebilir/düzenleyebilir; kaynak turnuva kayıtları değiştirilmez. Katılımcılar silinmek yerine pasife alınır; geçmiş maçlar korunur ve geri dönen katılımcı en alttan başlar.

İzin tarihleri en fazla 90 gün olabilir. İzinli oyuncuya ve bu oyuncunun çiftlerine teklif verilemez; açık maç kapanmadan izin veya kimlik/partner değişikliği yapılmaz. Yeni teklifler kapatıldığında mevcut maçlar sonuçlandırılabilir.

## Teklif ve sonuç

Ana ekranda **Sıralama** ve **Maçlar** sekmeleri vardır; Sıralama doğrudan açılır. Açıklamalar başlık satırının sağındaki daire içindeki bilgi ikonundadır. Admin etiketi **Admin** olarak görünür. **Maç Teklifi** düğmesi teklif formunu ve aktif teklif/maç yönetimini ayrı bir panelde açar. Ek yenile düğmesi bulunmaz; üstteki sayfa yenileme düğmesi kullanılır.

**Maçlar** yalnızca kesinleşmiş, oynanmış maçları tarihe göre gösterir. Gün/hafta/ay/özel aralık, oyuncu, kategori ve tarih sırası filtreleri vardır. Sonuç bildirilirken gerçek oynanma tarihi/saatini girin. Eski bir kayıtta bu tarih yoksa sonuç tarihi olduğu açıkça belirtilir.

- Oyuncu kendi kategorisinde en fazla X sıra yukarıdaki rakibine teklif verir. Aynı çiftteki oyuncular birbirine teklif veremez. Bir oyuncunun, diğer kategorilerdeki çiftleri dahil, aynı anda yalnızca bir açık teklifi/maçı olabilir.
- İsteğe bağlı tarih/saat ve kort önerisi teklife eklenebilir. Kort ayrıca rezerve edilir.
- Rakip kabul veya ret verir; teklif sahibi bekleyen teklifini geri alabilir. Süre dolan teklifler ve süresinde oynanmayan kabul edilmiş maçlar kapanır. Onay ve itiraz bekleyen sonuçlar otomatik düşmez.
- İki taraftan biri kazanan ve skoru bildirir. Rakip taraf onaylar veya itiraz eder. Aynı tarafın çift partneri sonucu onaylayamaz. İtirazı admin sonuçlandırır; admin kabul edilmiş maçın sonucunu doğrudan kesinleştirebilir.
- Alt sıradaki kazanırsa üsttekinin güncel sırasına girer ve aradakiler birer sıra aşağı iner. Üstteki kazanırsa sıra değişmez. Kesinleşmiş sonuç ikinci kez uygulanamaz. İşlemler mevcut uygulama içi hedefli bildirim sistemini kullanır.
- Yönetici, açık maç veya teklif bulunmayan kategorilerde satırın sağındaki tutamacı sürükleyip bırakarak sıralamayı değiştirir. Oyuncu veya çift yeni yerine geçer, aradakiler bir sıra kayar. Kayıt bırakınca yapılır. Klavyede boşluk tuşuyla taşıma başlar ve biter, oklarla yer seçilir, Escape ile iptal edilir. Arama listeyi daralttığında taşıma için önce aramayı temizlemek gerekir. Açık maçtaki oyuncunun hesap eşleştirmesi maç kapatılana kadar değiştirilemez.

- Tarih/kort planı kabul edilmiş maçta önerilir ve karşı tarafça onaylanır. Teklif ve maç içi mesajlar yalnızca taraflar ile Defilig yöneticilerine görünür. Tamamlanmış sonuçlar Defilig’e erişebilen oyuncular tarafından görülebilir; yazışmalar genel geçmişe açılmaz.
- Normal skor, tie-break, karar maç tie-breaki ve terk skorları hem ortak istemci tenis doğrulayıcısından hem veritabanı doğrulamasından geçer. Normal maç kazananı skordan hesaplanır. Hükmen ve terkte gerekçe ve kazanan zorunludur; tek taraflı sonuç doğrudan sıralama değiştirmez.
- Süresi dolan maç otomatik hükmen mağlubiyet olmaz. Yönetici gerekçeyle süreyi uzatıp yeniden açabilir ve hükmen sonucu inceleyerek kaydedebilir. İtirazlar yöneticilere bildirilir.
- Yanıt/maç/sonuç onayı hatırlatmaları mevcut planlı bildirim sistemine kaydedilir. Durum değişince eski hatırlatmalar iptal edilir; iptal edilmiş veya bitmiş maç için hatırlatma gönderilmez.
- Son kesinleşmiş sonuç, kategoride açık/sonraki maç ve sonradan sıra değişikliği yoksa gerekçeyle geri alınabilir. Önceki sıralama atomik geri yüklenir; doğru sonuç yeniden girilir. Diğer durumlarda sistem eski sıralamayı tahmin ederek değiştirmez.
- Ayar, oyuncu, sıralama, teklif, mesaj, sonuç ve düzeltme işlemleri yönetici işlem geçmişinde gerçek oturum kimliği ve zamanıyla tutulur.

## Veri ve doğrulama

Defilig verileri API’ye açılmayan `private` şemasındadır. Tablolarda RLS ve doğrudan erişimi reddeden politikalar vardır. `read_defilig` ve `defilig_command` oturum/yetki denetimli işlemleri çağırır. Her komut `p_id` ile seçilen Defilig’in ayar satırını kilitler. Revizyon kontrolü eski ekranın güncel veriyi ezmesini engeller. Sıra kayması, maç kapanışı ve bildirimler tek transaction içindedir. Misafirlerin RPC erişimi yoktur. Üye erişimi kaydın durumuna ve görünürlüğüne bağlıdır. Hesap eşleştirmeleri yalnızca admin yanıtlarında bulunur.

Lig yönetimi ad ve başlangıç ayını revizyon kontrollü `save_league_settings` ile kaydeder. Fikstürün ay adları kayıtlı sezon başlangıcını izler; grup/sıralama editörü korunur.

## Modüller

`defilig-panel.tsx` yalnızca ana görünümü birleştirir. Veri yükleme, 30 saniyelik yenileme ve komutlar `lib/defilig/use-defilig.ts`; ayarlar, katılımcılar, üyelik/izin, teklifler, maç kartı ve tenis sonuç formu `components/defilig/` altındaki ayrı modüllerdir. Ortak tenis doğrulayıcısı `tournament-scoring.ts` kullanılır. Veritabanında yetki, okuma, oyuncu düzenleme, tenis skoru, bildirim/hatırlatma ve komut akışı ayrı özel fonksiyonlardır. Alt seviye komutlara doğrudan istemci izni verilmez.

Kulüp kuralları yapılandırılabilir tercihlerdir. Tasarımda [LTA kulüp ladder örneğindeki üst üç sıra kuralı](https://clubspark.lta.org.uk/LaceyGreenTennis/Play/Ladders), [rövanş aralığı örneği](https://clubspark.lta.org.uk/wheatleyhillstennisclub/Play/SinglesLadder) ve [USTA hükmen sonuç akışı](https://customercare.usta.com/hc/en-us/articles/39736600595860-How-to-Claim-a-Walkover) referans alınmıştır; uygulamanın geçerli değerleri kendi ayarlarından okunur.

`npm test`, `npm run lint` ve `npm run build` kullanılır. Defilig testleri teklif/yetki sınırlarını, çift partnerlerini, rakip onayını, itirazı, süre bitimini, atomik kaydı, sıralama kaymasını, hatırlatmaları ve eski revizyonları kapsar. Genişletilmiş testler gerçek migration fonksiyonlarını PGlite üzerinde çalıştırır. Tarayıcı denemeleri de ayrı yerel test veritabanına bağlıdır; Serkan kapsamındaki panel, ayar kaydı, oyuncudan teklif/kabul/sonuç onayı, üye görünürlüğü ve mobil genişlik kontrol edilir. Canlı veritabanında Serkan’ın gerçek kapsamı ve teklif/kabul/sonuç/sıra kayması rollback yapılan transaction ile doğrulanır; test maçı veya bildirim bırakılmaz.
