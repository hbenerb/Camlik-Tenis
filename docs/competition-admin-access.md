# Yarışma bazında yönetim yetkileri

Genel admin rolü ve yarışma yöneticiliği ayrıdır. `private.competition_admin_grants` bir kullanıcıyı yalnızca belirli bir turnuva UUID’sine, Lig sezonuna veya Defilig’e bağlar. Genel adminler Admin → **Yetkiler** üzerinden atama ve kaldırma yapar. Yarışma yöneticileri başkasına yetki veremez; kulüp ayarları, üyeler, raporlar ve kort yönetimini göremez.

Mobilde **Admin Paneli** ayrı açılır. **Geri** ile önceki ekrana dönülür. Genel adminler ve turnuva veya Lig yöneticileri **Arşiv** sekmesinden yetkileri kapsamındaki kapalı turnuvaları ve kayıtlı lig sezonlarını salt okunur açabilir. 29 Ekim Etkinliği burada yer alır. Sadece Defilig yetkisi olan hesap doğrudan Defilig yönetimine girer.

Turnuva yöneticisi sadece atandığı turnuvanın ayarlarını, oyuncularını, gruplarını ve maçlarını düzenleyebilir; yeni turnuva oluşturamaz veya başka turnuvaya kayıt taşıyamaz. Lig yöneticisi yalnızca atandığı sezonu ve maç sonuçlarını yönetir. Defilig yöneticisi tüm Defilig kategorilerini, katılımcıları, hesap eşleştirmelerini, kuralları, başvuruları ve maçları yönetir.

Yetki kullanıcı tarafından değiştirilebilir profil/JWT bilgilerine dayanmaz. `can_manage_competition` gerçek oturum kimliğini ve özel yetki tablosunu kontrol eder. Turnuva alt tablolarındaki RLS hem `USING` hem `WITH CHECK` ile hedef yarışmayı sınırlar. Lig kaydı, sonuç RPC’leri ve Defilig komutları aynı kapsamı kullanır. Yetkinin kaldırılması sonraki veritabanı isteğinde geçerlidir; istemcinin paneli görmesi ek bir korumadır.

Serkan İrden için yalnızca `defilig / 1` kapsamı atanır; `profiles.app_role` normal kullanıcı olarak kalır. Yetki ataması işletim işlemi olarak yapılır, kaynak koda kullanıcı UUID’si gömülmez.

İstemci kuralları `src/lib/competition-access.ts`, atama ve kısıtlı panel `src/components/competition-admin-access.tsx` içindedir. Ortak Lig yönetimi `league-admin-panel.tsx` üzerinden kullanılır. `scoped-competition-management.test.mjs`, başka yarışmaya erişim, yeniden bağlama, genel ayarlar, yetki verme ve anında yetki kaldırma sınırlarını test eder.
