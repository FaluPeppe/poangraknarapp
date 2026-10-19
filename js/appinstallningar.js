// Appinställningar - personliga val som sparas lokalt i webbläsaren (inte
// per lag): ljud + vibration för timrarna (Poäng-skärmens tidtagarur och
// alla intervalltimrar) samt "Håll skärmen vaken". Nås via Inställningar →
// Appinställningar. All logik/lagring bor kvar i ljud.js resp. skarmvaken.js
// - den här filen sätter bara ihop skärmen.

import { byggSkarmvakenValjare } from "./skarmvaken.js";
import { byggLjudOchVibrationsval } from "./ljud.js";
import { byggInstalleraValjare } from "./installera.js";
import { byggRotationslasValjare } from "./rotationslas.js";
import { byggZoomlasValjare } from "./zoomlas.js";
import { byggTextstorlekValjare } from "./textstorlek.js";
import { byggGruppminneValjare } from "./gruppminne.js";

export function initAppinstallningar() {
  const container = document.getElementById("appinstallningar-container");
  container.innerHTML = "";

  // Egen rubrik borttagen - den delade "hantera-skarm-titel" (main.js)
  // visar redan "Appinställningar" högst upp på skärmen.
  const info = document.createElement("p");
  info.className = "grupper-info-liten";
  info.textContent = "Personliga inställningar som gäller den här webbläsaren, inte hela laget.";
  container.appendChild(info);

  // Eget kort - INTE .avsluta-form, vars label/input-regler (tänkta för
  // textfält) annars slår mot radioknapparna här.
  const kort = document.createElement("div");
  kort.className = "appinstallningar-kort";
  kort.appendChild(byggTextstorlekValjare());
  kort.appendChild(byggSkarmvakenValjare());
  kort.appendChild(byggRotationslasValjare());
  kort.appendChild(byggZoomlasValjare());
  kort.appendChild(byggLjudOchVibrationsval());
  kort.appendChild(byggGruppminneValjare());
  kort.appendChild(byggInstalleraValjare());
  container.appendChild(kort);
}
