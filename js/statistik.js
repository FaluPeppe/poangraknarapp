// Statistik-skärmen. Tidsperiod väljs i en dropdown (rullande senaste
// 7/30 dagarna, förra veckan/månaden, ett anpassat datumintervall, alla
// matcher, eller specifika matcher själv) och två vyer (poäng per spelare,
// poäng per grupp) - matchar Shiny-appens "Statistik"-skärm.
//
// Ingen "Visa statistik"-knapp: listan hämtas direkt när skärmen öppnas och
// uppdateras automatiskt när man byter val. Snabba klick (t.ex. bocka i
// flera matcher) buntas ihop med en kort fördröjning så det inte blir en
// störtflod av anrop.

import { anropaMedToken } from "./auth.js";
import { visaToast, formateraDatumTid } from "./ui.js";
import { formateraAgare } from "./gruppminne.js";

let vald_period = "senaste7";
let vald_visa = "spelare";
let valda_omgangar = new Set();
// Defaultintervallet för "Anpassat datumintervall" innan man ändrat något
// själv - Till = idag (Peters uttryckliga önskan), Från en vecka innan.
let anpassat_fran = tillIsoDatum(plusDagar(idagLokal(), -7));
let anpassat_till = tillIsoDatum(idagLokal());
let hamta_timer = null;

// ---- Datumhjälp för periodväljaren - alla etiketter (datumspann/
// månadsnamn) räknas ut lokalt i webbläsaren, EN gång per rendering, bara
// för visningens skull. Själva filtreringen sker på servern (worker.js:
// GET /statistik), som räknar på CURRENT_DATE i databasen - marginella
// tidszonsskillnader mellan de två spelar ingen roll för en etikett. ----
const MANADER_KORT = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const MANADER_LANGA = [
  "januari", "februari", "mars", "april", "maj", "juni",
  "juli", "augusti", "september", "oktober", "november", "december",
];

function idagLokal() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function plusDagar(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
function tillIsoDatum(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function kortDatum(d) {
  return `${d.getDate()} ${MANADER_KORT[d.getMonth()]}`;
}
// "4–10 dec" inom samma månad, annars "28 nov–4 dec".
function datumspann(fran, till) {
  if (fran.getFullYear() === till.getFullYear() && fran.getMonth() === till.getMonth()) {
    return `${fran.getDate()}–${till.getDate()} ${MANADER_KORT[till.getMonth()]}`;
  }
  return `${kortDatum(fran)}–${kortDatum(till)}`;
}
// Måndagen i samma kalendervecka som d (d.getDay(): 0 = söndag).
function mandagAvVecka(d) {
  const veckodag = d.getDay();
  return plusDagar(d, veckodag === 0 ? -6 : 1 - veckodag);
}

// Periodalternativen till dropdownen - etiketterna med datum/månadsnamn
// räknas om varje gång (dagsfärskt), så "idag" i spannen är alltid rätt.
function periodAlternativ() {
  const nu = idagLokal();
  const dennaVeckansMandag = mandagAvVecka(nu);
  const forraVeckansMandag = plusDagar(dennaVeckansMandag, -7);
  const forraVeckansSondag = plusDagar(forraVeckansMandag, 6);
  const forraManadensForsta = new Date(nu.getFullYear(), nu.getMonth() - 1, 1);
  return [
    { varde: "senaste7", etikett: `Senaste 7 dagarna (${datumspann(plusDagar(nu, -7), nu)})` },
    { varde: "forra_vecka", etikett: `Förra veckan (${datumspann(forraVeckansMandag, forraVeckansSondag)})` },
    { varde: "senaste30", etikett: `Senaste 30 dagarna (${datumspann(plusDagar(nu, -30), nu)})` },
    { varde: "forra_manad", etikett: `Förra månaden (${MANADER_LANGA[forraManadensForsta.getMonth()]})` },
    { varde: "anpassat", etikett: "Anpassat datumintervall" },
    { varde: "alla", etikett: "Alla matcher" },
    { varde: "valj", etikett: "Välj matcher själv" },
  ];
}

export async function initStatistik(on401) {
  if (hamta_timer) { clearTimeout(hamta_timer); hamta_timer = null; }

  const container = document.getElementById("statistik-container");
  container.innerHTML = '<span style="color:#888;">Laddar...</span>';

  let historikRes;
  try {
    historikRes = await anropaMedToken("/historik", {}, on401);
  } catch (fel) {
    if (fel.message !== "Utloggad") {
      visaToast("Kunde inte ansluta till servern. Kolla webbläsarens konsol (F12) för detaljer.");
      console.error(fel);
    }
    return;
  }
  if (!historikRes.ok) {
    visaToast("Kunde inte hämta historik.");
    return;
  }
  const historik = await historikRes.json();
  rendera(historik, null, on401);
  hamtaStatistik(historik, on401); // visa direkt, utan fördröjning
}

// Buntar ihop snabba ändringar till ETT anrop.
function begarStatistik(historik, on401) {
  if (hamta_timer) clearTimeout(hamta_timer);
  hamta_timer = setTimeout(() => hamtaStatistik(historik, on401), 250);
}

function rendera(historik, resultat, on401) {
  const container = document.getElementById("statistik-container");
  container.innerHTML = "";

  // ---- Tidsperiod ----
  const periodForm = document.createElement("div");
  periodForm.className = "avsluta-form";
  const periodRubrik = document.createElement("p");
  periodRubrik.style.cssText = "font-weight:700;margin:0 0 6px 0;";
  periodRubrik.textContent = "Tidsperiod";
  periodForm.appendChild(periodRubrik);

  // Dropdown istället för radioknappar - annars blir det för många rader
  // (och bara den/de relevanta extrakontrollerna visas under, se nedan).
  const periodSelect = document.createElement("select");
  periodAlternativ().forEach(p => {
    const opt = document.createElement("option");
    opt.value = p.varde;
    opt.textContent = p.etikett;
    opt.selected = vald_period === p.varde;
    periodSelect.appendChild(opt);
  });
  periodSelect.onchange = () => {
    vald_period = periodSelect.value;
    rendera(historik, resultat, on401); // visa/dölj datumfälten eller matchlistan
    begarStatistik(historik, on401);
  };
  periodForm.appendChild(periodSelect);

  if (vald_period === "anpassat") {
    const datumRad = document.createElement("div");
    datumRad.className = "statistik-datumrad";

    const franLabel = document.createElement("label");
    franLabel.textContent = "Från";
    franLabel.htmlFor = "statistik-fran-input";
    const franInput = document.createElement("input");
    franInput.type = "date";
    franInput.id = "statistik-fran-input";
    franInput.value = anpassat_fran;
    franInput.max = anpassat_till;
    franInput.onchange = () => { anpassat_fran = franInput.value; begarStatistik(historik, on401); };
    const franWrapper = document.createElement("div");
    franWrapper.append(franLabel, franInput);

    const tillLabel = document.createElement("label");
    tillLabel.textContent = "Till";
    tillLabel.htmlFor = "statistik-till-input";
    const tillInput = document.createElement("input");
    tillInput.type = "date";
    tillInput.id = "statistik-till-input";
    tillInput.value = anpassat_till;
    tillInput.min = anpassat_fran;
    tillInput.onchange = () => { anpassat_till = tillInput.value; begarStatistik(historik, on401); };
    const tillWrapper = document.createElement("div");
    tillWrapper.append(tillLabel, tillInput);

    datumRad.append(franWrapper, tillWrapper);
    periodForm.appendChild(datumRad);
  }

  if (vald_period === "valj") {
    if (historik.length === 0) {
      const tom = document.createElement("p");
      tom.className = "grupper-info-liten";
      tom.textContent = "Inga sparade matcher att välja bland än.";
      periodForm.appendChild(tom);
    } else {
      const markeraRad = document.createElement("div");
      markeraRad.className = "statistik-markera-rad";
      const markeraAlla = document.createElement("button");
      markeraAlla.type = "button";
      markeraAlla.className = "text-lank-knapp";
      markeraAlla.textContent = "Markera alla";
      markeraAlla.onclick = () => {
        historik.forEach(o => valda_omgangar.add(o.id));
        rendera(historik, resultat, on401);
        begarStatistik(historik, on401);
      };
      const avmarkeraAlla = document.createElement("button");
      avmarkeraAlla.type = "button";
      avmarkeraAlla.className = "text-lank-knapp";
      avmarkeraAlla.textContent = "Avmarkera alla";
      avmarkeraAlla.onclick = () => {
        valda_omgangar.clear();
        rendera(historik, resultat, on401);
        begarStatistik(historik, on401);
      };
      markeraRad.append(markeraAlla, avmarkeraAlla);
      periodForm.appendChild(markeraRad);

      historik.forEach(o => {
        const radRad = document.createElement("label");
        radRad.className = "radio-rad";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = valda_omgangar.has(o.id);
        cb.onchange = () => {
          if (cb.checked) valda_omgangar.add(o.id); else valda_omgangar.delete(o.id);
          begarStatistik(historik, on401);
        };
        radRad.appendChild(cb);
        radRad.appendChild(document.createTextNode(
          ` ${o.namn} (${formateraDatumTid(o.datum, o.tid)}) · ${formateraAgare(o.agare)}`
        ));
        periodForm.appendChild(radRad);
      });
    }
  }

  const visaRubrik = document.createElement("p");
  visaRubrik.style.cssText = "font-weight:700;margin:12px 0 6px 0;";
  visaRubrik.textContent = "Visa";
  periodForm.appendChild(visaRubrik);
  [
    { varde: "spelare", etikett: "Poäng per spelare" },
    { varde: "lag", etikett: "Poäng per lag" },
  ].forEach(v => {
    const radRad = document.createElement("label");
    radRad.className = "radio-rad";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "statistik-visa";
    radio.value = v.varde;
    radio.checked = vald_visa === v.varde;
    radio.onchange = () => { vald_visa = v.varde; begarStatistik(historik, on401); };
    radRad.appendChild(radio);
    radRad.appendChild(document.createTextNode(" " + v.etikett));
    periodForm.appendChild(radRad);
  });

  container.appendChild(periodForm);

  if (resultat) {
    container.appendChild(byggResultatlista(resultat));
  } else if (vald_period === "valj" && valda_omgangar.size === 0 && historik.length > 0) {
    const hint = document.createElement("p");
    hint.className = "grupper-info-liten";
    hint.style.margin = "12px 0 0 0";
    hint.textContent = "Bocka i minst en match ovan för att se statistik.";
    container.appendChild(hint);
  }
}

function byggResultatlista(rader) {
  const lista = document.createElement("div");
  lista.className = "spelar-lista";
  if (rader.length === 0) {
    const tom = document.createElement("p");
    tom.style.color = "#888";
    tom.textContent = "Ingen data för den valda perioden.";
    lista.appendChild(tom);
    return lista;
  }
  rader.forEach((r, i) => {
    const rad = document.createElement("div");
    rad.className = "spelar-rad";
    const namn = document.createElement("div");
    namn.className = "spelar-info";
    namn.textContent = `${i + 1}. ${r.namn}`;
    rad.appendChild(namn);
    const poang = document.createElement("div");
    poang.style.fontWeight = "700";
    poang.textContent = r.poang;
    rad.appendChild(poang);
    lista.appendChild(rad);
  });
  return lista;
}

async function hamtaStatistik(historik, on401) {
  if (vald_period === "valj" && valda_omgangar.size === 0) {
    rendera(historik, null, on401); // inget valt än - visa platshållartext
    return;
  }
  const params = new URLSearchParams({ period: vald_period, visa: vald_visa });
  if (vald_period === "valj") {
    params.set("omgangar", [...valda_omgangar].join(","));
  } else if (vald_period === "anpassat") {
    params.set("fran", anpassat_fran);
    params.set("till", anpassat_till);
  }
  try {
    const res = await anropaMedToken(`/statistik?${params.toString()}`, {}, on401);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Servern svarade med fel");
    rendera(historik, data.rader, on401);
  } catch (fel) {
    if (fel.message !== "Utloggad") visaToast(fel.message || "Kunde inte hämta statistik.");
  }
}
