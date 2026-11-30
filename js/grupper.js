// Dela in grupper-skärmen. Ombyggd för att matcha Shiny-appens design:
//
//   - EN EGEN, LOKAL/PERSONLIG närvaromarkering här (skiljer sig från den
//     DELADE listan i Inställningar → Hantera närvaro, se narvaro.js).
//     Det gör att du och en tränarkollega kan jobba med OLIKA urval samtidigt
//     utan att krocka - t.ex. du med U13-gruppen, hen med U15-gruppen,
//     samtidigt, på samma delade spelartrupp.
//   - Ett "Förslag" som visar den aktuella (lokala) gruppindelningen, med
//     en liten cirkelknapp per ANNAN grupp på varje spelarrad - tryck för
//     att flytta hen dit direkt.
//   - En "Utanför grupperna"-ruta (tidigare "Ej tilldelade") för lokalt
//     närvarande spelare som inte ligger i någon grupp - de som kom sent,
//     målvakter ("Ta inte med målvakter") och de man tagit ur med ✕-
//     cirkeln. Därifrån läggs de snabbt in i en grupp igen.
//
// Den lokala närvaromarkeringen (lokaltNarvarande) sparas ALDRIG till
// servern - en EGEN, personlig markering som skiljer sig från den DELADE
// listan i Inställningar → Hantera närvaro (narvaro.js), så att du och en
// tränarkollega kan jobba med olika urval samtidigt utan att krocka.
//
// Gruppindelningen (gruppindelning) däremot beror på DELNINGSLÄGET, som
// väljs aktivt direkt på den här skärmen (se gruppminne.js):
//   - "delad" (standard): ligger på servern (tabellen gruppindelning) och
//     delas mellan ALLA ledare i laget - en flytt en ledare gör syns för
//     alla andra nästa gång de öppnar skärmen eller ett gruppfönster.
//   - "egen": en privat indelning som aldrig skickas till servern, bara
//     sparas lokalt i webbläsaren (localStorage, styrt av inställningen
//     "Spara gruppindelning") - till för att t.ex. köra en egen, parallell
//     poängmatch samtidigt som en kollega kör den delade.

import { anropaMedToken } from "./auth.js";
import { visaToast, textFargForBg } from "./ui.js";
import { nav } from "./nav.js";
import { byggAntalGrupperStegare } from "./antalgrupper.js";
import {
  laddaSparadGruppindelning, sparaGruppindelningLokalt,
  hamtaDelningslage, sparaDelningslage, byggDelningsvaljare,
  hamtaDeladGruppindelning, sparaDeladGruppindelning,
} from "./gruppminne.js";

// spelar_id -> true/false. Modulnivå (överlever navigering fram och
// tillbaka i samma sittning), men skickas ALDRIG till servern. Synkas från
// den DELADE listan (Närvaro-fliken) varje gång skärmen öppnas - se
// initGrupper - och kan sedan finjusteras lokalt inför slumpningen.
const lokaltNarvarande = new Map();

// spelar_id -> grupp_namn. Modulnivå (överlever navigering fram och
// tillbaka i samma sittning). Vid "egen" delningsläge återställs den vid
// sidladdning från localStorage (om inställningen tillåter det) - vid
// "delad" börjar den tom här och hämtas istället från servern första
// gången Dela in grupper eller ett gruppfönster öppnas, se
// synkroniseraGruppindelning.
const gruppindelning = new Map();
if (hamtaDelningslage() === "egen") {
  for (const [id, namn] of laddaSparadGruppindelning()) gruppindelning.set(id, namn);
}

// Hämtar den delade indelningen från servern och ERSÄTTER hela den lokala
// Mapen med den - no-op om delningsläget är "egen" (då finns ingenting på
// servern att hämta, och den egna indelningen ska inte röras). Anropas vid
// varje öppning av Dela in grupper (initGrupper) och av Poäng-skärmens
// "vilka spelare"-gruppfönster, så båda ser senaste ändringen utan att vi
// behöver en ständig bakgrundspolling.
export async function synkroniseraGruppindelning(on401) {
  if (hamtaDelningslage() !== "delad") return;
  try {
    const rader = await hamtaDeladGruppindelning(on401);
    gruppindelning.clear();
    rader.forEach(r => gruppindelning.set(r.spelar_id, r.grupp_namn));
  } catch (fel) {
    // Tyst - natverksfel ska inte krascha skarmen, bara behalla senast kanda indelning.
  }
}

// Sparar den aktuella gruppindelningen enligt delningsläget - till servern
// om "delad", annars lokalt (localStorage) om "egen". Anropas (utan await -
// medvetet "skicka och glöm", samma stil som sparaInstallning nedan) efter
// VARJE ändring av gruppindelningen, i grupper.js såväl som poang.js.
export async function sparaGruppindelningEfterAndring(on401) {
  if (hamtaDelningslage() === "egen") {
    sparaGruppindelningLokalt(gruppindelning);
  } else {
    await sparaDeladGruppindelning(gruppindelning, on401);
  }
}

// Läses (och muteras direkt, t.ex. via .set()) av Poäng-skärmens
// "vilka spelare"-bottenblad (poang.js) - SAMMA Map-referens, inte en
// kopia, så en flytt där syns direkt här också och tvärtom. Ingen extra
// synk-logik behövs eftersom det redan är exakt den här modulens egna
// tillstånd.
export function hamtaGruppindelning() {
  return gruppindelning;
}

// Om slumpningen ska jämna ut på positioner och/eller kategori (utöver ren
// slump, som alltid gäller) - eller tvärtom, HÅLLA IHOP spelare med samma
// position/kategori i så få grupper som möjligt (t.ex. alla målvakter i
// samma grupp). Sparas per lag OCH per inloggad person i Neon via
// /gruppindelning/installning - precis som tidtagarur-tiden. Laddas EN
// gång per sidladdning (installningLaddad), sedan lever valet i minnet.
let slumpaPositioner = false;
let slumpaKategori = false;
let hallIhopPositioner = false;
let hallIhopKategori = false;
// "Ta inte med målvakter" - spelare vars ENDA position är målvakt läggs
// utanför grupperna vid slumpning (Peters val: den som även har en annan
// position är en utespelare som ibland står i mål, och ska vara med).
let utanMalvakter = false;
let installningLaddad = false;

export function arBaraMalvakt(s) {
  const positioner = (s.positioner || "").split(",").map(p => p.trim()).filter(Boolean);
  return positioner.length === 1 && /målvakt/i.test(positioner[0]);
}

// Grå ✕-cirkel sist på en spelarrad - tar spelaren ur alla grupper, så hen
// hamnar i "Utanför grupperna". Används även av poang.js gruppfönster.
export function byggTaUrGruppKnapp(onClick) {
  const knapp = document.createElement("button");
  knapp.className = "flytta-knapp ta-ur-grupp-knapp";
  knapp.title = "Ta ur gruppen";
  knapp.setAttribute("aria-label", "Ta ur gruppen");
  knapp.textContent = "✕";
  knapp.onclick = onClick;
  return knapp;
}

export async function initGrupper(on401) {
  const container = document.getElementById("grupper-container");
  container.innerHTML = '<span style="color:#888;">Laddar...</span>';

  let spelareRes, grupperRes;
  try {
    [spelareRes, grupperRes] = await Promise.all([
      anropaMedToken("/spelare", {}, on401),
      anropaMedToken("/poang", {}, on401), // återanvänder gruppnamn+färg härifrån
      synkroniseraGruppindelning(on401), // no-op om delningsläget är "egen"
    ]);
  } catch (fel) {
    if (fel.message !== "Utloggad") {
      visaToast("Kunde inte ansluta till servern. Kolla webbläsarens konsol (F12) för detaljer.");
      console.error(fel);
    }
    return;
  }

  if (!spelareRes.ok || !grupperRes.ok) {
    visaToast("Kunde inte hämta spelare eller grupper.");
    return;
  }

  const spelare = await spelareRes.json();
  const grupper = await grupperRes.json();

  if (!installningLaddad) {
    await laddaInstallning(on401);
    installningLaddad = true;
  }

  // Synka den lokala närvaron från den delade listan varje gång skärmen
  // öppnas - Närvaro-fliken är lagets sanning. De lokala ändringarna
  // härifrån är bara till för slumpa-steget i samma sittning och skickas
  // aldrig tillbaka till servern. Spelare som redan lagts i en grupp lokalt
  // behålls som närvarande så en pågående indelning inte plötsligt tappar
  // folk.
  spelare.forEach(s => lokaltNarvarande.set(s.id, !s.franvarande));
  for (const id of gruppindelning.keys()) lokaltNarvarande.set(id, true);

  stadaBortBorttagnaSpelare(spelare);

  rendera(spelare, grupper, on401, true);
}

// Städa bort gruppval för spelare som inte längre finns kvar i truppen -
// körs vid varje öppning av skärmen (initGrupper) OCH vid byte av
// delningsläge, eftersom källan för gruppindelning (server/localStorage)
// då byts ut och kan innehålla spelare som sedan tagits bort.
function stadaBortBorttagnaSpelare(spelare) {
  const finnsKvar = new Set(spelare.map(s => s.id));
  for (const id of gruppindelning.keys()) {
    if (!finnsKvar.has(id)) gruppindelning.delete(id);
  }
}

// Byter delningsläge: sparar valet, byter ut HELA den aktuella
// gruppindelningen mot källan för det nya läget (servern för "delad",
// localStorage för "egen" - aldrig en blandning av de två), städar och
// ritar om.
async function bytDelningslage(nyttLage, spelare, grupper, on401) {
  sparaDelningslage(nyttLage);
  gruppindelning.clear();
  if (nyttLage === "egen") {
    for (const [id, namn] of laddaSparadGruppindelning()) gruppindelning.set(id, namn);
  } else {
    await synkroniseraGruppindelning(on401);
  }
  stadaBortBorttagnaSpelare(spelare);
  rendera(spelare, grupper, on401, true);
}

// hoppaOverSparning: true bara när renderingen kommer EFTER en hämtning
// (initGrupper, bytDelningslage) - annars skulle vi genast posta tillbaka
// exakt det vi precis hämtade, en onödig tur-och-retur till servern varje
// gång skärmen öppnas. Vid alla ÄNDRINGAR (slumpning, flytt, nollställning
// m.m.) ska den vara false (default) så sparningen faktiskt sker.
function rendera(spelare, grupper, on401, hoppaOverSparning) {
  if (!hoppaOverSparning) {
    // Alla ändringar av gruppindelningen följs redan av ett anrop hit - så
    // det räcker att spara (lokalt eller till servern, enligt
    // delningsläget) EN gång här, istället för vid varje enskild mutation.
    // Medvetet utan await - "skicka och glöm", se
    // sparaGruppindelningEfterAndring.
    sparaGruppindelningEfterAndring(on401);
  }

  const container = document.getElementById("grupper-container");
  container.innerHTML = "";

  const narvarande_spelare = spelare.filter(s => lokaltNarvarande.get(s.id));

  // ---- Rubrik + instruktion + räknare ----
  const rubrik = document.createElement("h2");
  rubrik.className = "grupper-rubrik";
  rubrik.textContent = "Dela in i grupper";
  container.appendChild(rubrik);

  const info = document.createElement("p");
  info.className = "grupper-info";
  info.innerHTML = `Bocka i/ur för att lägga till eller ta bort spelare, och slumpa (om) baserat på urvalet.<br>
    <span class="grupper-info-liten">Det här påverkar bara den här indelningen - inte den delade närvarolistan under Närvaro.</span>`;
  container.appendChild(info);

  container.appendChild(byggDelningsvaljare(hamtaDelningslage(), (nyttLage) => bytDelningslage(nyttLage, spelare, grupper, on401)));

  const raknare = document.createElement("p");
  raknare.className = "grupper-raknare";
  raknare.textContent = `${narvarande_spelare.length} av ${spelare.length} spelare markerade som närvarande.`;
  container.appendChild(raknare);

  // ---- Pill-rad: lokal närvaromarkering ----
  const pillRad = document.createElement("div");
  pillRad.className = "spelar-pillar";
  spelare.forEach(s => {
    const pill = document.createElement("button");
    pill.className = "spelar-pill" + (lokaltNarvarande.get(s.id) ? " vald" : "");
    pill.textContent = s.namn;
    pill.onclick = () => {
      const nu = !lokaltNarvarande.get(s.id);
      lokaltNarvarande.set(s.id, nu);
      if (!nu) gruppindelning.delete(s.id); // inte längre med -> ingen grupp
      rendera(spelare, grupper, on401);
    };
    pillRad.appendChild(pill);
  });
  container.appendChild(pillRad);

  const markeraRad = document.createElement("div");
  markeraRad.className = "markera-rad";
  const markeraAllaKnapp = document.createElement("button");
  markeraAllaKnapp.className = "narvaro-knapp";
  markeraAllaKnapp.textContent = "Markera alla";
  markeraAllaKnapp.onclick = () => {
    spelare.forEach(s => lokaltNarvarande.set(s.id, true));
    rendera(spelare, grupper, on401);
  };
  const avmarkeraAllaKnapp = document.createElement("button");
  avmarkeraAllaKnapp.className = "narvaro-knapp";
  avmarkeraAllaKnapp.textContent = "Avmarkera alla";
  avmarkeraAllaKnapp.onclick = () => {
    spelare.forEach(s => { lokaltNarvarande.set(s.id, false); gruppindelning.delete(s.id); });
    rendera(spelare, grupper, on401);
  };
  markeraRad.appendChild(markeraAllaKnapp);
  markeraRad.appendChild(avmarkeraAllaKnapp);
  container.appendChild(markeraRad);

  // ---- Antal grupper + slumpval ----
  // Stegaren är delad med Poäng-skärmen (antalgrupper.js). Efter en ändring
  // hämtar vi de nya grupperna och ritar om - men rör INTE den lokala
  // närvaron (till skillnad från initGrupper), bara städar bort lokala
  // gruppval som pekar på en grupp som inte finns längre.
  container.appendChild(byggAntalGrupperStegare(grupper.length, on401, async () => {
    const grupperRes = await anropaMedToken("/poang", {}, on401);
    if (!grupperRes.ok) { visaToast("Kunde inte hämta de nya grupperna."); return; }
    const nyaGrupper = await grupperRes.json();
    const gruppNamn = new Set(nyaGrupper.map(g => g.grupp_namn));
    for (const [id, namn] of gruppindelning.entries()) {
      if (!gruppNamn.has(namn)) gruppindelning.delete(id);
    }
    rendera(spelare, nyaGrupper, on401);
  }));

  if (narvarande_spelare.length > 0 && grupper.length > 0) {
    container.appendChild(byggSlumpmetodval(narvarande_spelare, grupper, spelare, on401));
  }

  // ---- Förslag: en färgad ruta per grupp med spelarnas namn + flytta-knappar ----
  const forslagRubrik = document.createElement("h3");
  forslagRubrik.className = "historik-rubrik";
  forslagRubrik.textContent = "Förslag";
  container.appendChild(forslagRubrik);
  const forslagUnderrubrik = document.createElement("p");
  forslagUnderrubrik.className = "grupper-info-liten";
  forslagUnderrubrik.textContent = "Tryck på en cirkel bredvid en spelare för att flytta hen dit.";
  container.appendChild(forslagUnderrubrik);

  grupper.forEach(g => {
    container.appendChild(byggGruppBlock(g, grupper, narvarande_spelare, spelare, on401));
  });

  // ---- Utanför grupperna ----
  const ejTilldelade = narvarande_spelare.filter(s => !gruppindelning.has(s.id));
  if (ejTilldelade.length > 0) {
    container.appendChild(byggEjTilldelade(ejTilldelade, grupper, spelare, on401));
  }

  // ---- Godkänn-knapp ----
  // OBS: varje tilldelning ovan gäller redan direkt (inget "utkast"-läge
  // att skilja på i vår modell) - den här knappen är en tydlig
  // avslutningspunkt: den tar dig tillbaka dit du kom ifrån (Närvaro eller
  // Poäng), precis som "← Tillbaka", och bekräftar med en toast.
  const godkannKnapp = document.createElement("button");
  godkannKnapp.className = "knapp-godkann";
  godkannKnapp.textContent = "✓ Godkänn och kör igång";
  godkannKnapp.onclick = () => {
    nav.gaTillbakaFranGrupper();
    visaToast("Gruppindelningen är genomförd.");
  };
  container.appendChild(godkannKnapp);

  // OBS: gruppadministration (lägg till/ändra/ta bort grupper/färger) finns
  // INTE längre här - det görs i Inställningar → Hantera färger. Antalet
  // grupper går att ändra både här (stegaren ovan) och på Poäng-skärmen -
  // samma kontroll. Den här skärmen bara ANVÄNDER de grupper som finns.
}

function byggSlumpmetodval(narvarande_spelare, grupper, spelare, on401) {
  const wrapper = document.createElement("div");
  wrapper.className = "slump-installning";

  const rubrik = document.createElement("p");
  rubrik.className = "grupper-info-liten";
  rubrik.style.marginBottom = "6px";
  rubrik.textContent = "Slumpa grupperna:";
  wrapper.appendChild(rubrik);

  // "Positioner"/"Kategori" erbjuds bara OM nagon spelare faktiskt har det
  // ifyllt - annars ar valet meningslost (alla hamnar i samma "Okand"-hink,
  // dvs samma som ren slump). Kollas mot HELA truppen, inte bara de just nu
  // narvarande.
  const har_positioner = spelare.some(s => (s.positioner || "").trim().length > 0);
  const har_kategori = spelare.some(s => (s.kategori || "").trim().length > 0);

  // Faltet kan ha tomts sedan valet sparades - nolla da motsvarande kryss
  // (och spara), sa en gammal ikryssning inte spokar osynligt.
  if (!har_positioner && slumpaPositioner) { slumpaPositioner = false; hallIhopPositioner = false; sparaInstallning(on401); }
  if (!har_kategori && slumpaKategori) { slumpaKategori = false; hallIhopKategori = false; sparaInstallning(on401); }

  const rader = [
    { etikett: "Slump (alltid på)", last: true, ikryssad: true },
  ];
  if (har_positioner) {
    rader.push({
      etikett: "Positioner", ikryssad: slumpaPositioner, satt: v => { slumpaPositioner = v; },
      hallIhop: { ikryssad: hallIhopPositioner, satt: v => { hallIhopPositioner = v; } },
    });
  }
  if (har_kategori) {
    rader.push({
      etikett: "Kategori", ikryssad: slumpaKategori, satt: v => { slumpaKategori = v; },
      hallIhop: { ikryssad: hallIhopKategori, satt: v => { hallIhopKategori = v; } },
    });
  }

  rader.forEach(r => {
    const rad = document.createElement("label");
    rad.className = "slump-rad";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = r.ikryssad;

    // "Håll ihop istället"-kryssrutan hör till fältet ovanför - inaktiv tills
    // fältet självt är ikryssat (annars går det inte att skilja "jämna ut på
    // X" och "håll ihop på X" åt, de utesluter varandra för samma fält).
    let hallIhopBox = null;
    if (r.last) {
      box.disabled = true; // Slump gäller alltid och går inte att bocka ur.
    } else {
      box.onchange = () => {
        r.satt(box.checked);
        if (hallIhopBox) hallIhopBox.disabled = !box.checked;
        sparaInstallning(on401);
      };
    }
    rad.appendChild(box);
    rad.appendChild(document.createTextNode(" " + r.etikett));
    wrapper.appendChild(rad);

    if (r.hallIhop) {
      const hallRad = document.createElement("label");
      hallRad.className = "slump-rad slump-rad-under";
      hallIhopBox = document.createElement("input");
      hallIhopBox.type = "checkbox";
      hallIhopBox.checked = r.hallIhop.ikryssad;
      hallIhopBox.disabled = !r.ikryssad;
      hallIhopBox.onchange = () => { r.hallIhop.satt(hallIhopBox.checked); sparaInstallning(on401); };
      hallRad.appendChild(hallIhopBox);
      hallRad.appendChild(document.createTextNode(" Håll ihop istället"));
      wrapper.appendChild(hallRad);
    }
  });

  // "Ta inte med målvakter" - visas bara om någon i truppen har målvakt
  // som enda position (annars meningslöst, samma princip som ovan).
  const har_malvakter = spelare.some(arBaraMalvakt);
  if (!har_malvakter && utanMalvakter) { utanMalvakter = false; sparaInstallning(on401); }
  if (har_malvakter) {
    const rad = document.createElement("label");
    rad.className = "slump-rad";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = utanMalvakter;
    box.onchange = () => { utanMalvakter = box.checked; sparaInstallning(on401); };
    rad.appendChild(box);
    rad.appendChild(document.createTextNode(" Ta inte med målvakter"));
    wrapper.appendChild(rad);
  }

  const knappRad = document.createElement("div");
  knappRad.className = "tidtagare-knapprad";

  const slumpaKnapp = document.createElement("button");
  slumpaKnapp.className = "knapp-slumpa";
  slumpaKnapp.textContent = gruppindelning.size > 0 ? "🎲 Slumpa om" : "🎲 Slumpa";
  slumpaKnapp.onclick = () => {
    let att_fordela = narvarande_spelare;
    if (utanMalvakter) {
      att_fordela = narvarande_spelare.filter(s => !arBaraMalvakt(s));
      narvarande_spelare.filter(arBaraMalvakt).forEach(s => gruppindelning.delete(s.id));
    }
    fordelaMedMetod(att_fordela, grupper);
    rendera(spelare, grupper, on401);
  };
  knappRad.appendChild(slumpaKnapp);

  // Bara med om det faktiskt finns något att nollställa - annars bara
  // plottrigt med en knapp som inte gör något meningsfullt.
  if (gruppindelning.size > 0) {
    const nollstallKnapp = document.createElement("button");
    nollstallKnapp.className = "narvaro-knapp";
    nollstallKnapp.textContent = "↺ Nollställ";
    nollstallKnapp.title = "Ta bort alla spelare ur sina grupper (utan att avmarkera närvaro)";
    nollstallKnapp.onclick = () => {
      gruppindelning.clear();
      rendera(spelare, grupper, on401);
    };
    knappRad.appendChild(nollstallKnapp);
  }

  wrapper.appendChild(knappRad);

  return wrapper;
}

async function laddaInstallning(on401) {
  try {
    const res = await anropaMedToken("/gruppindelning/installning", {}, on401);
    if (!res.ok) return; // behåll standard (ren slump) om något går fel
    const data = await res.json();
    if (data.installning) {
      slumpaPositioner = data.installning.slumpa_positioner === true;
      slumpaKategori = data.installning.slumpa_kategori === true;
      hallIhopPositioner = data.installning.hall_ihop_positioner === true;
      hallIhopKategori = data.installning.hall_ihop_kategori === true;
      utanMalvakter = data.installning.utan_malvakter === true;
    }
  } catch (fel) {
    // Tyst - en glömd ikryssning är ingen katastrof, ren slump duger fint.
  }
}

async function sparaInstallning(on401) {
  try {
    await anropaMedToken("/gruppindelning/installning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slumpa_positioner: slumpaPositioner, slumpa_kategori: slumpaKategori,
        hall_ihop_positioner: hallIhopPositioner, hall_ihop_kategori: hallIhopKategori,
        utan_malvakter: utanMalvakter,
      }),
    }, on401);
  } catch (fel) {
    // Tyst - samma resonemang som i laddaInstallning.
  }
}

// Slår ihop position+kategori till EN sammansatt nyckel när båda ar valda
// - ger en enkel, begriplig approximation av "jamn/ihophallen pa bade
// position OCH kategori samtidigt" med samma hink-metod som anvands for
// ett enskilt falt. Ar bagge falten valda och de har OLIKA hall-ihop-val
// (t.ex. hall ihop pa position men jamna ut pa kategori) forenklar vi och
// haller ihop pa den sammansatta nyckeln - att blanda riktning per falt
// samtidigt blir annars svart att bade forklara och forsta.
function fordelaMedMetod(narvarande, grupper) {
  if (!slumpaPositioner && !slumpaKategori) {
    fordelaSlumpmassigt(narvarande, grupper);
    return;
  }

  let vardeFn;
  if (slumpaPositioner && slumpaKategori) {
    vardeFn = s => `${forstaVarde(s.positioner)} | ${forstaVarde(s.kategori)}`;
  } else if (slumpaPositioner) {
    vardeFn = s => forstaVarde(s.positioner);
  } else {
    vardeFn = s => forstaVarde(s.kategori);
  }

  const hall_ihop = (slumpaPositioner && hallIhopPositioner) || (slumpaKategori && hallIhopKategori);
  if (hall_ihop) {
    fordelaHopHallet(narvarande, grupper, vardeFn);
  } else {
    fordelaEfterFalt(narvarande, grupper, vardeFn);
  }
}

// Bygger en flytta/lägg till-cirkel för en målgrupp. Om gruppens namn
// slutar med " <nummer>" (färgen är en upprepning från en mindre
// färgpalett - se cykel-logiken i /poang/antal i workern, t.ex.
// "Orange 2") visas numret som en svag siffra i hörnet, annars skulle två
// likafärgade cirklar vara omöjliga att skilja åt.
export function byggFlyttaKnapp(malGrupp, etikett, onClick) {
  const knapp = document.createElement("button");
  knapp.className = "flytta-knapp";
  knapp.style.background = malGrupp.grupp_farg;
  const txtFarg = textFargForBg(malGrupp.grupp_farg);
  knapp.style.color = txtFarg;
  knapp.title = `${etikett} ${malGrupp.grupp_namn}`;
  knapp.textContent = "→";

  const siffra = malGrupp.grupp_namn.match(/ (\d+)$/);
  if (siffra) {
    const badge = document.createElement("span");
    badge.className = "flytta-knapp-siffra";
    badge.style.color = txtFarg;
    badge.textContent = siffra[1];
    knapp.appendChild(badge);
  }

  knapp.onclick = onClick;
  return knapp;
}

function byggGruppBlock(grupp, alla_grupper, narvarande_spelare, spelare, on401) {
  const txt = textFargForBg(grupp.grupp_farg);
  const block = document.createElement("div");
  block.className = "grupp-block";
  block.style.background = grupp.grupp_farg;
  block.style.color = txt;

  const rubrik = document.createElement("div");
  rubrik.className = "grupp-block-rubrik";
  const medlemmar = narvarande_spelare.filter(s => gruppindelning.get(s.id) === grupp.grupp_namn);
  rubrik.textContent = `${grupp.grupp_namn} (${medlemmar.length})`;
  block.appendChild(rubrik);

  const andra_grupper = alla_grupper.filter(g => g.grupp_namn !== grupp.grupp_namn);

  medlemmar.forEach(s => {
    const rad = document.createElement("div");
    rad.className = "grupp-block-rad";

    const namn = document.createElement("span");
    namn.textContent = s.namn;
    rad.appendChild(namn);

    const knappGrupp = document.createElement("span");
    knappGrupp.className = "flytta-knapp-grupp";
    andra_grupper.forEach(mal => {
      const flyttaKnapp = byggFlyttaKnapp(mal, "Flytta till", () => {
        gruppindelning.set(s.id, mal.grupp_namn);
        rendera(spelare, alla_grupper, on401);
      });
      knappGrupp.appendChild(flyttaKnapp);
    });
    knappGrupp.appendChild(byggTaUrGruppKnapp(() => {
      gruppindelning.delete(s.id);
      rendera(spelare, alla_grupper, on401);
    }));
    rad.appendChild(knappGrupp);

    block.appendChild(rad);
  });

  return block;
}

function byggEjTilldelade(ejTilldelade, grupper, spelare, on401) {
  const box = document.createElement("div");
  box.className = "ej-tilldelade-box";

  const rubrik = document.createElement("div");
  rubrik.style.fontWeight = "700";
  rubrik.textContent = `Utanför grupperna (${ejTilldelade.length})`;
  box.appendChild(rubrik);

  const beskrivning = document.createElement("p");
  beskrivning.className = "grupper-info-liten";
  beskrivning.textContent = "Närvarande men inte i någon grupp – t.ex. någon som kom sent, en målvakt "
    + "eller någon du tagit ur en grupp. Tryck på en färg för att lägga in hen.";
  box.appendChild(beskrivning);

  ejTilldelade.forEach(s => {
    const rad = document.createElement("div");
    rad.className = "grupp-block-rad ej-tilldelad-rad";
    const namn = document.createElement("span");
    namn.textContent = s.namn;
    rad.appendChild(namn);

    const knappGrupp = document.createElement("span");
    knappGrupp.className = "flytta-knapp-grupp";
    grupper.forEach(g => {
      const knapp = byggFlyttaKnapp(g, "Lägg till i", () => {
        gruppindelning.set(s.id, g.grupp_namn);
        rendera(spelare, grupper, on401);
      });
      knappGrupp.appendChild(knapp);
    });
    rad.appendChild(knappGrupp);

    box.appendChild(rad);
  });

  return box;
}

// Läses av poang.js:s "Avsluta match"-bottenblad när en match sparas, för
// att koppla spelare till rätt grupp i historiken. Bygger
// {grupp_namn: [spelar_id, ...]} från
// den lokala (osparade) gruppindelningen - returnerar bara grupper som
// faktiskt har någon tilldelad, för en kompaktare payload.
export function hamtaGruppindelningForSparning() {
  const resultat = {};
  for (const [spelar_id, grupp_namn] of gruppindelning.entries()) {
    if (!resultat[grupp_namn]) resultat[grupp_namn] = [];
    resultat[grupp_namn].push(spelar_id);
  }
  return resultat;
}

// ---- Automatisk fördelning ----
function forstaVarde(text) {
  if (!text) return "Okänd";
  const del = text.split(",")[0].trim();
  return del || "Okänd";
}

function blandaLista(lista) {
  const kopia = [...lista];
  for (let i = kopia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [kopia[i], kopia[j]] = [kopia[j], kopia[i]];
  }
  return kopia;
}

function fordelaSlumpmassigt(narvarande, grupper) {
  const blandade = blandaLista(narvarande);
  blandade.forEach((s, i) => gruppindelning.set(s.id, grupper[i % grupper.length].grupp_namn));
}

function fordelaEfterFalt(narvarande, grupper, vardeFn) {
  const hinkar = new Map();
  narvarande.forEach(s => {
    const varde = vardeFn(s);
    if (!hinkar.has(varde)) hinkar.set(varde, []);
    hinkar.get(varde).push(s);
  });

  let grupp_index = 0;
  for (const hink of hinkar.values()) {
    const blandad_hink = blandaLista(hink);
    blandad_hink.forEach(s => {
      gruppindelning.set(s.id, grupper[grupp_index % grupper.length].grupp_namn);
      grupp_index++;
    });
  }
}

// Motsatsen till fordelaEfterFalt() - HÅLLER IHOP spelare med samma värde
// (t.ex. alla målvakter) i en och samma grupp istället för att sprida ut
// dem. Största hinken placeras först, alltid i den grupp som just då har
// FÄRST spelare - håller gruppstorlekarna så jämna som möjligt GIVET att
// varje hink måste hållas hel. Ojämna gruppstorlekar är ett förväntat
// resultat av att välja det här (om t.ex. 6 av 12 spelare är målvakter och
// ska hållas ihop, blir en grupp ofrånkomligt större).
function fordelaHopHallet(narvarande, grupper, vardeFn) {
  const hinkar = new Map();
  narvarande.forEach(s => {
    const varde = vardeFn(s);
    if (!hinkar.has(varde)) hinkar.set(varde, []);
    hinkar.get(varde).push(s);
  });

  const storlek_per_grupp = grupper.map(() => 0);
  const sorterade_hinkar = [...hinkar.values()].sort((a, b) => b.length - a.length);

  sorterade_hinkar.forEach(hink => {
    let minst_index = 0;
    for (let i = 1; i < storlek_per_grupp.length; i++) {
      if (storlek_per_grupp[i] < storlek_per_grupp[minst_index]) minst_index = i;
    }
    const malGrupp = grupper[minst_index];
    hink.forEach(s => gruppindelning.set(s.id, malGrupp.grupp_namn));
    storlek_per_grupp[minst_index] += hink.length;
  });
}