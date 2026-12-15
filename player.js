// Gerçek ses burada çalar; popup kapansa da devam eder.
// Chrome: offscreen.html bu dosyayı yükler (service worker'da ses çalamaz).
// Firefox: arka plan sayfası (background.scripts) bu dosyayı yükler.
// Gerekli: stations.js (ext, API) önce yüklenmiş olmalı.
const audio = new Audio();
audio.preload = "none";
let current = null; // { id, title, stream }
let status = "idle"; // idle | loading | playing | error

// Rozet: arka plan sayfasında (Firefox) doğrudan yazılır; offscreen belgesinde (Chrome)
// action API'si yoktur, service worker'a mesaj gider.
function setBadge(playing) {
  if (ext.action?.setBadgeText) {
    ext.action.setBadgeBackgroundColor({ color: "#e11d48" });
    ext.action.setBadgeText({ text: playing ? "ON" : "" });
  } else {
    ext.runtime.sendMessage({ target: "background", type: "playback-state", playing }).catch(() => {});
  }
}

// Firefox'ta arka plan sayfası "olay sayfası"dır: boşta kalırsa (varsayılan ~30 sn) uyutulur ve ses kesilir.
// Çalarken her 10 sn'de bir ucuz bir API çağrısı yapmak sayfayı uyanık tutar (manifest'te "persistent"
// MV3'te Firefox'ta çalışmıyor). Chrome'da ses offscreen belgesindedir; orada gerekmez.
const IS_BACKGROUND_PAGE = typeof ext.action?.setBadgeText === "function";
if (IS_BACKGROUND_PAGE) {
  setBadge(false); // sayfa uyutulup yeniden başladıysa eski "ON" rozeti takılı kalmasın
  setInterval(() => { if (wantPlay) ext.runtime.getPlatformInfo().catch(() => {}); }, 10000);
}

function push() {
  setBadge(status === "playing" || status === "loading");
  ext.runtime.sendMessage({ target: "popup", type: "state", state: snapshot() }).catch(() => {});
}
const EMPTY_META = { track: "", artist: "", artwork: null };
let meta = EMPTY_META;
let metaTimer = null;
const snapshot = () => ({ station: current, status, volume: audio.volume, meta });

// Şarkı bilgisini popup açılmadan önce hazır tut; kapağı da önceden indir (önbelleğe girer).
async function fetchMeta(once = false) {
  clearTimeout(metaTimer);
  const id = current?.id;
  if (!id) return;
  try {
    // Site de ?player=1 ile çağırıyor; onsuz şarkı bilgisi boş geliyor.
    const d = await (await fetch(`${API}/stations/${id}/live?player=1`, { cache: "no-store" })).json();
    if (current?.id !== id) return; // bu arada kanal değişti
    meta = { track: d.track || "", artist: d.artist || "", artwork: d.track ? d.artwork_url || null : null };
    if (meta.artwork) new Image().src = meta.artwork;
    push();
  } catch { /* bir sonraki turda tekrar dene */ }
  // çalarken 10 sn'de bir yenile; durdurulmuşken yalnızca popup isteyince (refresh-meta)
  if (!once && status !== "idle") metaTimer = setTimeout(() => fetchMeta(), 10000);
}

let wantPlay = false; // kullanıcı çalmak istiyor mu (durdurana kadar true)
let retries = 0;
let retryTimer = null;

// Yayın koparsa (internet kesintisi, sunucu yeniden başlaması) birkaç kez yeniden bağlan.
function scheduleRetry() {
  if (!wantPlay || !current) return;
  if (retries >= 6) { status = "error"; push(); return; }
  status = "loading";
  push();
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    if (!wantPlay) return;
    retries++;
    audio.src = current.stream;
    audio.play().catch(() => scheduleRetry());
  }, Math.min(2000 * (retries + 1), 10000));
}

audio.addEventListener("playing", () => { status = "playing"; retries = 0; push(); });
audio.addEventListener("waiting", () => { status = "loading"; push(); });
audio.addEventListener("error", scheduleRetry);
audio.addEventListener("ended", scheduleRetry); // canlı yayın "bitmez"; bittiyse koptu demektir
globalThis.addEventListener("online", () => { if (wantPlay && status !== "playing") { retries = 0; scheduleRetry(); } });

ext.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (msg.target !== "offscreen") return;
  switch (msg.type) {
    case "play":
      if (current?.id !== msg.station.id) meta = EMPTY_META;
      current = msg.station;
      wantPlay = true;
      retries = 0;
      clearTimeout(retryTimer);
      status = "loading";
      fetchMeta();
      audio.src = current.stream; // not: ?t= gibi parametreler bazı kanallarda (jazz, rock) hata veriyor
      audio.play().catch(() => { status = "error"; push(); });
      push();
      break;
    case "stop":
      wantPlay = false;
      clearTimeout(retryTimer);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      status = "idle";
      clearTimeout(metaTimer);
      push();
      fetchMeta(true); // durdurulmuş kanalın o an çalan şarkısı güncel kalsın
      break;
    case "volume":
      audio.volume = msg.value;
      break;
    case "refresh-meta":
      // popup açıldığında: durdurulmuş / yeni açılmış olsa da seçili kanalın şarkısını getir
      if (!current && msg.station) current = msg.station;
      fetchMeta(true);
      break;
    case "get-state":
      sendResponse(snapshot());
      break;
  }
});
