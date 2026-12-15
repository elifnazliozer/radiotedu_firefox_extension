// Firefox'ta `browser`, Chrome'da `chrome` (ikisi de MV3'te promise döndürür).
const ext = globalThis.browser || globalThis.chrome;
// Site API'si ulaşılamazsa kullanılan yedek liste.
const API = "https://radiotedu.com/wp-json/radiotedu/v1";
const S = "https://stream.radiotedu.com/";
const FALLBACK_STATIONS = [
  { id: "radiotedu-main", title: "RadioTEDU", stream: S + "radio" },
  { id: "radiotedu-classic", title: "RadioTEDU Classic", stream: S + "classic" },
  { id: "radiotedu-jazz", title: "RadioTEDU Jazz", stream: S + "cazz" },
  { id: "radiotedu-lofi", title: "RadioTEDU Lo-Fi", stream: S + "lofi" },
  { id: "radiotedu-rock", title: "RadioTEDU Rock", stream: S + "rock" },
  { id: "radiotedu-spark", title: "RadioTEDU Energize", stream: S + "energize" },
  { id: "radiotedu-ai-en", title: "RadioTEDU AI English", stream: S + "en" },
  { id: "radiotedu-ai-fr", title: "RadioTEDU AI Français", stream: S + "fr" },
  { id: "radiotedu-maincharacter", title: "Main Character", stream: S + "maincharacter" }
];
