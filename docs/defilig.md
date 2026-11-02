# Defilig

Turuncu **Defilig** butonu yalnızca admin/süper admin hesaplarına görünür. Admin Panel → **Defilig** ayrı yönetim alanıdır; **Lig** de kendi yönetim alanına sahiptir.

## Başlangıç ve ayarlar

Lig’in turnuvadan alınmış başlangıç listesi bağımsız bir Defilig kopyası olarak saklanır. Erkek 32, Kadın 22, Double Kadın 4, Double Erkek 12 ve Double Mix 10 olmak üzere toplam 80 katılımcı/çift vardır. Çiftlerin oyuncu referansları korunur. Sonraki Lig veya turnuva değişiklikleri Defilig’i değiştirmez.

Başlangıçta X = **3 sıra**, yanıt süresi **72 saat**, kabulden sonra maç süresi **14 gün**. Admin bunları ve başlığı değiştirebilir. X, aynı kategorideki sıra farkıdır; oyuncunun seviye etiketi değildir.

Oyuncu teklifleri başlangıçta kapalıdır. Admin, **Oyuncu hesaplarını eşleştir** alanında turnuva oyuncularını uygulama hesaplarıyla bağlar; isim benzerliğinden otomatik yetki verilmez. Aynı oyuncunun bütün kategorileri ve çiftleri aynı hesabı kullanır. Ardından **Oyuncu tekliflerini Mesajlar alanında aç** seçeneği kaydedilir. Oyuncuların giriş noktası **Mesajlar → Defilig tekliflerim** olur; turuncu ana buton adminlere özel kalır. Adminler hesabı eşleştirilmemiş oyuncular adına da maç yönetebilir.

## Teklif ve sonuç

Ana ekranda **Sıralama** ve **Maçlar** sekmeleri vardır; Sıralama doğrudan açılır. Açıklamalar başlık satırının sağındaki daire içindeki bilgi ikonundadır. Admin etiketi **Admin** olarak görünür. **Maç Teklifi** düğmesi teklif formunu ve aktif teklif/maç yönetimini ayrı bir panelde açar. Ek yenile düğmesi bulunmaz; üstteki sayfa yenileme düğmesi kullanılır.

**Maçlar** yalnızca kesinleşmiş, oynanmış maçları tarihe göre gösterir. Gün/hafta/ay/özel aralık, oyuncu, kategori ve tarih sırası filtreleri vardır. Sonuç bildirilirken gerçek oynanma tarihi/saatini girin. Eski bir kayıtta bu tarih yoksa sonuç tarihi olduğu açıkça belirtilir.

- Oyuncu kendi kategorisinde en fazla X sıra yukarıdaki rakibine teklif verir. Aynı çiftteki oyuncular birbirine teklif veremez. Bir oyuncunun, diğer kategorilerdeki çiftleri dahil, aynı anda yalnızca bir açık teklifi/maçı olabilir.
- İsteğe bağlı tarih/saat ve kort önerisi teklife eklenebilir. Kort ayrıca rezerve edilir.
- Rakip kabul veya ret verir; teklif sahibi bekleyen teklifini geri alabilir. Süre dolan teklifler ve süresinde oynanmayan kabul edilmiş maçlar kapanır. Onay ve itiraz bekleyen sonuçlar otomatik düşmez.
- İki taraftan biri kazanan ve skoru bildirir. Rakip taraf onaylar veya itiraz eder. Aynı tarafın çift partneri sonucu onaylayamaz. İtirazı admin sonuçlandırır; admin kabul edilmiş maçın sonucunu doğrudan kesinleştirebilir.
- Alt sıradaki kazanırsa üsttekinin güncel sırasına girer ve aradakiler birer sıra aşağı iner. Üstteki kazanırsa sıra değişmez. Kesinleşmiş sonuç ikinci kez uygulanamaz. İşlemler mevcut uygulama içi hedefli bildirim sistemini kullanır.
- Admin, açık maçı olmayan kategoride sıralamayı yukarı/aşağı düğmeleriyle düzenleyebilir. Açık maçtaki oyuncunun hesap eşleştirmesi maç kapatılana kadar değiştirilemez.

## Veri ve doğrulama

Defilig verileri API’ye açılmayan `private` şemasındadır. Tablolarda RLS ve doğrudan erişimi reddeden politikalar vardır. `read_defilig` ve `defilig_command` oturum/yetki denetimli işlemleri çağırır. Bütün yazmalar ortak ayar satırını kilitler; revizyon kontrolü eski ekranın güncel veriyi ezmesini engeller. Sıra kayması, maç kapanışı ve bildirimler tek transaction içindedir. Misafirlerin RPC erişimi yoktur; üye erişimi oyuncu teklifleri ayarına bağlıdır. Hesap eşleştirmeleri yalnızca admin yanıtlarında bulunur.

Lig yönetimi ad ve başlangıç ayını revizyon kontrollü `save_league_settings` ile kaydeder. Fikstürün ay adları kayıtlı sezon başlangıcını izler; grup/sıralama editörü korunur.

`npm test`, `npm run lint` ve `npm run build` kullanılır. Defilig testleri teklif/yetki sınırlarını, çift partnerlerini, rakip onayını, itirazı, süre bitimini, atomik kaydı, sıralama kaymasını ve eski revizyonları kapsar. Tarayıcıda taklit Supabase yanıtlarıyla admin teklif/kabul/sonuç akışı, ayar kaydı, üye görünürlüğü ve mobil genişlik kontrol edildi. Canlı veritabanında teklif/kabul/sonuç ve sıra kayması rollback yapılan transaction ile doğrulandı; test maçı veya bildirim bırakılmadı.
