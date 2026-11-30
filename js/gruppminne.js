// Två saker som styr "Dela in grupper"-indelningen, utöver själva
// grupper.js:
//
// 1) DELNINGSLÄGE - "delad" (standard) eller "egen". Väljs AKTIVT med en
//    pillknapp-rad direkt på Dela in grupper-skärmen (inte i
//    Appinställningar - det här ska synas och väljas varje gång man vill
//    avvika från standard):
//      - "delad": indelningen ligger på servern (tabellen gruppindelning,
//        se worker.js) och delas mellan ALLA ledare i laget - den du ser
//        är den alla andra också ser och kan ändra.
//      - "egen": en privat indelning som ALDRIG skickas till servern -
//        bara den här telefonen ser den. Till för att t.ex. köra en egen,
//        parallell poängmatch samtidigt som en kollega kör den delade.
//    Lägesvalet i sig är personligt och sparas lokalt (vilket läge DU
//    senast valde på DEN HÄR telefonen) - inte delat, inte på servern.
//
// 2) SPARLÄGE (gäller bara när delningsläget är "egen" - den delade
//    indelningen ligger redan kvar på servern tills någon ändrar den, och
//    styrs inte av detta). Personlig inställning under Appinställningar,
//    samma mönster som textstorlek.js. Tre lägen:
//      - "dygn" (standard): den egna indelningen sparas i localStorage och
//        läses tillbaka så länge det fortfarande är samma DATUM (lokal
//        tid) som när den sparades. Vid ett nytt datum räknas den som
//        gammal och laddas inte in - precis som att den försvunnit vid
//        midnatt.
//      - "manuell": ligger kvar i localStorage tills man själv trycker
//        "↺ Nollställ" på Dela in grupper-skärmen, oavsett hur lång tid
//        som gått.
//      - "session": sparas INTE i localStorage, bara i minnet
//        (grupper.js:s modulnivå-Map), och försvinner så fort
//        sidan/appen stängs eller laddas om.

import { byggInstallningsRad } from "./ui.js";
import { anropaMedToken } from "./auth.js";

const NYCKEL_INSTALLNING = "kif_gruppminne";
const NYCKEL_DATA = "kif_gruppindelning_sparad";
const LAGEN = [
  { varde: "dygn", etikett: "Resten av dagen" },
  { varde: "manuell", etikett: "Tills jag nollställer" },
  { varde: "session", etikett: "Tills appen stängs" },
];

function aktuelltLage() {
  try {
    const v = localStorage.getItem(NYCKEL_INSTALLNING);
    return LAGEN.some(l => l.varde === v) ? v : "dygn";
  } catch (fel) {
    return "dygn";
  }
}

function idagsDatum() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function rensaSparadGruppindelning() {
  try { localStorage.removeItem(NYCKEL_DATA); } catch (fel) { /* ignoreras */ }
}

// Kallas EN gång vid sidladdning (modulnivå i grupper.js) - returnerar
// sparade [spelar_id, grupp_namn]-par att återställa, eller [] om
// inställningen är "session", inget är sparat, eller (för "dygn") det
// sparade är från ett tidigare datum.
export function laddaSparadGruppindelning() {
  const lage = aktuelltLage();
  if (lage === "session") return [];
  try {
    const rått = localStorage.getItem(NYCKEL_DATA);
    if (!rått) return [];
    const sparad = JSON.parse(rått);
    if (lage === "dygn" && sparad.datum !== idagsDatum()) return [];
    return Array.isArray(sparad.data) ? sparad.data : [];
  } catch (fel) {
    return [];
  }
}

// Kallas varje gång gruppindelningen kan ha ändrats (se rendera() i
// grupper.js) - skriver den aktuella Mapen till localStorage, om
// inställningen inte är "session".
export function sparaGruppindelningLokalt(gruppindelning) {
  if (aktuelltLage() === "session") return;
  try {
    localStorage.setItem(NYCKEL_DATA, JSON.stringify({
      datum: idagsDatum(),
      data: [...gruppindelning.entries()],
    }));
  } catch (fel) { /* privat läge eller fullt - gäller bara nu */ }
}

function sparaLage(varde) {
  try { localStorage.setItem(NYCKEL_INSTALLNING, varde); } catch (fel) { /* gäller bara nu */ }
  // Utan detta skulle en gammal sparad indelning kunna dyka upp igen om man
  // växlar bort från och sedan tillbaka till "dygn"/"manuell" samma dag.
  if (varde === "session") rensaSparadGruppindelning();
}

// ---- Delningsläge: "delad" (standard, på servern) eller "egen" (bara
// lokalt) - se kommentaren högst upp. ----
const NYCKEL_DELNING = "kif_gruppindelning_delning";

export function hamtaDelningslage() {
  try {
    const v = localStorage.getItem(NYCKEL_DELNING);
    return v === "egen" ? "egen" : "delad";
  } catch (fel) {
    return "delad";
  }
}

export function sparaDelningslage(varde) {
  try { localStorage.setItem(NYCKEL_DELNING, varde === "egen" ? "egen" : "delad"); } catch (fel) { /* gäller bara nu */ }
}

// Pillknapp-rad för att AKTIVT växla delningsläge - byggs in direkt i
// Dela in grupper-skärmen (grupper.js), inte gömt i Appinställningar.
// onByt(nyttLage) anropas bara när man faktiskt byter läge.
export function byggDelningsvaljare(nuvarandeLage, onByt) {
  const wrapper = document.createElement("div");

  const rubrik = document.createElement("p");
  rubrik.className = "grupper-info-liten";
  rubrik.style.marginBottom = "6px";
  rubrik.textContent = "Gruppindelning:";
  wrapper.appendChild(rubrik);

  const rad = document.createElement("div");
  rad.className = "spelar-pillar";
  [
    { varde: "delad", etikett: "👥 Delad med laget" },
    { varde: "egen", etikett: "🔒 Bara jag ser den här" },
  ].forEach(v => {
    const knapp = document.createElement("button");
    knapp.className = "spelar-pill" + (v.varde === nuvarandeLage ? " vald" : "");
    knapp.textContent = v.etikett;
    knapp.onclick = () => { if (v.varde !== nuvarandeLage) onByt(v.varde); };
    rad.appendChild(knapp);
  });
  wrapper.appendChild(rad);

  const forklaring = document.createElement("p");
  forklaring.className = "grupper-info-liten";
  forklaring.textContent = nuvarandeLage === "delad"
    ? "Alla ledare i laget ser och kan ändra samma indelning."
    : "Bara du ser den här indelningen - övriga ledare påverkas inte, och ser inte vad du gör.";
  wrapper.appendChild(forklaring);

  return wrapper;
}

// ---- Servern (bara när delningsläget är "delad") ----
export async function hamtaDeladGruppindelning(on401) {
  const res = await anropaMedToken("/gruppindelning", {}, on401);
  if (!res.ok) throw new Error("Kunde inte hämta gruppindelningen.");
  return await res.json();
}

export async function sparaDeladGruppindelning(gruppindelning, on401) {
  try {
    await anropaMedToken("/gruppindelning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ indelning: Object.fromEntries(gruppindelning) }),
    }, on401);
  } catch (fel) {
    // Tyst - samma resonemang som sparaInstallning i grupper.js: en missad
    // synk är inte kritiskt, nästa sparning/hämtning rättar till det.
  }
}

// Inställningsrad (etikett + tre radioknappar på en rad) för
// Appinställningar.
export function byggGruppminneValjare() {
  const kontroll = document.createElement("div");
  kontroll.className = "installning-kontroll";
  const nu = aktuelltLage();
  LAGEN.forEach(l => {
    const rad = document.createElement("label");
    rad.className = "radio-rad";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "gruppminne";
    radio.value = l.varde;
    radio.checked = l.varde === nu;
    radio.onchange = () => sparaLage(l.varde);
    rad.appendChild(radio);
    rad.appendChild(document.createTextNode(" " + l.etikett));
    kontroll.appendChild(rad);
  });

  return byggInstallningsRad(
    "Spara gruppindelning",
    "Gäller bara när du valt \"Bara jag ser den här\" på Dela in grupper-skärmen. Hur länge den egna indelningen ska ligga kvar på den här telefonen innan den försvinner.",
    kontroll
  );
}
