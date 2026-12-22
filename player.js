// Gerçek ses burada çalar; popup kapansa da devam eder.
// Arka plan sayfası (manifest: background.scripts) bu dosyayı yükler.
// Gerekli: stations.js (ext, API) önce yüklenmiş olmalı.
const audio = new Audio();
audio.preload = "none";
let current = null; // { id, title, stream }
let status = "idle"; // idle | loading | playing | error

function setBadge(playing) {
  ext.action.setBadgeBackgroundColor({ color: "#e11d48" });
  ext.action.setBadgeText({ text: playing ? "ON" : "" });
}

// Firefox'ta arka plan sayfası "olay sayfası"dır: boşta kalırsa (varsayılan ~30 sn) uyutulur ve ses kesilir.
// Çalarken her 10 sn'de bir ucuz bir API çağrısı yapmak sayfayı uyanık tutar (manifest'te "persistent"
// MV3'te Firefox'ta çalışmıyor). Bu kodu kaldırmayın.
setBadge(false); // sayfa uyutulup yeniden başladıysa eski "ON" rozeti takılı kalmasın
setInterval(() => { if (wantPlay || pausedAt) ext.runtime.getPlatformInfo().catch(() => {}); }, 10000);

function push() {
  setBadge(status === "playing" || status === "loading");
  ext.runtime.sendMessage({ target: "popup", type: "state", state: snapshot() }).catch(() => {});
}
const EMPTY_META = { track: "", artist: "", artwork: null };
let meta = EMPTY_META;
let metaTimer = null;
let sleepUntil = null; // uyku zamanlayıcısının bitiş zamanı (ms)
let sleepTimer = null;
// Durdurunca bağlantı hemen bırakılmaz: bu süre içinde aynı kanal "kaldığı yerden" anında devam eder.
// (bu süre boyunca arka plan sayfası uyanık tutulur.)
const KEEP_MS = 300000;
let pausedAt = 0;
let releaseTimer = null;
const snapshot = () => ({ station: current, status, volume: audio.volume, meta, sleepUntil, resumable: pausedAt > 0 });
function release() {
  clearTimeout(releaseTimer);
  pausedAt = 0;
  audio.removeAttribute("src");
  audio.load();
}

// Uyku zamanlayıcı burada durur: popup kapalıyken de çalışmalı.
function setSleep(minutes) {
  clearTimeout(sleepTimer);
  sleepUntil = minutes > 0 ? Date.now() + minutes * 60000 : null;
  if (sleepUntil) sleepTimer = setTimeout(stop, minutes * 60000);
}

// Yayın akışı "Sanatçı - Şarkı" başlığını ICY meta verisiyle taşır. İlk meta bloğu okunup bağlantı kapatılır
// (birkaç KB). Site API'si bazı kanallarda (Classic, Lo-Fi...) şarkı vermediği için yedek olarak kullanılır.
async function icyTitle(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, { headers: { "Icy-MetaData": "1" }, signal: ctl.signal, cache: "no-store" });
    const n = Number(r.headers.get("icy-metaint"));
    if (!n || !r.body) return null;
    const rd = r.body.getReader();
    let buf = new Uint8Array(0);
    while (!(buf.length > n && buf.length >= n + 1 + buf[n] * 16)) {
      const { value, done } = await rd.read();
      if (done) break;
      const b = new Uint8Array(buf.length + value.length); b.set(buf); b.set(value, buf.length); buf = b;
      if (buf.length > n + 1 + 4081) break;
    }
    rd.cancel().catch(() => {});
    if (buf.length <= n) return null;
    const text = new TextDecoder().decode(buf.slice(n + 1, n + 1 + buf[n] * 16));
    const t = /StreamTitle='(.*?)';/s.exec(text)?.[1]?.trim();
    if (!t || /^radiotedu\b/i.test(t)) return null; // "RadioTEDU Live Broadcast" gibi genel başlıklar şarkı değildir
    const i = t.indexOf(" - ");
    return i > 0 ? { artist: t.slice(0, i).trim(), track: t.slice(i + 3).trim() } : { artist: "", track: t };
  } catch { return null; } finally { clearTimeout(timer); ctl.abort(); }
}

// Şarkı bilgisini popup açılmadan önce hazır tut; kapağı da önceden indir (önbelleğe girer).
async function fetchMeta(once = false) {
  clearTimeout(metaTimer);
  const id = current?.id;
  if (!id) return;
  try {
    // Site de ?player=1 ile çağırıyor; onsuz şarkı bilgisi boş geliyor.
    const d = await (await fetch(`${API}/stations/${id}/live?player=1`, { cache: "no-store" })).json();
    if (current?.id !== id) return; // bu arada kanal değişti
    meta = { track: d.track || "", artist: d.artist || "", artwork: d.track ? d.artwork_url || null : null,
      apple: d.track ? d.purchase?.apple || null : null, amazon: d.track ? d.purchase?.amazon || null : null };
    if (!meta.track && status !== "loading") { // bağlanırken ikinci bağlantı açma; site API şarkı vermiyorsa yayının kendi başlığını (ICY) oku
      const icy = await icyTitle(current.stream);
      if (current?.id !== id) return;
      if (icy) meta = { ...icy, artwork: null };
    }
    if (meta.artwork) new Image().src = meta.artwork;
    push();
  } catch { /* bir sonraki turda tekrar dene */ }
  // çalarken 10 sn'de bir yenile; durdurulmuşken yalnızca popup isteyince (refresh-meta)
  if (!once && status !== "idle") metaTimer = setTimeout(() => fetchMeta(), 10000);
}

let wantPlay = false; // kullanıcı çalmak istiyor mu (durdurana kadar true)
let retries = 0;
let retryTimer = null;
let watchdog = null;

// Bağlantı bazen ne hata verir ne de başlar; beklemek yerine yeniden bağlan (her denemede biraz daha sabırlı).
function armWatchdog() {
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    if (!wantPlay || status === "playing") return;
    if (retries >= 6) { status = "error"; push(); return; }
    retries++;
    connect();
  }, 6000 + retries * 4000);
}
function connect() {
  audio.src = current.stream; // not: ?t= gibi parametreler bazı kanallarda (jazz, rock) hata veriyor
  // AbortError: bağlanırken durduruldu ya da kanal değişti; hata değildir
  audio.play().catch((e) => { if (e.name !== "AbortError") scheduleRetry(); });
  armWatchdog();
}

// Yayın koparsa (internet kesintisi, sunucu yeniden başlaması) birkaç kez yeniden bağlan.
function scheduleRetry() {
  if (!wantPlay || !current) return;
  if (retries >= 6) { status = "error"; push(); return; }
  status = "loading";
  push();
  clearTimeout(watchdog);
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    if (!wantPlay) return;
    retries++;
    connect();
  }, Math.min(2000 * (retries + 1), 10000));
}

audio.addEventListener("playing", () => {
  status = "playing";
  retries = 0;
  clearTimeout(watchdog);
  push();
  if (!meta.track) fetchMeta(); // yayın başladı: şarkı adını yayının kendisinden de okuyabiliriz
});
audio.addEventListener("waiting", () => { status = "loading"; push(); if (wantPlay) armWatchdog(); });
audio.addEventListener("error", scheduleRetry);
audio.addEventListener("ended", scheduleRetry); // canlı yayın "bitmez"; bittiyse koptu demektir
globalThis.addEventListener("online", () => { if (wantPlay && status !== "playing") { retries = 0; scheduleRetry(); } });

function stop() {
  wantPlay = false;
  setSleep(0);
  clearTimeout(retryTimer);
  clearTimeout(watchdog);
  audio.pause();
  // yayın gerçekten başlamışsa bekletilir; henüz bağlanırken durdurulduysa bırakılır
  if (audio.currentTime > 0 && !audio.error && !audio.ended) {
    if (!pausedAt) pausedAt = Date.now();
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => { release(); push(); }, KEEP_MS);
  } else release();
  status = "idle";
  clearTimeout(metaTimer);
  push();
  fetchMeta(true); // durdurulmuş kanalın o an çalan şarkısı güncel kalsın
}

ext.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (msg.target !== "offscreen") return;
  switch (msg.type) {
    case "play": {
      const resume = pausedAt > 0 && current?.id === msg.station.id && !audio.error && !audio.ended;
      clearTimeout(releaseTimer);
      pausedAt = 0;
      if (current?.id !== msg.station.id) meta = EMPTY_META;
      current = msg.station;
      wantPlay = true;
      if (typeof msg.volume === "number") audio.volume = msg.volume;
      if (msg.sleepUntil > Date.now()) setSleep((msg.sleepUntil - Date.now()) / 60000); // sayfa yenilendiyse zamanlayıcı sürsün
      retries = 0;
      clearTimeout(retryTimer);
      if (resume) {
        // eldeki veriden devam: "Bağlanıyor" gösterme. Bağlantı kopmuşsa olaylar / watchdog yeniden bağlar.
        status = audio.readyState >= 3 ? "playing" : "loading";
        audio.play().catch((e) => { if (e.name !== "AbortError") connect(); });
        if (status === "loading") armWatchdog();
      } else {
        status = "loading";
        connect();
      }
      fetchMeta();
      push();
      break;
    }
    case "stop":
      stop();
      break;
    case "sleep":
      setSleep(msg.minutes);
      push();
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
