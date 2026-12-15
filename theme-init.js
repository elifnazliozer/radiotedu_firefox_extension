// <head> içinde, boyamadan önce çalışır: kayıtlı koyu tema ilk karede uygulanır (beyaz parlama olmaz).
// MV3'te satır içi script yasak olduğu için ayrı dosya.
try { if (localStorage.getItem("rt_popup_theme") === "dark") document.documentElement.classList.add("rt-dark"); } catch (e) {}
