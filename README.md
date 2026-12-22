# RadioTEDU — Firefox uzantısı

RadioTEDU canlı yayınlarını Firefox araç çubuğundan dinlemek için küçük bir uzantı.
Siteyi açık tutmaya gerek yok; popup kapansa ve sekme değişse de yayın çalmaya devam eder.

> Chrome / Edge sürümü ayrı projedir: `radiotedu_chrome_extension`. İki proje birbirinden bağımsızdır.

## Özellikler
- 9 canlı kanal: RadioTEDU, Classic, Jazz, Lo-Fi, Rock, Energize, AI English, AI Français, Main Character
- Çalan şarkı, sanatçı ve albüm kapağı (site API'sinden, ~10 sn'de bir yenilenir); durdurulmuşken de seçili kanalın şarkısı görünür
- Oynat/durdur ve ses ayarı. Kanal seçmeden Oynat'a basılırsa ana kanal çalar
- Şu an yayındaki program, saati ve ilerleme çizgisi
- Çalan şarkıyı Spotify / Apple Music / Amazon'da açma, favori kanallar, uyku zamanlayıcı (15 / 30 / 60 dk)
- En son Weekly TEDU gazetesine giden kayan haber şeridi
- Arayüz dili: Türkçe / İngilizce (`i18n.js`)
- Çalarken uzantı ikonunda kırmızı "ON" rozeti
- Yayın koparsa (internet kesintisi vb.) otomatik yeniden bağlanma
- radiotedu.com'un tasarımı (logo, Albert Sans fontu, renkler) ve açık / koyu tema düğmesi

## Kurulum
Gereksinim: Firefox 140+ (Android'de 142+).

**Denemek için (geçici, Firefox kapanınca silinir):**
1. Firefox'ta `about:debugging#/runtime/this-firefox` adresini aç. (Edge/Chrome'da değil, Firefox'ta.)
2. **Geçici eklenti yükle...** düğmesine tıkla.
3. Bu klasördeki `manifest.json` dosyasını seç.
4. Yapboz simgesinden RadioTEDU'yu araç çubuğuna sabitle.

Kodu değiştirince aynı sayfada eklentinin yanındaki **Yeniden yükle**'ye bas.

**Kalıcı:** Mozilla'nın imzalaması gerekir (aşağıya bak).

## Dosyalar
| Dosya | Görevi |
|---|---|
| `manifest.json` | Uzantının kimliği ve izinleri (Manifest V3, Firefox) |
| `popup.html/.css/.js` | Araç çubuğuna tıklayınca açılan arayüz (tema renkleri `popup.css` başındaki değişkenlerde) |
| `theme-init.js` | Kayıtlı koyu temayı ilk karede uygular (beyaz parlama olmasın diye `<head>`'de çalışır) |
| `player.js` | Sesi çalar: yayın, şarkı bilgisi, yeniden bağlanma, rozet. Arka plan sayfasında çalışır |
| `stations.js` | Site API adresi + kanallar için yedek liste |
| `assets/`, `icons/` | Logo, Albert Sans fontu, kanal görselleri, ikonlar |
| `pack.mjs` | Mağaza için zip üretir: `node pack.mjs` → `dist/radiotedu-firefox-v<sürüm>.zip` |

## Önemli: arka plan sayfasını uyanık tutan kod
Firefox, MV3'te arka plan sayfasını boşta ~30 sn sonra uyutur ve ses kesilir; `persistent: true`
MV3'te çalışmaz. Bu yüzden `player.js` çalarken 10 sn'de bir `runtime.getPlatformInfo()` çağırır.
**Bu kodu kaldırmayın.**

## İzinler ve gizlilik
- Yalnızca `radiotedu.com` ve `stream.radiotedu.com` adreslerine erişir (kanal listesi, şarkı bilgisi, yayın).
- Sayfalara kod eklemez, kullanıcıdan veri toplamaz, analitik yoktur (`data_collection_permissions: none`).

## Bağımlılıklar (site değişirse)
- `https://radiotedu.com/wp-json/radiotedu/v1/stations` (kanal listesi)
- `https://radiotedu.com/wp-json/radiotedu/v1/stations/{id}/live?player=1` (çalan şarkı; `?player=1` olmadan boş döner)
- `https://stream.radiotedu.com/{radio|classic|cazz|lofi|rock|energize|en|fr|maincharacter}` (yayınlar)

Yeni kanal eklenirse görseli `assets/img/` içine koyup `popup.js` başındaki `ART` tablosuna ekleyin.

## Firefox Eklentileri'ne (AMO) yayınlamak için
1. https://addons.mozilla.org adresinde ücretsiz geliştirici hesabı aç.
2. `node pack.mjs` ile zip üret, **Yeni eklenti gönder** ile yükle. Dağıtım: *listed* (herkese açık) ya da *unlisted* (yalnızca imzalat, kendin dağıt).
3. Kaynak kodu isteği gelirse: paket zaten okunabilir kaynak koddur (derleme/küçültme yok).
4. Eklenti kimliği `radiotedu@radiotedu.com`: yayınlandıktan sonra **değiştirmeyin**, değişirse mevcut kurulumlar güncellenmez.
5. Logo ve görseller RadioTEDU'ya aittir; yayınlamadan önce onay alın.

## Chrome projesiyle ilişki
Bu proje bağımsızdır; Chrome projesinden otomatik güncelleme almaz. İki projede ortak olan kod
(`popup.*`, `stations.js`, `theme-init.js`, `assets/`) bir yerde düzeltilince diğerinde de elle
düzeltilmelidir. `player.js` ayrışmıştır: burada sesi arka plan sayfası çalar, Chrome'da offscreen belgesi.
