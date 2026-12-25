const $ = (id) => document.getElementById(id);
let stations = FALLBACK_STATIONS;
let state = { station: null, status: "idle", volume: 1 };

const send = (target, msg) => ext.runtime.sendMessage({ target, ...msg }).catch(() => undefined);
// Firefox'ta ses arka plan sayfasında (player.js) çalar; kurulacak bir şey yoktur.
// Ses seviyesi ve uyku zamanlayıcı her "play" ile yeniden verilir: sayfa uyutulup yeniden başlamış olabilir.
const toOffscreen = (msg) => send("offscreen", msg.type === "play" ? { ...msg, volume: state.volume, sleepUntil: state.sleepUntil } : msg);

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

const FAV_KEY = "rt_favorites";
let favorites = [];
try { favorites = JSON.parse(localStorage.getItem(FAV_KEY)) || []; } catch {}
function toggleFavorite(id) {
  favorites = favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id];
  try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch {}
  renderList();
  renderState();
}

function renderList() {
  const ul = $("stations");
  ul.replaceChildren();
  // favoriler üstte; kendi aralarında ve diğerlerinde sitenin sırası korunur
  const ordered = [...stations.filter((s) => favorites.includes(s.id)), ...stations.filter((s) => !favorites.includes(s.id))];
  for (const s of ordered) {
    const li = document.createElement("li");
    li.dataset.id = s.id;
    const name = el("span", { className: "name", lang: "en", textContent: s.title.replace(/^RadioTEDU\s*/i, "") || "RadioTEDU" });
    const fav = favorites.includes(s.id);
    const star = el("button", { type: "button", className: "fav" + (fav ? " on" : ""), textContent: fav ? "★" : "☆",
      title: fav ? t("favRemove") : t("favAdd") });
    star.setAttribute("aria-pressed", String(fav));
    star.onclick = (e) => { e.stopPropagation(); toggleFavorite(s.id); };
    const go = el("span", { className: "go" }, el("span", { className: "arrow", textContent: "▶" }),
      el("span", { className: "eq" }, el("i"), el("i"), el("i")));
    li.append(el("img", { alt: "", src: artFor(s.id) }), name, go, star);
    li.classList.toggle("active", state.station?.id === s.id);
    li.onclick = () => toOffscreen({ type: "play", station: s });
    ul.appendChild(li);
  }
}

function renderState() {
  const { station, status } = state;
  $("live").textContent = station ? t(status) : t("idle");
  $("live").classList.toggle("on", status === "playing");
  renderTitle();
  setArt();
  renderLinks();
  renderSleep();
  renderProgram();
  $("toggle").classList.toggle("loading", status === "loading");
  $("toggle").replaceChildren(icon(status === "playing" || status === "loading" ? PAUSE : PLAY));
  $("volume").value = state.volume;
  renderVolume();
  document.querySelectorAll("#stations li").forEach((li) => {
    const on = li.dataset.id === station?.id;
    const was = li.classList.contains("active");
    li.classList.toggle("active", on);
    li.classList.toggle("playing", on && status === "playing");
    if (on && !was) li.scrollIntoView({ block: "nearest" });
  });
  try { localStorage.setItem("lastState", JSON.stringify(state)); } catch {}
}

function renderTitle() {
  const st = state.station;
  const m = state.meta;
  const hasTrack = st && m?.track;
  $("title").textContent = hasTrack ? m.track : st ? st.title : t("pick");
  // büyük harfe çevirirken doğru i/İ için: kanal/şarkı adı İngilizce, yer tutucu yazı Türkçe
  $("title").lang = st ? "en" : lang;
  $("track").textContent = hasTrack ? m.artist || st.title : "";
}

function setArt() {
  const img = $("art");
  const fallback = artFor(state.station?.id);
  const want = state.meta?.artwork || fallback;
  if (img.dataset.src === want) return; // aynı görseli yeniden yükleme
  img.dataset.src = want;
  img.onerror = () => { img.onerror = null; img.dataset.src = fallback; img.src = fallback; };
  img.onload = () => {
    $("backdrop").style.backgroundImage = `url(${JSON.stringify(img.src)})`;
    img.classList.remove("fade"); void img.offsetWidth; img.classList.add("fade");
  };
  img.src = want;
}

// ---- Şarkıyı müzik mağazasında aç ----
function renderLinks() {
  const m = state.station && state.meta?.track ? state.meta : null;
  $("links").classList.toggle("show", !!m);
  if (!m) return;
  const q = encodeURIComponent(`${m.artist} ${m.track}`.trim());
  const safe = (url, fallback) => (url?.startsWith("https://") ? url : fallback); // API vermezse arama sayfası
  $("spotify").href = "https://open.spotify.com/search/" + q; // site API Spotify bağlantısı vermiyor: arama sayfası
  const store = lang === "en" ? "us" : "tr"; // Apple mağazası arayüz diline göre
  $("apple").href = safe(m.apple?.replace("music.apple.com/tr/", `music.apple.com/${store}/`), `https://music.apple.com/${store}/search?term=${q}`);
  $("amazon").href = safe(m.amazon, `https://www.amazon.com/s?k=${q}&i=digital-music`);
}

// ---- Uyku zamanlayıcı ----
const SLEEP_STEPS = [0, 15, 30, 60];
const minutesLeft = () => (state.sleepUntil ? Math.max(0, Math.ceil((state.sleepUntil - Date.now()) / 60000)) : 0);
function renderSleep() {
  const btn = $("sleep");
  const left = minutesLeft();
  btn.disabled = !(state.status === "playing" || state.status === "loading");
  btn.classList.toggle("on", left > 0);
  btn.textContent = left > 0 ? `☾ ${left} ${t("min")}` : "☾";
  btn.title = btn.disabled ? t("sleepOff") : t("sleep");
  btn.setAttribute("aria-label", btn.title);
}
$("sleep").onclick = () => {
  const next = SLEEP_STEPS.find((m) => m > minutesLeft()) || 0;
  state = { ...state, sleepUntil: next ? Date.now() + next * 60000 : null };
  renderSleep();
  toOffscreen({ type: "sleep", minutes: next });
};

// ---- Şu an yayındaki program ----
const schedules = new Map(); // kanal id -> program listesi (popup açık kaldığı sürece)
function ankaraNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Istanbul", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), min: Number(p.hour) * 60 + Number(p.minute) };
}
const toMin = (hm) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
function currentProgram(list) {
  const { day, min } = ankaraNow();
  for (const x of list) {
    const start = toMin(x.start);
    let end = x.end === "23:59" || x.end === "00:00" ? 1440 : toMin(x.end);
    if (end <= start) end += 1440; // gece yarısını aşan program
    for (const [d, now] of [[day, min], [(day + 6) % 7, min + 1440]]) {
      if (x.weekday === d && now >= start && now < end) return { ...x, progress: (now - start) / (end - start) };
    }
  }
  return null;
}
async function loadSchedule(id) {
  schedules.set(id, []); // aynı anda ikinci istek gitmesin
  try {
    const list = await (await fetch(`${API}/stations/${id}/schedule`)).json();
    if (Array.isArray(list)) schedules.set(id, list);
    renderProgram();
  } catch { schedules.delete(id); /* sonraki çizimde tekrar dene */ }
}
function renderProgram() {
  const id = state.station?.id;
  if (id && !schedules.has(id)) loadSchedule(id);
  const p = id ? currentProgram(schedules.get(id) || []) : null;
  $("program").classList.toggle("show", !!p);
  if (!p) return;
  const link = $("p-name");
  link.textContent = p.program.title;
  // API Türkçe sayfayı verir (/programlar/x/); İngilizcesi /en/programs/x/
  const url = lang === "en" ? p.program.url?.replace("radiotedu.com/programlar/", "radiotedu.com/en/programs/") : p.program.url;
  if (url?.startsWith("https://radiotedu.com/")) link.href = url;
  else link.removeAttribute("href");
  $("p-time").textContent = `${p.start}–${p.end}`;
  $("p-fill").style.width = `${Math.round(p.progress * 100)}%`;
}
setInterval(() => { renderSleep(); renderProgram(); }, 15000);

$("toggle").onclick = () => {
  if (state.status === "playing" || state.status === "loading") toOffscreen({ type: "stop" });
  else toOffscreen({ type: "play", station: state.station || stations[0] }); // kanal seçilmemişse ana kanal (RadioTEDU)
};
const renderVolume = () => $("volume").style.setProperty("--fill", `${$("volume").value * 100}%`);
$("volume").oninput = (e) => {
  renderVolume();
  state = { ...state, volume: Number(e.target.value) };
  try { localStorage.setItem("lastState", JSON.stringify(state)); } catch {}
  toOffscreen({ type: "volume", value: state.volume });
};

ext.runtime.onMessage.addListener((msg) => {
  if (msg.target !== "popup" || msg.type !== "state") return;
  // Arka plan sayfası yeniden başladıysa kanalı bilmez; ekrandaki seçim silinmesin
  // ses seviyesi kullanıcının tercihidir: yeni kurulan çalma sayfasının varsayılanı (%100) onu ezmesin
  state = !msg.state.station && state.station ? { ...state, status: "idle", sleepUntil: null } : { ...msg.state, volume: state.volume };
  renderState();
});

// ---- Tema (açık / koyu) ----
const THEME_KEY = "rt_popup_theme";
const root = document.documentElement;
const isDark = () => root.classList.contains("rt-dark");

function renderThemeButton() {
  const btn = $("theme");
  const label = isDark() ? t("toLight") : t("toDark");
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

// ---- Son gazete (radiotedu.com'daki listeden) ----
const PAPER_KEY = "rt_paper_"; // + dil
function renderPaper() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PAPER_KEY + lang)); } catch {}
  $("paper").href = siteUrl() + "gazeteler/" + (p ? `${p.id}-${p.slug}/` : "");
  let messages = [t("paperAll")];
  if (p) {
    const no = /(?:Sayı|No\.)\s*(\d+)/.exec(p.title)?.[1];
    const date = new Date(p.publishedAt).toLocaleDateString(t("locale"), { day: "numeric", month: "long", timeZone: "Europe/Istanbul" });
    messages = [no ? t("paperOut")(Number(no)) : p.title, date, t("paperRead")];
  }
  const label = messages.join(" · ");
  $("paper").title = p?.title || label;
  $("paper").setAttribute("aria-label", label);
  if ($("ticker").dataset.label === label) return; // aynı yazı: kayma baştan başlamasın
  $("ticker").dataset.label = label;
  // iki özdeş yarı: kayma %50'ye gelince başa döner, ek yeri görünmez
  $("ticker").replaceChildren(...[...messages, ...messages].map((textContent) => el("span", { textContent })));
}
async function loadPaper() {
  const wanted = lang;
  try {
    const { items } = await (await fetch("https://radiotedu.com/api/v1/newspapers?language=" + wanted)).json();
    const p = items.reduce((a, b) => (!a || b.publishedAt > a.publishedAt ? b : a), null);
    if (p && Number.isInteger(p.id) && /^[a-z0-9-]+$/.test(p.slug)) {
      localStorage.setItem(PAPER_KEY + wanted, JSON.stringify({ id: p.id, slug: p.slug, title: p.title, publishedAt: p.publishedAt }));
    }
  } catch { /* son bilinen sayı ya da arşiv bağlantısı kalır */ }
  renderPaper();
}

// ---- Dil (TR / EN) ----
function renderLang() {
  document.documentElement.lang = lang;
  $("lang").textContent = lang === "tr" ? "EN" : "TR"; // düğme geçilecek dili gösterir
  $("lang").title = t("switchLang");
  $("lang").setAttribute("aria-label", t("switchLang"));
  $("kicker").textContent = t("kicker");
  $("site").textContent = t("openSite");
  $("site").href = siteUrl();
  $("vol-label").textContent = t("volume");
  $("channels-label").textContent = t("channels");
  $("toggle").setAttribute("aria-label", t("toggle"));
  renderThemeButton();
  renderPaper();
}
$("lang").onclick = () => {
  lang = lang === "tr" ? "en" : "tr";
  try { localStorage.setItem(LANG_KEY, lang); } catch {}
  renderLang();
  renderList();
  renderState();
  loadPaper();
};

(async () => {
  renderLang();
  loadPaper();
  // Son bilinen durumu hemen göster (offscreen cevabı gelene kadar boş ekran olmasın).
  try { const last = JSON.parse(localStorage.getItem("lastState")); if (last?.station) state = last; else if (typeof last?.volume === "number") state.volume = last.volume; } catch {}
  renderList();
  renderState();
  // Çalma tarafı yaşıyorsa mevcut durumu al; cevap yoksa hiç çalmıyordur.
  const live = await send("offscreen", { type: "get-state" });
  // Cevapta kanal yoksa kayıtlı seçimi koru
  if (live && live.station) state = { ...live, volume: state.volume };
  else if (state.status !== "idle") state = { ...state, status: "idle", meta: null, sleepUntil: null }; // eski kayıt: artık çalmıyor
  renderState();
  // Durdurulmuş olsa da seçili kanalda şu an çalan şarkıyı göster; popup açıkken 10 sn'de bir yenile
  const refreshMeta = () => { if (state.station) toOffscreen({ type: "refresh-meta", station: state.station }); };
  refreshMeta();
  setInterval(async () => {
    if (state.status === "idle") refreshMeta();
    // "Bağlanıyor"da kalmasın: çalma sayfası cevap vermiyorsa bağlantı kurulamamıştır
    else if (state.status === "loading" && !(await send("offscreen", { type: "get-state" }))) {
      state = { ...state, status: "error" };
      renderState();
      ext.action.setBadgeText({ text: "" }); // "ON" rozeti takılı kalmasın
    }
  }, 10000);
  // Güncel liste siteden gelince yeniden çiz (yedek liste zaten ekranda).
  await loadStations();
  renderList();
})();
