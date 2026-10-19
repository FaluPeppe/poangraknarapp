// Styr hur länge "Dela in grupper"-indelningen ligger kvar innan den
// försvinner. Personlig inställning, sparas lokalt i webbläsaren (inte per
// lag) - samma mönster som textstorlek.js. Tre lägen:
//   - "dygn" (standard): indelningen sparas i localStorage och läses
//     tillbaka så länge det fortfarande är samma DATUM (lokal tid) som när
//     den sparades. Vid ett nytt datum räknas den som gammal och laddas
//     inte in - precis som att den försvunnit vid midnatt.
//   - "manuell": indelningen ligger kvar i localStorage tills man själv
//     trycker "↺ Nollställ" på Dela in grupper-skärmen, oavsett hur lång
//     tid som gått.
//   - "session": som innan den här inställningen fanns - sparas INTE i
//     localStorage, bara i minnet (grupper.js:s modulnivå-Map), och
//     försvinner så fort sidan/appen stängs eller laddas om.
//
// Själva gruppindelningen sparas bara som spelar_id + gruppnamn - inget
// känsligt, och aldrig till servern (se kommentaren i grupper.js).

import { byggInstallningsRad } from "./ui.js";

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
    "Hur länge \"Dela in grupper\" ska ligga kvar på den här telefonen innan den försvinner.",
    kontroll
  );
}
