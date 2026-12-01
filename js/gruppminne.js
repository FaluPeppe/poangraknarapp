// Delningsläge för Dela in grupper OCH Poäng-skärmen: "delad" (standard)
// eller "egen". Ett AKTIVT, synligt men diskret val - en liten
// läges-knapp högst upp på båda skärmarna (byggDelningsvaljare nedan) -
// inte gömt i Appinställningar, och väljs INTE ihåg mellan sidladdningar:
// en ny sidladdning kör alltid på "delad" (Peters uttryckliga önskan: "har
// man inte koll ska det köras på med delad"). Lever bara i minnet här,
// så länge sidan är öppen - delat mellan grupper.js och poang.js.
//
//   - "delad": lagets GEMENSAMMA match - grupper, poäng och
//     gruppindelning ligger på servern och delas mellan ALLA ledare.
//   - "egen": en ledares HELT SEPARATA, parallella match - egna grupper,
//     egen poängräkning, egen gruppindelning. Ligger OCKSÅ på servern
//     (annars skulle vi tvingas duplicera all logik för perioder/poäng-
//     per-spelare i frontend) men scopad per (lag, DEN HÄR personens
//     e-post) - ingen annan ledare ser eller kan ändra den. Bara den
//     FÄRDIGA, sparade matchen (vid "Avsluta match") blir synlig för
//     andra, i Historik/Statistik.
//
// Servern avgör "agare" (worker.js: agare_for) utifrån samma `lage` som
// skickas med i varje anrop - se hamtaGruppindelningFranServer/
// sparaGruppindelningTillServer nedan, och motsvarande `lage`-parameter i
// grupper.js/poang.js:s övriga serveranrop (/poang, /poang/antal,
// /poang/nollstall, /avsluta).

import { anropaMedToken } from "./auth.js";

let delningslage = "delad";

export function hamtaDelningslage() {
  return delningslage;
}

export function sparaDelningslage(varde) {
  delningslage = varde === "egen" ? "egen" : "delad";
}

// Diskret men tydlig läges-knapp: en liten badge som visar NUVARANDE läge
// och växlar till det andra vid klick. Neutral/grå för "delad" (det man
// inte ska behöva lägga märke till), en varm ton för "egen" (en medveten
// avvikelse man bör se att man gjort).
export function byggDelningsvaljare(nuvarandeLage, onByt) {
  const knapp = document.createElement("button");
  knapp.className = "delningsvaljare" + (nuvarandeLage === "egen" ? " delningsvaljare-egen" : "");
  knapp.textContent = nuvarandeLage === "delad" ? "👥 Delad" : "🔒 Egen match";
  knapp.title = nuvarandeLage === "delad"
    ? "Delad med laget - tryck för att istället köra en egen, privat match"
    : "Din egen, privata match - syns inte för andra ledare förrän du sparar den. Tryck för att gå tillbaka till den delade.";
  knapp.onclick = () => onByt(nuvarandeLage === "delad" ? "egen" : "delad");
  return knapp;
}

// ---- Gruppindelningen mot servern (/gruppindelning) - för BÅDA lägena,
// servern skiljer dem åt via `lage` (se worker.js: agare_for). ----
export async function hamtaGruppindelningFranServer(lage, on401) {
  const res = await anropaMedToken(`/gruppindelning?lage=${lage}`, {}, on401);
  if (!res.ok) throw new Error("Kunde inte hämta gruppindelningen.");
  return await res.json();
}

export async function sparaGruppindelningTillServer(gruppindelning, lage, on401) {
  try {
    await anropaMedToken("/gruppindelning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ indelning: Object.fromEntries(gruppindelning), lage }),
    }, on401);
  } catch (fel) {
    // Tyst - samma resonemang som övriga "spara i bakgrunden"-anrop i
    // appen: en missad synk är inte kritiskt, nästa sparning rättar till det.
  }
}

// Vänlig visningsetikett för en "agare" (se omgangar.agare i historiken) -
// "Laget" för den delade matchen, annars e-postens lokala del (det finns
// inget sparat visningsnamn per ledare än) som en bästa-möjliga gissning.
export function formateraAgare(agare) {
  if (!agare || agare === "delad") return "Laget";
  const vid = agare.indexOf("@");
  return vid > 0 ? agare.slice(0, vid) : agare;
}
