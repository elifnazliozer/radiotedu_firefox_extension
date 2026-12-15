const $ = (id) => document.getElementById(id);
let stations = FALLBACK_STATIONS;
let state = { station: null, status: "idle", volume: 1 };

const send = (target, msg) => ext.runtime.sendMessage({ target, ...msg }).catch(() => undefined);
// Chrome'da ses gizli bir offscreen belgesinde çalar ve gerekirse service worker onu kurar.
// Firefox'ta ses arka plan sayfasında çalar; kurulacak bir şey yoktur.
const USES_OFFSCREEN = !!ext.runtime.getManifest().background?.service_worker;
const toOffscreen = async (msg) => {
  if (USES_OFFSCREEN) await send("background", { type: "ensure-offscreen" });
  return send("offscreen", msg);
};

async function loadStations() {
  try {
    const r = await fetch(API + "/stations");
    const list = await r.json();
    const mapped = list
      .filter((s) => s.streams?.default) // API'deki "online" bayrağı güvenilir değil, eleme yapma
      .map((s) => ({ id: s.id, title: s.title, stream: s.streams.default }));
    if (mapped.length) stations = mapped;
  } catch { /* yedek liste kullanılır */ }
}

const ART = {
  "radiotedu-main": "radiotedu-main", "radiotedu-classic": "radiotedu-classic", "radiotedu-jazz": "radiotedu-jazz",
  "radiotedu-lofi": "radiotedu-lofi", "radiotedu-rock": "radiotedu-rock", "radiotedu-spark": "radiotedu-energize",
  "radiotedu-ai-en": "radiotedu-ai-en", "radiotedu-ai-fr": "radiotedu-ai-fr", "radiotedu-maincharacter": "radiotedu-maincharacter"
};
const artFor = (id) => "assets/img/" + (ART[id] || "radiotedu-main") + ".jpg";
const PLAY = "M8 5v14l11-7z";
const PAUSE = "M6 5h4v14H6zM14 5h4v14h-4z";
function icon(d) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);
  svg.appendChild(path);
  return svg;
}
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function renderList() {
  const ul = $("stations");
  ul.replaceChildren();
  for (const s of stations) {
    const li = document.createElement("li");
    li.dataset.id = s.id;
    const name = el("span", { className: "name", lang: "en", textContent: s.title.replace(/^RadioTEDU\s*/i, "") || "RadioTEDU" });
    li.append(el("img", { alt: "", src: artFor(s.id) }), name, el("span", { className: "go", textContent: "▶" }));
    li.classList.toggle("active", state.station?.id === s.id);
    li.onclick = () => toOffscreen({ type: "play", station: s });
    ul.appendChild(li);
  }
}

function renderState() {
  const { station, status } = state;
  const labels = { idle: "Durduruldu", loading: "Bağlanıyor…", playing: "Canlı", error: "Bağlanılamadı" };
  $("live").textContent = station ? labels[status] : "Canlı";
  $("live").classList.toggle("on", status === "playing");
  renderTitle();
  setArt();
  $("toggle").replaceChildren(icon(status === "playing" || status === "loading" ? PAUSE : PLAY));
  $("volume").value = state.volume;
  document.querySelectorAll("#stations li").forEach((li) => {
    const on = li.dataset.id === station?.id;
    const was = li.classList.contains("active");
    li.classList.toggle("active", on);
    if (on && !was) li.scrollIntoView({ block: "nearest" });
  });
  try { localStorage.setItem("lastState", JSON.stringify(state)); } catch {}
}

function renderTitle() {
  const st = state.station;
  const m = state.meta;
  const hasTrack = st && m?.track;
  $("title").textContent = hasTrack ? m.track : st ? st.title : "Bir kanal seç";
  // büyük harfe çevirirken doğru i/İ için: kanal/şarkı adı İngilizce, yer tutucu yazı Türkçe
  $("title").lang = st ? "en" : "tr";
  $("track").textContent = hasTrack ? m.artist || st.title : "";
}

function setArt() {
  const img = $("art");
  const fallback = artFor(state.station?.id);
  const want = state.meta?.artwork || fallback;
  if (img.dataset.src === want) return; // aynı görseli yeniden yükleme
  img.dataset.src = want;
  img.onerror = () => { img.onerror = null; img.dataset.src = fallback; img.src = fallback; };
  img.src = want;
}

$("toggle").onclick = () => {
  if (state.status === "playing" || state.status === "loading") toOffscreen({ type: "stop" });
  else toOffscreen({ type: "play", station: state.station || stations[0] }); // kanal seçilmemişse ana kanal (RadioTEDU)
};
$("volume").oninput = (e) => toOffscreen({ type: "volume", value: Number(e.target.value) });

ext.runtime.onMessage.addListener((msg) => {
  if (msg.target === "popup" && msg.type === "state") { state = msg.state; renderState(); }
});

// ---- Tema (açık / koyu) ----
const THEME_KEY = "rt_popup_theme";
const root = document.documentElement;
const isDark = () => root.classList.contains("rt-dark");

function renderThemeButton() {
  const btn = $("theme");
  const label = isDark() ? "Açık temaya geç" : "Koyu temaya geç";
  btn.setAttribute("aria-label", label);
  btn.title = label;
  btn.setAttribute("aria-pressed", String(isDark()));
}

function setTheme(dark, animate) {
  const apply = () => {
    root.classList.toggle("rt-dark", dark);
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch {}
    renderThemeButton();
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (animate && !reduced && document.startViewTransition) {
    // açık→koyu sağdan sola, koyu→açık soldan sağa kayar (radiotedu-theme-toggle ile aynı)
    root.dataset.themeDirection = dark ? "rtl" : "ltr";
    const t = document.startViewTransition(apply);
    t.finished.finally(() => { delete root.dataset.themeDirection; });
  } else apply();
}

$("theme").onclick = () => setTheme(!isDark(), true);
renderThemeButton();

(async () => {
  // Son bilinen durumu hemen göster (offscreen cevabı gelene kadar boş ekran olmasın).
  try { const last = JSON.parse(localStorage.getItem("lastState")); if (last?.station) state = last; } catch {}
  renderList();
  renderState();
  // Çalma tarafı yaşıyorsa mevcut durumu al; cevap yoksa hiç çalmıyordur.
  const live = await send("offscreen", { type: "get-state" });
  // Cevapta kanal yoksa (Firefox'ta arka plan sayfası uyutulup yeniden başlamışsa) kayıtlı seçimi koru
  if (live && live.station) state = live;
  else if (state.status !== "idle") state = { ...state, status: "idle", meta: null }; // eski kayıt: artık çalmıyor
  renderState();
  // Durdurulmuş olsa da seçili kanalda şu an çalan şarkıyı göster; popup açıkken 10 sn'de bir yenile
  const refreshMeta = () => { if (state.station) toOffscreen({ type: "refresh-meta", station: state.station }); };
  refreshMeta();
  setInterval(() => { if (state.status === "idle") refreshMeta(); }, 10000);
  // Güncel liste siteden gelince yeniden çiz (yedek liste zaten ekranda).
  await loadStations();
  renderList();
})();
