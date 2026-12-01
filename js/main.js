// Entry point - laddas som <script type="module"> från index.html.
// Håller ihop appens skal: vilken vy som visas (login/app), och navigering
// inuti appen i TVÅ nivåer:
//   1. Fyra huvudflikar (snabbåtkomst under en pågående träning): Närvaro,
//      Poäng, Intervaller, Inställningar.
//   2. "Inställningar" är i sig en hubb med "Hantera"-knappar (sällan
//      använda saker: spelare, lag, positioner, färger, tränare) - en
//      "← Tillbaka"-knapp leder tillbaka till hubben, inte till någon av
//      de tre andra huvudflikarna.
//   "Avsluta match" nås numera via ett bottenblad direkt på Poäng-skärmen
//   (poang.js), inte som en egen Hantera-skärm här.
//   Utöver flikarna finns underskärmen "Dela in grupper" - ingen egen flik,
//   nås via en knapp på Närvaro- eller Poäng-skärmen, med "← Tillbaka" dit
//   man kom ifrån.

import { hamtaToken, initLogin, fornyaTokenVidBehov } from "./auth.js";
import { initPoang } from "./poang.js";
import { initGrupper } from "./grupper.js";
import { initSpelare } from "./spelare.js";
import { initNarvaro } from "./narvaro.js";
// medlemmar.js importeras nu av lag.js istället (Anslutna ledare bor där).
import { initLag } from "./lag.js";
import { initPositioner } from "./positioner.js";
import { initKategorier } from "./kategorier.js";
import { initFarger } from "./farger.js";
import { initStatistik } from "./statistik.js";
import { initPoangmatcher } from "./poangmatcher.js";
import { initIntervaller } from "./intervaller.js";
import { nav } from "./nav.js";
import { initHeaderLagval } from "./header.js";
import { initSkarmvaken } from "./skarmvaken.js";
import { initRotationslas } from "./rotationslas.js";
import { initZoomlas } from "./zoomlas.js";
import { initTextstorlek } from "./textstorlek.js";
import { initHemskarmsikon } from "./hemskarmsikon.js";
import { initAppinstallningar } from "./appinstallningar.js";
import { initOmAppen } from "./omappen.js";

// Markera hela innehållet när man går in i ett textfält - då kan man skriva
// över ett förifyllt eller gammalt värde direkt. Gäller alla text-/textarea-
// fält i appen. (type=number stödjer inte .select() och hoppas över.)
document.addEventListener("focusin", (e) => {
  const el = e.target;
  if (!el || typeof el.select !== "function") return;
  const typ = (el.getAttribute("type") || "text").toLowerCase();
  const marker = el.tagName === "TEXTAREA" || ["text", "email", "search", "tel", "url"].includes(typ);
  if (!marker) return;
  // Efter webbläsarens egen fokushantering, annars nollas markeringen ibland.
  setTimeout(() => { try { el.select(); } catch (fel) { /* strunt samma */ } }, 0);
});

function visaLoginVy() {
  document.getElementById("login-vy").classList.remove("dold");
  document.getElementById("app-vy").classList.add("dold");
}

function visaAppVy() {
  document.getElementById("login-vy").classList.add("dold");
  document.getElementById("app-vy").classList.remove("dold");
}

// ---- Huvudflikarna (alltid synliga, en är alltid aktiv) ----
const huvudflikar = {
  narvaro: { container: "narvaro-container", nav: "nav-narvaro-knapp", init: () => initNarvaro(visaLoginVy) },
  poang: { container: "lag-container", nav: "nav-poang-knapp", init: () => initPoang(visaLoginVy) },
  intervaller: { container: "intervaller-container", nav: "nav-intervaller-knapp", init: () => initIntervaller(visaLoginVy) },
};

// ---- Hantera-skärmarna (nås via Inställningar-hubben, inte egna flikar) ----
const hanteraSkarmar = {
  spelare: { container: "spelare-container", knapp: "hantera-spelare-knapp", titel: "Hantera spelare", init: () => initSpelare(visaLoginVy) },
  lag: { container: "lag-installningar-container", knapp: "hantera-lag-knapp", titel: "Hantera lag", init: () => initLag(visaLoginVy) },
  positioner: { container: "positioner-container", knapp: "hantera-positioner-knapp", titel: "Hantera positioner", init: () => initPositioner(visaLoginVy) },
  kategorier: { container: "kategorier-container", knapp: "hantera-kategorier-knapp", titel: "Hantera kategorier", init: () => initKategorier(visaLoginVy) },
  farger: { container: "farger-container", knapp: "hantera-farger-knapp", titel: "Hantera färger", init: () => initFarger(visaLoginVy) },
  poangmatcher: { container: "poangmatcher-container", knapp: "hantera-poangmatcher-knapp", titel: "Hantera poängmatcher", init: () => initPoangmatcher(visaLoginVy) },
  statistik: { container: "statistik-container", knapp: "hantera-statistik-knapp", titel: "Statistik", init: () => initStatistik(visaLoginVy) },
  appinstallningar: { container: "appinstallningar-container", knapp: "hantera-appinstallningar-knapp", titel: "Appinställningar", init: () => initAppinstallningar() },
  omappen: { container: "omappen-container", knapp: "hantera-omappen-knapp", titel: "Om appen", init: () => initOmAppen(visaLoginVy) },
};

const alla_containers = [
  ...Object.values(huvudflikar).map(s => s.container),
  ...Object.values(hanteraSkarmar).map(s => s.container),
  "grupper-container",
  "installningar-hubb",
];

function doljAllt() {
  alla_containers.forEach(id => document.getElementById(id).classList.add("dold"));
  document.getElementById("installningar-tillbaka-knapp").classList.add("dold");
  document.getElementById("grupper-tillbaka-knapp").classList.add("dold");
  document.getElementById("hantera-skarm-titel").classList.add("dold");
  Object.values(huvudflikar).forEach(s => document.getElementById(s.nav).classList.remove("aktiv"));
  document.getElementById("nav-installningar-knapp").classList.remove("aktiv");
}

function visaHuvudflik(namn) {
  doljAllt();
  document.getElementById(huvudflikar[namn].container).classList.remove("dold");
  document.getElementById(huvudflikar[namn].nav).classList.add("aktiv");
  huvudflikar[namn].init();
}

function visaInstallningarHubb() {
  doljAllt();
  document.getElementById("installningar-hubb").classList.remove("dold");
  document.getElementById("nav-installningar-knapp").classList.add("aktiv");
}

// Hantera-skärmen "← Tillbaka" ska gå till NÄSTA gång, istället för hubben -
// satt av nav.gaTillHanteraSkarm (se t.ex. spelare.js -> positioner/
// kategorier vid tomma listor), konsumeras (nollställs) direkt när den
// används en gång.
let aterkomstSkarm = null;

function visaInstallningarTillbaka() {
  if (aterkomstSkarm && hanteraSkarmar[aterkomstSkarm]) {
    const mal = aterkomstSkarm;
    aterkomstSkarm = null;
    visaHanteraSkarm(mal);
    return;
  }
  visaInstallningarHubb();
}

function visaHanteraSkarm(namn) {
  doljAllt();
  document.getElementById(hanteraSkarmar[namn].container).classList.remove("dold");
  document.getElementById("installningar-tillbaka-knapp").classList.remove("dold");
  const titelEl = document.getElementById("hantera-skarm-titel");
  titelEl.textContent = hanteraSkarmar[namn].titel;
  titelEl.classList.remove("dold");
  document.getElementById("nav-installningar-knapp").classList.add("aktiv"); // fortfarande "inom" Inställningar
  hanteraSkarmar[namn].init();
}

// "Dela in grupper" - underskärm utan egen flik. "← Tillbaka" leder dit man
// kom ifrån (Närvaro eller Poäng), och den fliken hålls markerad medan man
// är här.
let grupperUrsprung = "narvaro"; // "narvaro" | "poang"

function visaGrupperSkarm(ursprung) {
  grupperUrsprung = huvudflikar[ursprung] ? ursprung : "narvaro";
  doljAllt();
  document.getElementById("grupper-container").classList.remove("dold");
  document.getElementById("grupper-tillbaka-knapp").classList.remove("dold");
  document.getElementById(huvudflikar[grupperUrsprung].nav).classList.add("aktiv");
  initGrupper(visaLoginVy);
}

document.getElementById("nav-narvaro-knapp").addEventListener("click", () => visaHuvudflik("narvaro"));
document.getElementById("nav-poang-knapp").addEventListener("click", () => visaHuvudflik("poang"));
document.getElementById("nav-intervaller-knapp").addEventListener("click", () => visaHuvudflik("intervaller"));
document.getElementById("nav-installningar-knapp").addEventListener("click", visaInstallningarHubb);
document.getElementById("installningar-tillbaka-knapp").addEventListener("click", visaInstallningarTillbaka);
const gaTillbakaFranGrupper = () => visaHuvudflik(grupperUrsprung);
document.getElementById("grupper-tillbaka-knapp").addEventListener("click", gaTillbakaFranGrupper);

// Koppla in nav-bryggan - se nav.js för varför detta görs indirekt.
nav.gaTillGrupper = (ursprung) => visaGrupperSkarm(ursprung);
nav.gaTillbakaFranGrupper = gaTillbakaFranGrupper;
nav.gaTillPoang = () => visaHuvudflik("poang");
nav.gaTillHanteraSkarm = (namn, aterkomst) => {
  if (aterkomst) aterkomstSkarm = aterkomst;
  visaHanteraSkarm(namn);
};

Object.entries(hanteraSkarmar).forEach(([namn, s]) => {
  document.getElementById(s.knapp).addEventListener("click", () => visaHanteraSkarm(namn));
});

async function startaAppen() {
  visaAppVy();
  fornyaTokenVidBehov(visaLoginVy); // rullar 30-dagarstoken framåt för aktiva användare (i bakgrunden)
  initHeaderLagval(visaLoginVy); // bygger om lagnamn-rubriken till en listruta
  initSkarmvaken();
  initRotationslas();
  initHemskarmsikon(visaLoginVy);
  visaHuvudflik("narvaro"); // startskärm - Peter vill se närvaro först
}

initZoomlas(); // personlig, gäller redan på inloggningsskärmen - inte bara i appen
initTextstorlek(); // likaså (sätts även tidigt i index.html för att undvika ett hopp i textstorlek)

initLogin({
  visaLoginVy,
  efterInloggning: startaAppen,
});

if (hamtaToken()) {
  startaAppen();
} else {
  visaLoginVy();
}