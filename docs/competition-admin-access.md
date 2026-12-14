# Yarışma bazında yönetim yetkileri

Genel admin rolü ve yarışma yöneticiliği ayrıdır. `private.competition_admin_grants` bir kullanıcıyı yalnızca belirli bir turnuva UUID’sine, Lig sezonuna veya Defilig’e bağlar. Genel adminler Admin → **Yetkiler** üzerinden atama ve kaldırma yapar. Yarışma yöneticileri başkasına yetki veremez; kulüp ayarları, üyeler, raporlar ve kort yönetimini göremez.

## Birden çok Lig ve Defilig

Genel adminler **Admin Paneli → Lig** veya **Defilig** alanından kayıt seçer ve yeni kayıt oluşturur. Yeni kayıt pasiftir ve görünürlüğü **Yalnızca adminler** olarak başlar. **Aktif** veya **Pasif** durumunu ve görünürlüğü seçip **Görünürlüğü kaydet** ile yalnızca seçili kaydı güncelleyin.

- **Yalnızca adminler** genel adminleri ve o kayda atanmış yöneticileri kapsar.
- **Adminler ve hocalar** ayrıca hoca olarak işaretli hesaplara erişim verir.
- **Tüm kullanıcılar** profiliyle oturum açmış herkesi kapsar. Misafirler bu kayıtları göremez.

Görünürlük yönetim yetkisi vermez. Aktif kayıtların her biri erişimi olan kişinin ana ekranında kendi adıyla görünür. Pasif kayıtlar ana ekrandan kalkar. Yöneticiler bunları ilgili yönetim alanında düzenleyebilir ve **Arşiv** sekmesinde salt okunur açabilir. Yetkili oldukları kapalı turnuvalar da burada listelenir. Mobilde **Admin Paneli** ayrı açılır. **Geri** ile önceki ekrana dönülür.

Turnuva yöneticisi sadece atandığı turnuvanın ayarlarını, oyuncularını, gruplarını ve maçlarını düzenleyebilir. Lig yöneticisi atandığı sezonu ve maç sonuçlarını yönetir. Defilig yöneticisi atandığı Defilig’in kategorilerini, katılımcılarını, hesap eşleştirmelerini, kurallarını, başvurularını ve maçlarını yönetir. Bu yetkilerle yeni kayıt oluşturulamaz veya yayın ayarları değiştirilemez.

Yetki kullanıcı tarafından değiştirilebilir profil/JWT bilgilerine dayanmaz. `can_manage_competition` gerçek oturum kimliğini ve özel yetki tablosunu kontrol eder. Turnuva alt tablolarındaki RLS hem `USING` hem `WITH CHECK` ile hedef yarışmayı sınırlar. Lig kaydı, sonuç RPC’leri ve Defilig komutları aynı kapsamı kullanır. Yetkinin kaldırılması sonraki veritabanı isteğinde geçerlidir; istemcinin paneli görmesi ek bir korumadır.

Serkan İrden için yalnızca `defilig / 1` kapsamı atanır; `profiles.app_role` normal kullanıcı olarak kalır. Yetki ataması işletim işlemi olarak yapılır, kaynak koda kullanıcı UUID’si gömülmez.

Liste ve yayın işlemleri `list_competitions`, `create_competition` ve `set_competition_visibility` üzerinden yürür. `multi-competition.test.mjs` kopyalama, erişim, sonuçlar, teklifler ve bildirimlerin ilgili kayıtla sınırlı kaldığını sınar.

İstemci kuralları `src/lib/competition-access.ts`, atama ve kısıtlı panel `src/components/competition-admin-access.tsx` içindedir. Ortak Lig yönetimi `league-admin-panel.tsx` üzerinden kullanılır. `scoped-competition-management.test.mjs`, başka yarışmaya erişim, yeniden bağlama, genel ayarlar, yetki verme ve anında yetki kaldırma sınırlarını test eder.
