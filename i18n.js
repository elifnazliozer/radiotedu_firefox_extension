// Arayüz dili (TR / EN). Şarkı, program ve kanal adları siteden geldiği gibi gösterilir.
const LANG_KEY = "rt_popup_lang";
const STRINGS = {
  tr: {
    kicker: "TED Üniversitesi’nin sesi", openSite: "Siteyi aç ↗", volume: "Ses", channels: "Kanallar", pick: "Bir kanal seç",
    idle: "Canlı", loading: "Bağlanıyor…", playing: "Canlı", error: "Bağlanılamadı",
    toggle: "Oynat / durdur", sleep: "Uyku zamanlayıcı: 15 / 30 / 60 dk sonra durdur", sleepOff: "Uyku zamanlayıcı: önce bir kanal çal", min: "dk",
    favAdd: "Favorilere ekle", favRemove: "Favorilerden çıkar", toLight: "Açık temaya geç", toDark: "Koyu temaya geç",
    switchLang: "Switch to English", paperAll: "Weekly TEDU gazetelerini oku", paperOut: (no) => `Weekly TEDU ${no}. sayı yayında`, paperRead: "Okumak için tıkla", locale: "tr-TR"
  },
  en: {
    kicker: "The voice of TED University", openSite: "Open site ↗", volume: "Volume", channels: "Stations", pick: "Pick a station",
    idle: "Live", loading: "Connecting…", playing: "Live", error: "Can't connect",
    toggle: "Play / stop", sleep: "Sleep timer: stop after 15 / 30 / 60 min", sleepOff: "Sleep timer: play a station first", min: "min",
    favAdd: "Add to favorites", favRemove: "Remove from favorites", toLight: "Switch to light theme", toDark: "Switch to dark theme",
    switchLang: "Türkçeye geç", paperAll: "Read the Weekly TEDU newspapers", paperOut: (no) => `Weekly TEDU No. ${no} is out`, paperRead: "Click to read", locale: "en-GB"
  }
};
let lang = "tr";
try { if (localStorage.getItem(LANG_KEY) === "en") lang = "en"; } catch {}
const t = (key) => STRINGS[lang][key];
const siteUrl = () => "https://radiotedu.com/" + (lang === "en" ? "en/" : "");
