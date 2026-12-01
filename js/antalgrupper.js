// Delad "Antal grupper"-stegare (▼ N ▲). Används på både Poäng-skärmen och
// Dela in grupper-skärmen - samma kontroll, olika omritning efteråt.
//
// Antalet kan aldrig bli färre än 2. Det finns inget tak - fler grupper än
// färger i paletten (se Inställningar → Hantera färger) gör att paletten
// cyklas om och extra grupper får ett löpnummer i namnet ("Orange 2"), se
// /poang/antal i worker.js. Enda gången servern säger nej är om paletten
// är helt tom (0 färger) - då visas ett fel som toast.

import { anropaMedToken } from "./auth.js";
import { visaToast } from "./ui.js";

// antal        - nuvarande antal grupper
// on401        - utloggnings-callback som skickas vidare till anropaMedToken
// efterAndring - körs (await:as) när servern bekräftat det nya antalet
// lage         - "delad" eller "egen" (se gruppminne.js) - vilken ägares
//                grupper som ska ändras.
export function byggAntalGrupperStegare(antal, on401, efterAndring, lage) {
  const wrapper = document.createElement("div");
  wrapper.className = "antal-grupper-stegare";

  const etikett = document.createElement("span");
  etikett.textContent = "Antal grupper:";
  wrapper.appendChild(etikett);

  const nerKnapp = document.createElement("button");
  nerKnapp.className = "farg-ikonknapp";
  nerKnapp.textContent = "▼";
  nerKnapp.disabled = antal <= 2;
  nerKnapp.onclick = () => andra(antal - 1, on401, efterAndring, lage);
  wrapper.appendChild(nerKnapp);

  const varde = document.createElement("span");
  varde.className = "antal-grupper-varde";
  varde.textContent = antal;
  wrapper.appendChild(varde);

  const uppKnapp = document.createElement("button");
  uppKnapp.className = "farg-ikonknapp";
  uppKnapp.textContent = "▲";
  // Om antalet just nu är under minimum (0, t.ex. innan grupperna skapats
  // första gången) ska ▲ hoppa direkt till minimum (2) - annars fastnar man
  // på antal + 1 = 1, som andra() tyst avvisar och knappen känns död.
  uppKnapp.onclick = () => andra(antal < 2 ? 2 : antal + 1, on401, efterAndring, lage);
  wrapper.appendChild(uppKnapp);

  return wrapper;
}

async function andra(nytt_antal, on401, efterAndring, lage) {
  if (nytt_antal < 2) return;
  try {
    const res = await anropaMedToken("/poang/antal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ antal: nytt_antal, lage }),
    }, on401);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Servern svarade med fel");
    await efterAndring(nytt_antal);
  } catch (fel) {
    if (fel.message !== "Utloggad") visaToast(fel.message || "Kunde inte ändra antal grupper.");
  }
}
