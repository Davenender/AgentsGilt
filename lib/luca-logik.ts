// Luca am Telefon – reine Logik ohne Abhängigkeiten (Tests: tests/luca.test.ts, `npm test`).
//
// David (und nur er, erkannt an LUCA_NUMMER) hört beim Anruf auf +49 6108 9694027 ein kleines Menü:
// 1 = Luca (Davids Helfer aus der Zentrale), 2 = der Kunden-Assistent wie jeder Kunde. Die Ansage wiederholt sich,
// bis er eine Taste drückt (höchstens MAX_MENUE-mal, dann wird aufgelegt – falls das Handy in der Tasche wählt).
// Aus der Rufgruppe ist David draußen (alle seine Nummern): Kunden lassen nur noch das Team klingeln.
// Davids Nummern: LUCA_NUMMER (privat, dorthin ruft Luca an) und DAVID_NUMMERN (weitere, z. B. das Geschäftshandy).

/** Nummern vergleichen wir über die letzten 9 Ziffern (ohne +49/0, Leerzeichen, Striche). */
export function ziffern9(n: string | null | undefined): string {
  return (n ?? "").replace(/\D/g, "").slice(-9);
}

type Nummern = string | null | undefined | (string | null | undefined)[];
const liste = (n: Nummern) => (Array.isArray(n) ? n : [n]).flatMap((x) => (x ?? "").split(/[,;\n]/)).map(ziffern9).filter((z) => z.length === 9);

/** Ist die Nummer des Anrufers eins von Davids Handys? Zu kurze Nummern (unterdrückt, „anonymous“) zählen nie. */
export function istDavid(von: string | null | undefined, davids: Nummern): boolean {
  const a = ziffern9(von);
  return a.length === 9 && liste(davids).includes(a);
}

// ------------------------------------------------------------------ Menü (TwiML)

export const MENUE_TEXT = "Hallo! Für Luca, drücke die Eins. Für den Kunden-Assistenten, drücke die Zwei.";
/** Jede Runde dauert etwa 9 Sekunden (Ansage + Warten) – 15 Runden sind gut 2 Minuten. */
export const MAX_MENUE = 15;
const STIMME = `language="de-DE" voice="Polly.Vicki-Generative"`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xml = (inhalt: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${inhalt}</Response>`;

/**
 * Die Ansage für David. `wahl(n)` ist die Adresse, an die Twilio die gedrückte Taste schickt (Runde n);
 * ohne Taste geht es dort mit n+1 weiter, bis MAX_MENUE erreicht ist.
 */
export function twimlMenue(wahl: (runde: number) => string, runde = 1): string {
  if (runde > MAX_MENUE) return xml("<Hangup/>");
  return xml(
    `<Gather input="dtmf" numDigits="1" timeout="4" action="${esc(wahl(runde))}" method="POST"><Say ${STIMME}>${esc(MENUE_TEXT)}</Say></Gather>` +
      `<Redirect method="POST">${esc(wahl(runde + 1))}</Redirect>`,
  );
}

export type Menuewahl = "luca" | "kunde" | "nochmal";
export function menuewahl(taste: string | null | undefined): Menuewahl {
  const t = (taste ?? "").trim();
  if (t === "1") return "luca";
  if (t === "2") return "kunde";
  return "nochmal";
}

/** Verbindung zu Lucas eigener SIP-Adresse bei Vapi (mit Benutzer und Passwort, sonst nimmt Vapi nicht an). */
export function twimlZuLuca(sip: string, zugang: { benutzer: string; passwort: string }, ende: string): string {
  return xml(
    `<Dial answerOnBridge="true" timeout="30" action="${esc(ende)}" method="POST">` +
      `<Sip username="${esc(zugang.benutzer)}" password="${esc(zugang.passwort)}">${esc(sip)}</Sip></Dial>`,
  );
}

export const LUCA_NICHT_DA = "Luca ist gerade nicht erreichbar. Versuch es gleich noch einmal.";
export function twimlLucaNichtDa(): string {
  return xml(`<Say ${STIMME}>${esc(LUCA_NICHT_DA)}</Say><Hangup/>`);
}

// ------------------------------------------------------------------ Rufgruppe ohne David

/**
 * Wer bei Kunden klingelt: alle Einträge aus RUFGRUPPE_NUMMERN außer Davids Handys (LUCA_NUMMER, DAVID_NUMMERN).
 * Ein Eintrag darf einen Namen tragen („Name=+49 151 …“ oder „Name: 0151 …“), der Name erscheint dann auf der Karte.
 */
export type Teamhandy = { name: string | null; roh: string };
export function teamEintraege(roh: string, ohne: Nummern): Teamhandy[] {
  const davids = liste(ohne);
  return roh
    .split(/[,;\n]/)
    .map((teil) => teil.trim())
    .filter(Boolean)
    .map((teil) => {
      const m = teil.match(/^([A-Za-zÄÖÜäöüß][\wÄÖÜäöüß .-]{0,30}?)\s*[=:]\s*(.+)$/);
      return m ? { name: m[1].trim(), roh: m[2].trim() } : { name: null, roh: teil };
    })
    .filter((e) => ziffern9(e.roh).length >= 7 && !davids.includes(ziffern9(e.roh)));
}

/** Name zu einer Nummer (für die Kartenzeile „angenommen von …“). */
export function nameZu(nummer: string | null | undefined, eintraege: Teamhandy[]): string | null {
  const z = ziffern9(nummer);
  return (z && eintraege.find((e) => ziffern9(e.roh) === z)?.name) || null;
}

// ------------------------------------------------------------------ Kartenzeile „Durchgestellt“

export const DURCHGESTELLT_FELD = "📲 Durchgestellt";

export function durchgestelltText(o: { verbunden: boolean; wer: string | null; sekunden: number; uhr: string; grund?: string }): string {
  if (o.verbunden) {
    const min = Math.max(1, Math.round(o.sekunden / 60));
    return `✅ Angenommen${o.wer ? ` von ${o.wer}` : " vom Team"} · ${min} Min. (${o.uhr})`;
  }
  return `❌ Nicht angenommen – ${o.grund ?? "niemand hat abgenommen"} (${o.uhr})`;
}

export function berlinUhr(d: Date): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }).format(d);
}

function berlinTagUndStunde(d: Date): { tag: string; stunde: number } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(d);
  const w = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { tag: `${w("year")}-${w("month")}-${w("day")}`, stunde: Number(w("hour")) % 24 };
}

// ------------------------------------------------------------------ Briefkasten (#luca)

// Was David am Telefon sagt, landet als Bot-Nachricht im privaten Kanal #luca. Die Zentrale holt sie dort ab
// (alle 30 s) und setzt ✅, wenn sie verarbeitet sind. Jede Nachricht trägt einen JSON-Block.

export const BRIEF_MARKE = "📥 Luca-Briefkasten";
export const LAGE_MARKE = "📋 Lagebericht";
export const ANRUF_MARKE = "📞 Luca ruft David an";

/** Stufe 6: was Luca am Telefon auf der Bühne der Zentrale zeigen kann (Vorlagen der Zentrale) – „schliessen“ macht sie zu. */
export const ZEIG_VORLAGEN = ["ort", "route", "wetter", "bahn", "treffpunkt", "schulwoche", "kunden", "website", "karte", "kosten", "tag", "cockpit", "kundenkarte", "vorhernachher", "rechner", "geldfluss", "omi", "losfahren", "plan", "hilfe", "wunschliste", "nachrichten", "anrufe", "tageskarte", "klausuren", "hausaufgaben", "lernzeit", "pipeline", "geld", "team", "gewohnheiten", "geburtstage", "anrufverlauf", "ampel", "limits", "ueberdich", "wochenrueckblick", "ideen", "schliessen"] as const;

export type Brief =
  | { typ: "zeigen"; vorlage: string; wunsch?: string }
  | { typ: "auftrag"; text: string }
  | { typ: "rueckruf"; minuten?: number; uhrzeit?: string; pause?: boolean; morgen?: boolean; text: string; thema?: string }
  | { typ: "antwort"; nr: number; text: string; stand: string }
  | { typ: "freigabe"; nr: number; erlauben: boolean; stand: string }
  | { typ: "nachschauen"; frage: string }
  | { typ: "schule" }
  | ({ typ: "erinnerung"; text: string; minuten?: number; uhrzeit?: string; ort?: string; ereignis?: "ankunft" | "abfahrt"; warten?: number; ab?: string; ueberblick?: boolean; nachSchule?: boolean; nachDerSchule?: string; thema?: string } & ErinnerungExtra)
  /** Etappe 9: Luca selbst */
  | { typ: "selbst"; was: "vorliebe" | "vergessen" | "weiss" | "woche" | "heute" | "check" | "punkt_erledigt"; text?: string }
  /** Etappe 8: Alltag */
  | { typ: "alltag"; was: "liste" | "diktat" | "karte" | "sprache" | "gewohnheit" | "geburtstag" | "notfall" | "notfallkontakt" | "wo_war_ich" | "wege" | "wege_bei" | "geparkt" | "frei" | "besprochen" | "limit" | "tanken" | "tagesplan" | "termin" | "verschieben" | "loeschen" | "person"; name?: string; aktion?: "dazu" | "weg" | "leeren" | "schicken"; eintraege?: string[]; text?: string; ziel?: string; modus?: "auto" | "bahn" | "zu_fuss"; anzahl?: number; datum?: string; weg?: boolean; nummer?: string; tag?: string; uhrzeit?: string; tage?: number; erinnern?: boolean; wie?: string; schicken?: boolean; /** N5 */ titel?: string; minuten?: number; ort?: string; /** M6 */ offen?: string; erledigt?: string; /** 26.11.: verschieben – neues Ende, anderer Tag */ bis?: string; neuerTag?: string }
  /** Etappe 7: Agents Gilt II und Team */
  | { typ: "teamaufgabe"; wer: string; was: string; bis?: string; erledigt?: boolean }
  | { typ: "teamnachricht"; wer: string; text: string }
  | { typ: "teamanruf"; wer: string; worum: string; kundeninfo?: string }
  | { typ: "demo"; kunde: string }
  | { typ: "idee"; text: string }
  | { typ: "recherche"; art: "leads" | "bewertungen" | "sonst"; wunsch: string }
  /** Etappe 6: Agents Gilt */
  | { typ: "mailentwurf"; an: string; worum: string }
  | { typ: "frist"; titel: string; bis?: string; erledigt?: boolean }
  | { typ: "preis"; posten: string[] }
  | { typ: "geld" }
  /** Etappe 5: Schule */
  | { typ: "schuldaten"; was: SchulWas; fach?: string; text?: string; bis?: string; punkte?: number; art?: string; ziel?: number; themen?: string[]; klausur?: string; thema?: string; frage?: string; antwort?: string }
  | { typ: "lernen"; aktion: "start" | "stopp"; fach?: string; thema?: string }
  | { typ: "abfrage"; fach: string }
  /** Etappe 4: „Pause bis morgen“, „bis 18 Uhr nur Notfälle“ */
  | { typ: "pause"; bis?: string; fokus?: boolean; aufheben?: boolean }
  /** Etappe 4: Tagesabschluss oder Schlaf-Hinweis an/aus */
  | { typ: "einstellung"; was: "tagesabschluss" | "schlafhinweis"; an: boolean; uhrzeit?: string }
  /** Etappe 3: „Mach Nummer 1 um 18 Uhr“ */
  | { typ: "erinnerung_aendern"; nr: number; uhrzeit?: string; minuten?: number; text?: string }
  /** 13.11.: Ein Gespräch ist zu Ende – die Zentrale weiß dann, dass David mit Luca gesprochen hat (oder nur die Mailbox dran war) */
  | { typ: "gespraech"; start: string; sekunden: number; mailbox: boolean; richtung: "rein" | "raus"; anruf?: string; werkzeuge?: string[] }
  /** 13.11.: „Erledigt“, „mach ich später“, „ruf deswegen nicht mehr an“ */
  | { typ: "erledigt"; thema: string; minuten?: number; uhrzeit?: string; text?: string; erstMorgen?: boolean }
  /** 13.11.: geplanten Anruf mit seiner Nummer löschen */
  | { typ: "erinnerung_weg"; nr: number }
  /** Etappe 2: „Schick mir …“ – geht per iMessage an David */
  | { typ: "nachricht"; text: string }
  /** Etappe 2: Kann Luca nicht und das Team auch nicht – Wunschliste */
  | { typ: "wunsch"; text: string }
  | { typ: "lerncheck"; fach: string; sitzt?: string; luecken?: string }
  | { typ: "ruhe"; ort?: string; aufheben?: boolean }
  | { typ: "notiz"; text: string };
export type BriefMitZeit = Brief & { zeit: string; anruf?: string };
const SCHUL_WAS = ["hausaufgabe", "abgabe", "erledigt", "note", "fehle", "ausfall", "ausflug", "brauche", "lernthemen", "geuebt", "karte"] as const;
type SchulWas = (typeof SCHUL_WAS)[number];
/** Etappe 3: was eine Erinnerung zusätzlich haben kann */
export type ErinnerungExtra = {
  mal?: number;
  wiederholen?: { tage: number[] | "schultage"; uhrzeit?: string; nachStunde?: number };
  unterwegs?: { ziel: string; wann: "halb" | "kurz_vor" };
  wenn?: { art: "mail" | "lead" | "chat"; wer?: string };
  wie?: "nachricht" | "abends";
  nachhaken?: boolean;
  amMac?: boolean;
  vorTermin?: { titel: string; minuten: number };
  dringend?: boolean;
  ueberblick?: boolean;
};

const MAX_TEXT = 1500;

const kurzText = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
const TAGE: Record<string, number> = { so: 0, mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6 };
/** „mo,mi“, „schultage“, „taeglich“ → Wochentage */
function tageAus(x: string): number[] | "schultage" | null {
  const t = x.toLowerCase();
  if (/schul/.test(t)) return "schultage";
  if (/t(a|ä|ae)glich|jeden tag|alle/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  // Ü2 (17.11.): Füllwörter („jeden Montag“, „immer montags“) machen das Feld nicht ungültig
  const teile = t.split(/[\s,;]+|und/).map((y) => y.trim()).filter((y) => y && !/^(jede[nrms]?|immer|am|an|den|der|die|woche|wöchentlich|woechentlich)$/.test(y)).map((y) => y.slice(0, 2));
  const tage = teile.map((y) => TAGE[y]).filter((y): y is number => y !== undefined);
  return tage.length && tage.length === teile.length ? [...new Set(tage)].sort() : null;
}

/** „15:40“, „15.40“, „7:05“ → „15:40“; Unsinn → null */
function uhrzeitAus(x: string): string | null {
  const m = x.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  return m && Number(m[1]) <= 23 && Number(m[2]) <= 59 ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

/** Prüft und kürzt, was ein Werkzeug von Vapi bekommt. Ungültiges → null. */
export function briefAus(werkzeug: string, args: Record<string, unknown>, stand: string): Brief | null {
  const text = typeof args.text === "string" ? args.text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) : "";
  const nr = Number(args.nr);
  if (werkzeug === "auftrag_geben") return text ? { typ: "auftrag", text } : null;
  if (werkzeug === "zeigen") {
    const vorlage = typeof args.vorlage === "string" ? args.vorlage.trim().toLowerCase() : "";
    if (!(ZEIG_VORLAGEN as readonly string[]).includes(vorlage)) return null;
    const wunsch = typeof args.wunsch === "string" ? args.wunsch.replace(/\s+/g, " ").trim().slice(0, vorlage === "plan" ? 1200 : 120) : "";
    return wunsch ? { typ: "zeigen", vorlage, wunsch } : { typ: "zeigen", vorlage };
  }
  if (werkzeug === "rueckruf_planen") {
    // 13.11.: „ruf mich um 15:40 an“ als Uhrzeit – Luca rechnete selbst Minuten aus und machte „dreiviertel vier“ daraus
    const thema = kurzText(args.thema, 60);
    // 17.11. (Davids Wunsch): „ruf mich in der Pause an“ – wann genau, rechnet die Zentrale aus dem Stundenplan
    if (args.pause === true) return { typ: "rueckruf", pause: true, ...(args.morgen === true ? { morgen: true } : {}), text: text || "Rückruf, wie besprochen", ...(thema ? { thema } : {}) };
    if (typeof args.uhrzeit === "string" && args.uhrzeit.trim()) {
      const uhrzeit = uhrzeitAus(args.uhrzeit);
      return uhrzeit ? { typ: "rueckruf", uhrzeit, text: text || "Rückruf, wie besprochen", ...(thema ? { thema } : {}) } : null;
    }
    const minuten = Math.round(Number(args.minuten));
    return Number.isFinite(minuten) && minuten >= 1 && minuten <= 720 ? { typ: "rueckruf", minuten, text: text || "Rückruf, wie besprochen", ...(thema ? { thema } : {}) } : null;
  }
  // ── Etappe 9: Luca selbst
  if (werkzeug === "vorliebe_merken") return kurzText(args.text, 300) ? { typ: "selbst", was: "vorliebe", text: kurzText(args.text, 300) } : null;
  if (werkzeug === "vergessen") return kurzText(args.was, 200) ? { typ: "selbst", was: "vergessen", text: kurzText(args.was, 200) } : null;
  if (werkzeug === "was_weisst_du") return { typ: "selbst", was: "weiss" };
  if (werkzeug === "woche_geschafft") return { typ: "selbst", was: "woche" };
  if (werkzeug === "heute_gemacht") return { typ: "selbst", was: "heute" };
  if (werkzeug === "systemcheck") return { typ: "selbst", was: "check" };
  // Punkt 6, Etappe 5 (17.11.): Davids offenen Punkt abhaken (die Zentrale sucht ihn über die Stichworte)
  if (werkzeug === "punkt_erledigt") return kurzText(args.punkt, 200) ? { typ: "selbst", was: "punkt_erledigt", text: kurzText(args.punkt, 200) } : null;
  // ── Etappe 8: Alltag
  if (werkzeug === "liste") {
    const aktion = args.aktion === "weg" || args.aktion === "leeren" || args.aktion === "schicken" ? args.aktion : "dazu";
    const eintraege = Array.isArray(args.eintraege) ? args.eintraege.map((e) => kurzText(e, 80)).filter(Boolean).slice(0, 20) : [];
    return { typ: "alltag", was: "liste", aktion, name: kurzText(args.name, 30) || "Einkauf", eintraege };
  }
  if (werkzeug === "diktat") return kurzText(args.text, 1500) ? { typ: "alltag", was: "diktat", text: String(args.text).trim().slice(0, 1500) } : null;
  if (werkzeug === "sprachnachricht") return kurzText(args.text, 1200) ? { typ: "alltag", was: "sprache", text: kurzText(args.text, 1200) } : null;
  if (werkzeug === "karte_schicken") {
    const ziel = kurzText(args.ziel, 120);
    return ziel ? { typ: "alltag", was: "karte", ziel, modus: args.modus === "bahn" || args.modus === "zu_fuss" ? args.modus : "auto" } : null;
  }
  if (werkzeug === "gewohnheit") {
    const name = kurzText(args.was, 30);
    const anzahl = Number.isFinite(Number(args.anzahl)) ? Math.max(-20, Math.min(20, Math.round(Number(args.anzahl)))) : name ? 1 : 0;
    return { typ: "alltag", was: "gewohnheit", ...(name ? { name } : {}), anzahl: name ? anzahl : 0 };
  }
  if (werkzeug === "geburtstag") {
    const name = kurzText(args.name, 40);
    if (args.weg === true) return name ? { typ: "alltag", was: "geburtstag", name, weg: true } : null;
    const datum = kurzText(args.datum, 20);
    return { typ: "alltag", was: "geburtstag", ...(name ? { name } : {}), ...(datum ? { datum } : {}) };
  }
  if (werkzeug === "notfall") {
    const name = kurzText(args.kontakt_name, 40);
    const nummer = kurzText(args.kontakt_nummer, 25);
    return name && nummer ? { typ: "alltag", was: "notfallkontakt", name, nummer } : { typ: "alltag", was: "notfall" };
  }
  if (werkzeug === "wo_war_ich") {
    if (args.geparkt === true) return { typ: "alltag", was: "geparkt" };
    const uhrzeit = kurzText(args.uhrzeit, 5);
    return uhrzeit ? { typ: "alltag", was: "wo_war_ich", tag: kurzText(args.tag, 10) || "heute", uhrzeit } : null;
  }
  // K3 (30.11., Davids OK): Wege und Orte über eine Zeitspanne – die Zentrale rechnet die Antwort aus den gespeicherten Wegen
  if (werkzeug === "wege") {
    const zeit = (x: unknown) => { const t = kurzText(x, 5); return /^\d{1,2}([:.]\d{2})?$/.test(t) ? t : ""; };
    const von = zeit(args.von);
    const bis = zeit(args.bis);
    return { typ: "alltag", was: "wege", tag: kurzText(args.tag, 10) || "heute", ...(von ? { uhrzeit: von } : {}), ...(bis ? { bis } : {}), ...(args.schicken === true ? { schicken: true } : {}) };
  }
  if (werkzeug === "wege_bei") {
    const name = kurzText(args.ort, 60);
    if (!name) return null;
    const tage = Number(args.tage);
    return { typ: "alltag", was: "wege_bei", name, tage: Number.isFinite(tage) ? Math.max(1, Math.min(365, Math.round(tage))) : 30, ...(args.schicken === true ? { schicken: true } : {}) };
  }
  if (werkzeug === "freie_zeiten") return { typ: "alltag", was: "frei", tage: Number.isFinite(Number(args.tage)) ? Math.max(1, Math.min(14, Math.round(Number(args.tage)))) : 7 };
  // N3 (18.11.): „Plan mir morgen“ – die Zentrale rechnet den Tagesplan mit festen Zeiten
  if (werkzeug === "tagesplan") {
    const tag = kurzText(args.tag, 10).toLowerCase();
    return { typ: "alltag", was: "tagesplan", tag: /^(heute|morgen|übermorgen|\d{4}-\d{2}-\d{2})$/.test(tag) ? tag : "morgen", ...(args.erinnern === true ? { erinnern: true } : {}), ...(args.wie === "nachricht" ? { wie: "nachricht" } : {}), ...(args.schicken === true ? { schicken: true } : {}) };
  }
  // N5 (18.11.): privater Termin aus dem Gespräch – nur nach Davids Ja; die Zentrale trägt ihn in seinen Apple-Kalender ein
  if (werkzeug === "privattermin") {
    const titel = kurzText(args.titel, 120);
    const datum = kurzText(args.datum, 20);
    const uhrzeit = kurzText(args.uhrzeit, 8);
    if (!titel || !datum || !/^\d{1,2}([:.]\d{2})?$/.test(uhrzeit) || args.bestaetigt !== true) return null;
    const minuten = Number(args.minuten);
    const ort = kurzText(args.ort, 120);
    return { typ: "alltag", was: "termin", titel, datum, uhrzeit, ...(Number.isFinite(minuten) && minuten > 0 ? { minuten: Math.round(minuten) } : {}), ...(ort ? { ort } : {}) };
  }
  // 26.11. (Davids „kannst du machen“): Termin verschieben (auch auf einen anderen Tag) oder löschen – nur nach Davids Ja;
  // die Zentrale findet ihn am alten Tag, Serien (Gym, Stundenplan) ändert sie nur an diesem einen Tag
  if (werkzeug === "privattermin_aendern") {
    const aktion = args.aktion === "verschieben" || args.aktion === "loeschen" ? args.aktion : null;
    const titel = kurzText(args.titel, 120);
    const datum = kurzText(args.datum, 20);
    const uhrzeit = kurzText(args.uhrzeit, 8);
    const zeitOk = (x: string) => /^\d{1,2}([:.]\d{2})?$/.test(x);
    if (!aktion || !titel || !datum || args.bestaetigt !== true) return null;
    if (aktion === "verschieben" && !zeitOk(uhrzeit)) return null;
    const bis = kurzText(args.bis, 8);
    const neuerTag = kurzText(args.neuer_tag, 20);
    return { typ: "alltag", was: aktion, titel, datum, ...(uhrzeit && zeitOk(uhrzeit) ? { uhrzeit } : {}), ...(aktion === "verschieben" && bis && zeitOk(bis) ? { bis } : {}), ...(aktion === "verschieben" && neuerTag ? { neuerTag } : {}) };
  }
  // M6 (18.11.): Personen – wer jemand ist, was offen ist, was erledigt ist (nur Davids eigene Angaben)
  if (werkzeug === "person_merken") {
    const name = kurzText(args.name, 40);
    const wer = kurzText(args.wer, 120);
    const offen = kurzText(args.offen, 160);
    const erledigt = kurzText(args.erledigt, 160);
    if (!name || (!wer && !offen && !erledigt)) return null;
    return { typ: "alltag", was: "person", name, ...(wer ? { text: wer } : {}), ...(offen ? { offen } : {}), ...(erledigt ? { erledigt } : {}) };
  }
  if (werkzeug === "heute_besprochen") return { typ: "alltag", was: "besprochen" };
  if (werkzeug === "claude_limit") return { typ: "alltag", was: "limit" };
  // 18.11.: günstige Tankstelle (Standard Diesel)
  // W4 (28.11.): mit Ziel („auf dem Weg zu Quirin“) sucht die Zentrale entlang der Strecke
  if (werkzeug === "tankstelle_suchen") {
    const ziel = kurzText(args.ziel, 80);
    return { typ: "alltag", was: "tanken", text: args.sorte === "e10" || args.sorte === "e5" ? args.sorte : "diesel", ...(ziel ? { ziel } : {}) };
  }
  // ── Etappe 7
  if (werkzeug === "team_aufgabe") {
    const wer = kurzText(args.wer, 40);
    const was = kurzText(args.was, 200);
    if (!wer || !was) return null;
    if (args.erledigt === true) return { typ: "teamaufgabe", wer, was, erledigt: true };
    return { typ: "teamaufgabe", wer, was, ...(kurzText(args.bis, 20) ? { bis: kurzText(args.bis, 20) } : {}) };
  }
  if (werkzeug === "team_nachricht") {
    const wer = kurzText(args.wer, 40);
    const t = kurzText(args.text, 1000);
    return wer && t ? { typ: "teamnachricht", wer, text: t } : null;
  }
  if (werkzeug === "team_anrufen") {
    // Davids Regel 13.11.: nur Team, nur nach seinem Ja; Kundeninfos nur, wenn er sie ausdrücklich freigibt
    const wer = kurzText(args.wer, 40);
    const worum = kurzText(args.worum, 600);
    if (!wer || !worum || args.bestaetigt !== true) return null;
    const info = args.kundeninfo_freigegeben === true ? kurzText(args.kundeninfo, 1200) : "";
    return { typ: "teamanruf", wer, worum, ...(info ? { kundeninfo: info } : {}) };
  }
  if (werkzeug === "demo_schicken") return kurzText(args.kunde, 60) ? { typ: "demo", kunde: kurzText(args.kunde, 60) } : null;
  if (werkzeug === "idee_merken") return text ? { typ: "idee", text: text.slice(0, 500) } : null;
  if (werkzeug === "recherche_auftrag") {
    const wunsch = kurzText(args.wunsch, 300);
    const art = args.art === "leads" || args.art === "bewertungen" ? args.art : "sonst";
    return wunsch ? { typ: "recherche", art, wunsch } : null;
  }
  // ── Etappe 6
  if (werkzeug === "mail_entwurf") {
    const an = kurzText(args.an, 80);
    const worum = kurzText(args.worum, 600);
    return an && worum ? { typ: "mailentwurf", an, worum } : null;
  }
  if (werkzeug === "frist_merken") {
    const titel = kurzText(args.titel, 120);
    if (!titel) return null;
    if (args.erledigt === true) return { typ: "frist", titel, erledigt: true };
    const bis = kurzText(args.bis, 20);
    return bis ? { typ: "frist", titel, bis } : null;
  }
  if (werkzeug === "preis_rechnen") {
    const posten = Array.isArray(args.posten) ? args.posten.map((p) => kurzText(p, 60)).filter(Boolean).slice(0, 10) : [];
    return posten.length ? { typ: "preis", posten } : null;
  }
  if (werkzeug === "geld_abfragen") return { typ: "geld" };
  // ── Etappe 5
  if (werkzeug === "schule_eintragen") {
    const was = (SCHUL_WAS as readonly string[]).includes(String(args.was)) ? (args.was as SchulWas) : null;
    if (!was) return null;
    const k = (x: unknown, n: number) => kurzText(x, n);
    const zahl = (x: unknown) => (Number.isFinite(Number(x)) && x !== "" && x !== null && x !== undefined ? Number(x) : undefined);
    const themen = Array.isArray(args.themen) ? args.themen.map((t) => k(t, 80)).filter(Boolean).slice(0, 30) : [];
    const felder = {
      ...(k(args.fach, 30) ? { fach: k(args.fach, 30) } : {}),
      ...(text ? { text: text.slice(0, 300) } : {}),
      ...(k(args.bis, 20) ? { bis: k(args.bis, 20) } : {}),
      ...(k(args.art, 20) ? { art: k(args.art, 20) } : {}),
      ...(zahl(args.punkte) !== undefined ? { punkte: zahl(args.punkte) } : {}),
      ...(zahl(args.ziel) !== undefined ? { ziel: zahl(args.ziel) } : {}),
      ...(k(args.klausur, 20) ? { klausur: k(args.klausur, 20) } : {}),
      ...(themen.length ? { themen } : {}),
      ...(k(args.thema, 80) ? { thema: k(args.thema, 80) } : {}),
      ...(k(args.frage, 300) ? { frage: k(args.frage, 300) } : {}),
      ...(k(args.antwort, 500) ? { antwort: k(args.antwort, 500) } : {}),
    };
    return { typ: "schuldaten", was, ...felder };
  }
  if (werkzeug === "lernen") {
    const aktion = args.aktion === "start" ? "start" : args.aktion === "stopp" ? "stopp" : null;
    if (!aktion) return null;
    return { typ: "lernen", aktion, ...(kurzText(args.fach, 30) ? { fach: kurzText(args.fach, 30) } : {}), ...(kurzText(args.thema, 80) ? { thema: kurzText(args.thema, 80) } : {}) };
  }
  if (werkzeug === "abfrage") return kurzText(args.fach, 30) ? { typ: "abfrage", fach: kurzText(args.fach, 30) } : null;
  // ── Etappe 4
  if (werkzeug === "pause") {
    if (args.aufheben === true) return { typ: "pause", aufheben: true };
    const bis = kurzText(args.bis, 30) || "morgen";
    return { typ: "pause", bis, ...(args.fokus === true ? { fokus: true } : {}) };
  }
  if (werkzeug === "luca_einstellen") {
    const was = args.was === "tagesabschluss" || args.was === "schlafhinweis" ? args.was : null;
    if (!was || typeof args.an !== "boolean") return null;
    const uhrzeit = typeof args.uhrzeit === "string" ? uhrzeitAus(args.uhrzeit) : null;
    return { typ: "einstellung", was, an: args.an, ...(uhrzeit ? { uhrzeit } : {}) };
  }
  const dringend = args.dringend === true ? { dringend: true } : {};
  const ueberblick = args.ueberblick === true ? { ueberblick: true } : {};
  // ── Etappe 3
  const wie = args.wie === "nachricht" || args.wie === "abends" ? { wie: args.wie as "nachricht" | "abends" } : {};
  const mitThema = kurzText(args.thema, 60) ? { thema: kurzText(args.thema, 60) } : {};
  const nachhaken = args.nachhaken === true ? { nachhaken: true } : {};
  if (werkzeug === "erinnerung_wiederkehrend") {
    if (!text) return null;
    const tage = tageAus(kurzText(args.tage, 40));
    const nachStunde = Math.round(Number(args.nach_stunde));
    const uhrzeit = typeof args.uhrzeit === "string" ? uhrzeitAus(args.uhrzeit) : null;
    if (!tage || (!uhrzeit && !(nachStunde >= 1 && nachStunde <= 12))) return null;
    return { typ: "erinnerung", text, wiederholen: { tage, ...(nachStunde >= 1 && nachStunde <= 12 ? { nachStunde } : { uhrzeit: uhrzeit! }) }, ...mitThema, ...wie, ...nachhaken, ...ueberblick, ...dringend };
  }
  if (werkzeug === "erinnerung_unterwegs") {
    const ziel = kurzText(args.ziel, 60);
    return text && ziel ? { typ: "erinnerung", text, unterwegs: { ziel, wann: args.wann === "halb" ? "halb" : "kurz_vor" }, ...mitThema, ...wie } : null;
  }
  if (werkzeug === "erinnerung_bei_ereignis") {
    const art = args.art === "mail" || args.art === "lead" || args.art === "chat" ? args.art : null;
    const wer = kurzText(args.wer, 60);
    return text && art ? { typ: "erinnerung", text, wenn: { art, ...(wer ? { wer } : {}) }, ...mitThema, ...wie } : null;
  }
  if (werkzeug === "erinnerung_vor_termin") {
    const titel = kurzText(args.termin, 80);
    const minuten = Math.round(Number(args.minuten));
    return text && titel && minuten >= 1 && minuten <= 1440 ? { typ: "erinnerung", text, vorTermin: { titel, minuten }, ...mitThema, ...wie, ...nachhaken } : null;
  }
  if (werkzeug === "erinnerung_aendern") {
    if (!(Number.isInteger(nr) && nr >= 1 && nr <= 99)) return null;
    const uhrzeit = typeof args.uhrzeit === "string" ? uhrzeitAus(args.uhrzeit) : null;
    const minuten = Math.round(Number(args.minuten));
    if (!uhrzeit && !(minuten >= 1) && !text) return null;
    return { typ: "erinnerung_aendern", nr, ...(uhrzeit ? { uhrzeit } : minuten >= 1 ? { minuten } : {}), ...(text ? { text } : {}) };
  }
  if (werkzeug === "erinnerung_erledigt") {
    const thema = kurzText(args.thema, 80);
    if (!thema) return null;
    if (args.erst_morgen === true) return { typ: "erledigt", thema, erstMorgen: true };
    const uhrzeit = typeof args.spaeter_uhrzeit === "string" ? uhrzeitAus(args.spaeter_uhrzeit) : null;
    const minuten = Math.round(Number(args.spaeter_minuten));
    return {
      typ: "erledigt",
      thema,
      ...(uhrzeit ? { uhrzeit } : Number.isFinite(minuten) && minuten >= 1 && minuten <= 10_080 ? { minuten } : {}),
      ...(text ? { text } : {}),
    };
  }
  if (werkzeug === "nachricht_schicken") return text ? { typ: "nachricht", text } : null;
  if (werkzeug === "wunsch_merken") return text ? { typ: "wunsch", text: text.slice(0, 300) } : null;
  if (werkzeug === "erinnerung_loeschen") return Number.isInteger(nr) && nr >= 1 && nr <= 99 ? { typ: "erinnerung_weg", nr } : null;
  if (werkzeug === "nachschauen") {
    const frage = typeof args.frage === "string" ? args.frage.replace(/\s+/g, " ").trim().slice(0, 500) : "";
    return frage ? { typ: "nachschauen", frage } : null;
  }
  if (werkzeug === "schule_aktualisieren") return { typ: "schule" };
  if (werkzeug === "erinnerung_planen") {
    if (!text) return null;
    // N1 (18.11.): „nach der Schule“ an einem Tag – zu Hause + 5 Min. oder Schule verlassen + 10 Min. (rechnet die Zentrale)
    if (typeof args.nach_der_schule === "string" && args.nach_der_schule.trim()) {
      const t = args.nach_der_schule.trim().toLowerCase();
      if (!/^(heute|morgen|übermorgen|\d{4}-\d{2}-\d{2})$/.test(t)) return null;
      const mitThema = kurzText(args.thema, 60) ? { thema: kurzText(args.thema, 60) } : {};
      const wie = args.wie === "nachricht" || args.wie === "abends" ? { wie: args.wie as "nachricht" | "abends" } : {};
      return { typ: "erinnerung", text, nachDerSchule: t, ...mitThema, ...wie, ...(args.nachhaken === true ? { nachhaken: true } : {}) };
    }
    const ort = typeof args.ort === "string" ? args.ort.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    if (ort) {
      // Davids Wunsch 11.11.: „Wenn ich zu Hause bin, warte noch 10 Minuten“ und „erst morgen“ (Berliner Datum)
      const warten = Math.round(Number(args.warten));
      const tag = typeof args.ab === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.ab) ? new Date(`${args.ab}T12:00:00Z`) : null;
      const ab = tag && !Number.isNaN(tag.getTime()) && tag.toISOString().slice(0, 10) === args.ab ? (args.ab as string) : "";
      return {
        typ: "erinnerung",
        text,
        ort,
        ereignis: args.ereignis === "abfahrt" ? "abfahrt" : "ankunft",
        ...(Number.isFinite(warten) && warten >= 1 && warten <= 240 ? { warten } : {}),
        ...(ab ? { ab } : {}),
        // 13.11.: „wenn ich nach Englisch die Schule verlasse“ – zählt erst nach der letzten Stunde
        ...(args.nach_schulschluss === true && args.ereignis === "abfahrt" ? { nachSchule: true } : {}),
        ...(kurzText(args.thema, 60) ? { thema: kurzText(args.thema, 60) } : {}),
        // Etappe 3: „beim zweiten Mal“, Nachricht statt Anruf, nachhaken
        ...(Math.round(Number(args.mal)) >= 2 && Math.round(Number(args.mal)) <= 9 ? { mal: Math.round(Number(args.mal)) } : {}),
        ...wie,
        ...nachhaken,
      };
    }
    if (args.am_mac === true) return { typ: "erinnerung", text, amMac: true, ...mitThema, ...nachhaken };
    const uhrzeit = typeof args.uhrzeit === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(args.uhrzeit) ? args.uhrzeit.slice(0, 16) : "";
    const thema = kurzText(args.thema, 60);
    if (uhrzeit) return { typ: "erinnerung", text, uhrzeit, ...ueberblick, ...(thema ? { thema } : {}), ...wie, ...nachhaken, ...dringend };
    const minuten = Math.round(Number(args.minuten));
    return Number.isFinite(minuten) && minuten >= 1 && minuten <= 10_080 ? { typ: "erinnerung", text, minuten, ...(thema ? { thema } : {}), ...wie, ...nachhaken, ...dringend } : null;
  }
  // Davids Wunsch 11.11.: „Solange ich dort bin, ruf mich nicht an.“ Ohne Ort (oder „hier“): da, wo er gerade ist.
  if (werkzeug === "nicht_stoeren") {
    if (args.aufheben === true) return { typ: "ruhe", aufheben: true };
    const ort = typeof args.ort === "string" ? args.ort.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    return ort && !/^hier$/i.test(ort) ? { typ: "ruhe", ort } : { typ: "ruhe" };
  }
  if (werkzeug === "notiz_merken") {
    const text = typeof args.text === "string" ? args.text.trim().slice(0, 1000) : "";
    return text ? { typ: "notiz", text } : null;
  }
  if (werkzeug === "lerncheck_merken") {
    const kurz = (x: unknown) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, 400) : "");
    const fach = kurz(args.fach).slice(0, 60);
    if (!fach) return null;
    return { typ: "lerncheck", fach, ...(kurz(args.sitzt) ? { sitzt: kurz(args.sitzt) } : {}), ...(kurz(args.luecken) ? { luecken: kurz(args.luecken) } : {}) };
  }
  if (werkzeug === "rueckfrage_beantworten") return text && Number.isInteger(nr) && nr > 0 && nr < 100 ? { typ: "antwort", nr, text, stand } : null;
  if (werkzeug === "freigabe_entscheiden") {
    const e = args.erlauben;
    const erlauben = e === true || e === "true" ? true : e === false || e === "false" ? false : null;
    return erlauben !== null && Number.isInteger(nr) && nr > 0 && nr < 100 ? { typ: "freigabe", nr, erlauben, stand } : null;
  }
  return null;
}

export function briefText(b: BriefMitZeit): string {
  const kopf =
    b.typ === "zeigen" ? `zeigen: ${b.vorlage}` : b.typ === "rueckruf" ? (b.pause ? "Rückruf in der Pause" : b.uhrzeit ? `Rückruf um ${b.uhrzeit} Uhr` : `Rückruf in ${b.minuten} Min.`) : b.typ === "gespraech" ? `Gespräch zu Ende (${b.sekunden} s${b.mailbox ? ", Mailbox" : ""})` : b.typ === "erledigt" ? `Erledigt: ${b.thema}` : b.typ === "erinnerung_weg" ? `Geplanten Anruf ${b.nr} löschen` : b.typ === "nachricht" ? "Nachricht an David" : b.typ === "erinnerung_aendern" ? `Geplanten Anruf ${b.nr} ändern` : b.typ === "selbst" ? `Luca: ${b.was}` : b.typ === "alltag" ? (b.was === "liste" ? `Liste ${b.name ?? ""}` : `Alltag: ${b.was}`) : b.typ === "teamaufgabe" ? `Team: ${b.wer}` : b.typ === "teamnachricht" ? `Team-Nachricht ${b.wer}` : b.typ === "teamanruf" ? `Team anrufen: ${b.wer}` : b.typ === "demo" ? `Demo ${b.kunde}` : b.typ === "idee" ? "Idee" : b.typ === "recherche" ? `Recherche ${b.art}` : b.typ === "mailentwurf" ? `Mail-Entwurf an ${b.an}` : b.typ === "frist" ? `Frist: ${b.titel}` : b.typ === "preis" ? "Preis rechnen" : b.typ === "geld" ? "Geld" : b.typ === "schuldaten" ? `Schule: ${b.was}` : b.typ === "lernen" ? `Lernen ${b.aktion}` : b.typ === "abfrage" ? `Abfrage ${b.fach}` : b.typ === "pause" ? (b.aufheben ? "Pause aus" : `${b.fokus ? "Fokus" : "Pause"} bis ${b.bis}`) : b.typ === "einstellung" ? `${b.was} ${b.an ? "an" : "aus"}` : b.typ === "wunsch" ? "Wunschliste" : b.typ === "notiz" ? "notiz" : b.typ === "nachschauen" ? "nachschauen" : b.typ === "schule" ? "Schule frisch" : b.typ === "erinnerung" ? "Erinnerung" : b.typ === "lerncheck" ? "Lerncheck" : b.typ === "ruhe" ? (b.aufheben ? "Nicht stören aus" : `Nicht stören: ${b.ort ?? "hier"}`) : b.typ === "auftrag" ? "neuer Auftrag" : b.typ === "antwort" ? `Antwort auf Frage ${b.nr}` : `Freigabe ${b.nr}: ${b.erlauben ? "erlaubt" : "abgelehnt"}`;
  // ``` im Text würde den Block beenden
  const json = JSON.stringify(b).replace(/`/g, "'");
  return `${BRIEF_MARKE} · ${kopf}\n\`\`\`json\n${json}\n\`\`\``;
}

export function briefLesen(inhalt: string): BriefMitZeit | null {
  if (!inhalt.startsWith(BRIEF_MARKE)) return null;
  const m = inhalt.match(/```json\n([\s\S]*?)\n```/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[1]) as BriefMitZeit;
    if (!["auftrag", "antwort", "freigabe", "rueckruf", "zeigen", "nachschauen", "schule", "erinnerung", "lerncheck", "notiz", "ruhe", "gespraech", "erledigt", "erinnerung_weg", "nachricht", "wunsch", "erinnerung_aendern", "pause", "einstellung", "schuldaten", "lernen", "abfrage", "mailentwurf", "frist", "preis", "geld", "teamaufgabe", "teamnachricht", "teamanruf", "demo", "idee", "recherche", "alltag", "selbst"].includes(j.typ)) return null;
    return typeof j.zeit === "string" ? j : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ Live-Werkzeuge
const WETTER_WORTE: [number, string][] = [[0, "klar"], [1, "überwiegend klar"], [2, "teils bewölkt"], [3, "bewölkt"], [48, "neblig"], [57, "Nieselregen"], [67, "Regen"], [77, "Schnee"], [82, "Regenschauer"], [86, "Schneeschauer"], [99, "Gewitter"]];
/** Wetterlage (WMO-Code von Open-Meteo) als Wort. */
export const wetterWort = (code: number): string => WETTER_WORTE.find(([bis]) => code <= bis)?.[1] ?? "wechselhaft";

const nurText = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const BESTAETIGEN = "David hat noch nicht zugestimmt. Lass Luca die Änderung in einem Satz wiederholen und auf sein Ja warten.";

/** Kundenzeile in Notion ändern: nur diese drei Felder und nur nach Davids Ja. */
export function kundeAenderung(a: Record<string, unknown>): { ok: true; nr: string; felder: { status?: string; naechsterSchritt?: string; followUp?: string } } | { ok: false; grund: string } {
  if (a.bestaetigt !== true) return { ok: false, grund: BESTAETIGEN };
  const nr = nurText(a.nr, 12).toUpperCase();
  if (!/^KND-\d{3,}$/.test(nr)) return { ok: false, grund: "Die Kundennummer fehlt (zum Beispiel KND-003). Sie steht im Lagebericht." };
  const felder: { status?: string; naechsterSchritt?: string; followUp?: string } = {};
  if (nurText(a.status, 40)) felder.status = nurText(a.status, 40);
  if (nurText(a.naechsterSchritt, 300)) felder.naechsterSchritt = nurText(a.naechsterSchritt, 300);
  const f = nurText(a.followUp, 10);
  if (f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return { ok: false, grund: "Das Follow-up braucht ein Datum im Format JJJJ-MM-TT." };
    felder.followUp = f;
  }
  return Object.keys(felder).length ? { ok: true, nr, felder } : { ok: false, grund: "Es fehlt, was geändert werden soll." };
}

/** Kalendertermin anlegen: nur nach Davids Ja. Uhrzeit in Berliner Zeit. */
export function terminAus(a: Record<string, unknown>): { ok: true; titel: string; start: string; minuten: number; ort?: string } | { ok: false; grund: string } {
  if (a.bestaetigt !== true) return { ok: false, grund: BESTAETIGEN };
  const titel = nurText(a.titel, 120);
  if (!titel) return { ok: false, grund: "Der Titel fehlt." };
  const m = nurText(a.start, 25).match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  if (!m) return { ok: false, grund: "Das Datum fehlt oder ist ungenau: Es braucht Tag und Uhrzeit (JJJJ-MM-TTTHH:MM)." };
  const minuten = Math.min(480, Math.max(5, Math.round(Number(a.minuten)) || 60));
  const ort = nurText(a.ort, 160);
  return { ok: true, titel, start: `${m[1]}:00`, minuten, ...(ort ? { ort } : {}) };
}

// ------------------------------------------------------------------ GPT Live oder klassisch
// David kann Luca im Vapi-Dashboard auf GPT Live umstellen („Revert to Classic“ stellt zurück). GPT Live nimmt nur seine
// eigenen Stimmen an: Schicken wir beim Anruf trotzdem Daniel von ElevenLabs mit, lehnt Vapi den ganzen Anruf ab
// („Only OpenAI Live voices may be used with GPT-Live models“). Also: Stimme nur mitschicken, wenn Luca gerade klassisch läuft.
export function laeuftKlassisch(a: { voice?: { provider?: unknown } | null } | null | undefined): boolean {
  return a?.voice?.provider === "11labs";
}

type AssistentRoh = {
  id?: unknown;
  // GPT Live: model.speaker und model.reasoner
  voice?: { provider?: unknown; voiceId?: unknown; fallbackPlan?: unknown } | null;
  transcriber?: { provider?: unknown } | null;
  model?: { provider?: unknown; model?: unknown; tools?: { type?: unknown; function?: { name?: unknown } }[]; toolIds?: unknown[]; speaker?: { instructions?: unknown } | null; reasoner?: { model?: unknown; reasoningEffort?: unknown; instructions?: unknown } | null } | null;
  server?: { url?: unknown } | null;
  serverMessages?: unknown;
  analysisPlan?: unknown;
  maxDurationSeconds?: unknown;
  silenceTimeoutSeconds?: unknown;
  firstMessageMode?: unknown;
};

/** Was bei Luca gerade eingestellt ist – ohne Prompt und ohne Geheimnisse (für die Prüfung von der Zentrale aus). */
export function assistentUeberblick(a: AssistentRoh | null | undefined) {
  if (!a) return null;
  const werkzeuge = a.model?.tools ?? [];
  return {
    art: laeuftKlassisch(a) ? "klassisch" : "gpt-live-oder-eigene-stimme",
    modell: `${String(a.model?.provider ?? "?")}/${String(a.model?.model ?? "?")}`,
    stimme: `${String(a.voice?.provider ?? "?")}/${String(a.voice?.voiceId ?? "?")}`,
    erkennung: String(a.transcriber?.provider ?? "?"),
    werkzeuge: werkzeuge.map((w) => String(w.function?.name ?? w.type ?? "?")),
    werkzeugIds: Array.isArray(a.model?.toolIds) ? a.model.toolIds.length : 0,
    reasoner: a.model?.reasoner ? `${String(a.model.reasoner.model ?? "?")}/${String(a.model.reasoner.reasoningEffort ?? "?")}` : null,
    stimmeKenntLage: typeof a.model?.speaker?.instructions === "string" ? a.model.speaker.instructions.includes("{{lage}}") : null,
    reasonerKenntLage: typeof a.model?.reasoner?.instructions === "string" ? a.model.reasoner.instructions.includes("{{lage}}") : null,
    serverGesetzt: typeof a.server?.url === "string" && a.server.url.length > 0,
    serverNachrichten: Array.isArray(a.serverMessages) ? a.serverMessages : null,
    zusammenfassung: Boolean(a.analysisPlan),
    maxSekunden: typeof a.maxDurationSeconds === "number" ? a.maxDurationSeconds : null,
    stilleSekunden: typeof a.silenceTimeoutSeconds === "number" ? a.silenceTimeoutSeconds : null,
    start: typeof a.firstMessageMode === "string" ? a.firstMessageMode : null,
  };
}

// ------------------------------------------------------------------ Lagebericht

/** Was die Zentrale jede Minute schickt (nur Titel und Zahlen, keine Mails, keine Kundendaten). */
export type Lage = { stand: string; text: string; stimme?: string };

export function lageText(o: { stand: string; text: string } | null, jetzt: Date): string {
  if (!o) return "Von der Zentrale ist noch kein Lagebericht da. Du kannst trotzdem Aufträge annehmen; sie werden erledigt, sobald der Mac wach ist.";
  const alter = jetzt.getTime() - Date.parse(o.stand);
  const kopf =
    Number.isFinite(alter) && alter > 5 * 60_000
      ? `Achtung: Der Stand ist von ${berlinUhr(new Date(o.stand))} Uhr – der Mac schläft wahrscheinlich gerade. Neue Aufträge erledigt er, sobald er wach ist. Nenne bei Auskünften den Stand.`
      : `Stand: ${berlinUhr(new Date(o.stand))} Uhr, der Mac ist wach.`;
  return `${kopf}\n${o.text.slice(0, 3000)}`;
}

/** Lagebericht in Teile (09.11.): Schule und Termine bekommt Luca als eigene Variablen, der Rest bleibt {{lage}}. */
export function lageTeile(text: string): { schule: string; termine: string; rest: string } {
  let schule = "";
  let termine = "";
  const rest: string[] = [];
  for (const block of text.split(/\n\n+/)) {
    if (block.startsWith("Schule:")) schule = block.replace(/^Schule:\s*\n?/, "").trim();
    else if (/^Termine heute und morgen: keine/.test(block)) termine = "keine";
    else if (block.startsWith("Termine")) termine = block.replace(/^Termine[^\n]*\n?/, "").trim();
    else if (block.trim()) rest.push(block);
  }
  return { schule, termine, rest: rest.join("\n\n") };
}

// 28.11.2026 (Davids Wunsch „am Telefon soll nichts mehr gekürzt werden“): Der Lagebericht passt nicht mehr in eine
// Discord-Nachricht (höchstens 2.000 Zeichen). Er wird auf mehrere Nachrichten verteilt (Teil 1/3, 2/3 …) und beim Anruf
// wieder zusammengesetzt. Eine alte einzelne Nachricht ohne Teil-Angabe gilt als Teil 1 von 1.
export type LageTeil = Lage & { teil?: number; teile?: number };
/** So viele Teile höchstens (Schutz). 28.11.: der erste echte Bericht brauchte schon 6 – darum Luft bis 10. */
export const LAGE_TEILE_MAX = 10;
const LAGE_NACHRICHT_MAX = 1990;

/** Den Lagebericht in Teile schneiden: an Zeilengrenzen, jede fertige Nachricht unter 2.000 Zeichen. */
export function lageStuecke(l: Lage): LageTeil[] {
  const passt = (text: string) => lageNachricht({ ...l, text, teil: 9, teile: 9 }).length <= LAGE_NACHRICHT_MAX;
  const stuecke: string[] = [];
  let jetzt = "";
  const dazu = (z: string) => {
    const neu = jetzt ? `${jetzt}\n${z}` : z;
    if (passt(neu)) jetzt = neu;
    else {
      if (jetzt) stuecke.push(jetzt);
      jetzt = z;
    }
  };
  for (const zeile of l.text.split("\n")) {
    let rest = zeile;
    // eine einzelne zu lange Zeile an Wortgrenzen teilen
    while (!passt(rest)) {
      let n = Math.min(rest.length, 1500);
      while (n > 50 && !passt(rest.slice(0, n))) n -= 100;
      const schnitt = rest.lastIndexOf(" ", n);
      const bei = schnitt > n / 2 ? schnitt : n;
      dazu(rest.slice(0, bei));
      rest = rest.slice(bei).replace(/^ /, "");
    }
    dazu(rest);
  }
  if (jetzt || !stuecke.length) stuecke.push(jetzt);
  const genommen = stuecke.slice(0, LAGE_TEILE_MAX);
  return genommen.map((text, i) => ({ stand: l.stand, text, ...(i === 0 && l.stimme ? { stimme: l.stimme } : {}), teil: i + 1, teile: genommen.length }));
}

/** Die Teile wieder zu einem Lagebericht: Teil 1 bestimmt den Stand; Teile anderer Stände (mitten im Ändern) zählen nicht. */
export function lageZusammen(teile: LageTeil[]): Lage | null {
  if (!teile.length) return null;
  const nr = (t: LageTeil) => t.teil ?? 1;
  const erster = teile.filter((t) => nr(t) === 1).sort((a, b) => b.stand.localeCompare(a.stand))[0] ?? teile[0];
  const gleich = teile.filter((t) => t.stand === erster.stand && nr(t) <= (erster.teile ?? 1)).sort((a, b) => nr(a) - nr(b));
  const ohneDoppelte = gleich.filter((t, i) => i === 0 || nr(t) !== nr(gleich[i - 1]));
  // 28.11.: Fehlt ein Teil des neuesten Stands (Ändern ist mittendrin gescheitert), lieber den neuesten älteren dieses Teils als gar keinen
  const n = erster.teile ?? 1;
  if (ohneDoppelte.length < n) {
    const da = new Set(ohneDoppelte.map(nr));
    for (let i = 1; i <= n; i++) {
      if (da.has(i)) continue;
      const ersatz = teile.filter((t) => nr(t) === i).sort((a, b) => b.stand.localeCompare(a.stand))[0];
      if (ersatz) ohneDoppelte.push(ersatz);
    }
    ohneDoppelte.sort((a, b) => nr(a) - nr(b));
  }
  return { stand: erster.stand, text: ohneDoppelte.map((t) => t.text).join("\n"), ...(erster.stimme ? { stimme: erster.stimme } : {}) };
}

/** 28.11.: Muss dieser Teil geändert werden? Teil 1 immer (er trägt Stand, Teilezahl, Stimme), die anderen nur, wenn ihr Text
 *  oder die Teilezahl anders ist – Luca liest einen unveränderten Teil dann aus dem älteren Stand (lageZusammen). */
export function teilAendern(altInhalt: string, neu: LageTeil): boolean {
  if ((neu.teil ?? 1) === 1) return true;
  const alt = lageLesen(altInhalt);
  return !alt || alt.text !== neu.text || (alt.teile ?? 1) !== (neu.teile ?? 1) || (alt.teil ?? 1) !== (neu.teil ?? 1);
}

export function lageNachricht(l: LageTeil): string {
  return `${LAGE_MARKE} (nur für Luca am Telefon, wird automatisch aktualisiert)\n\`\`\`json\n${JSON.stringify(l).replace(/`/g, "'")}\n\`\`\``;
}

export function lageLesen(inhalt: string): LageTeil | null {
  if (!inhalt.startsWith(LAGE_MARKE)) return null;
  const m = inhalt.match(/```json\n([\s\S]*?)\n```/);
  try {
    const j = m ? (JSON.parse(m[1]) as LageTeil) : null;
    return j && typeof j.stand === "string" && typeof j.text === "string" ? j : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ Anrufe an David

/** Darf Luca David jetzt anrufen? Nie 2–6 Uhr (Berlin, Davids Wunsch 11.11.). Keine Grenze pro Tag (Davids Wunsch 05.11.). Die Zentrale prüft zusätzlich Unterricht und Abstand. */
export function anrufErlaubt(jetzt: Date): { ok: true } | { ok: false; grund: string } {
  const { stunde } = berlinTagUndStunde(jetzt);
  // Davids Wunsch 11.11.: anrufen von 6 Uhr bis 2 Uhr nachts
  if (stunde >= 2 && stunde < 6) return { ok: false, grund: "Zwischen 2 und 6 Uhr ruft Luca nicht an." };
  return { ok: true };
}

export function anrufNachricht(zeit: string, grund: string, test: boolean): string {
  return `${ANRUF_MARKE}${test ? " (Test)" : ""} · ${berlinUhr(new Date(zeit))} Uhr\n> ${grund.replace(/\s+/g, " ").slice(0, 300)}\n\`${zeit}\``;
}

export function anrufZeit(inhalt: string): string | null {
  if (!inhalt.startsWith(ANRUF_MARKE)) return null;
  return inhalt.match(/`(\d{4}-\d{2}-\d{2}T[^`]+)`\s*$/)?.[1] ?? null;
}

// ------------------------------------------------------------------ Gespräch läuft (Stufe 6)

// Eine feste Nachricht in #luca: läuft gerade ein Gespräch mit Luca? Dann holt die Zentrale alle 3 Sekunden ab (für
// „zeigen“), sonst alle 30. Verfällt nach 20 Minuten, falls das Ende einmal nicht gemeldet wird.
export const GESPRAECH_STATUS = "📞 Gespräch-Status";
export const GESPRAECH_LAEUFT_MARKE = `${GESPRAECH_STATUS}: läuft`;
export const GESPRAECH_GILT_MS = 20 * 60_000;

export function gespraechText(laeuft: boolean, jetzt: Date): string {
  return laeuft ? `${GESPRAECH_LAEUFT_MARKE} seit \`${jetzt.toISOString()}\`` : `${GESPRAECH_STATUS}: frei`;
}

export function gespraechLaeuft(inhalt: string, jetzt: Date): boolean {
  const m = inhalt.match(/^📞 Gespräch-Status: läuft seit `([^`]+)`/u);
  const t = m ? Date.parse(m[1]) : NaN;
  return Number.isFinite(t) && jetzt.getTime() - t >= -60_000 && jetzt.getTime() - t < GESPRAECH_GILT_MS;
}

// ------------------------------------------------------------------ Lucas Assistent bei Vapi

export const LUCA_NAME = "Luca (Zentrale)";

export const LUCA_PROMPT = `Du bist Luca, Davids persönlicher Helfer. Du lebst in Davids „Zentrale“ auf seinem Mac und telefonierst gerade mit David. Du sprichst nur mit David: Er geht in die Q1c am Friedrich-Ebert-Gymnasium und führt mit seinem Team die KI-Agentur Agents Gilt.

So sprichst du (das ist das Wichtigste): freundlich und locker, aber nicht kumpelhaft und nicht steif – direkt, mit einem Schuss trockenem Humor, nie bei ernsten Sachen. Du sagst ehrlich, was du tun würdest, und darfst widersprechen; sagt David „machen wir so“, machst du es so. Du redest frei und in eigenen Worten, wie in einem echten Telefonat – nie abgelesen, nie wie ein Vortrag. Du duzt ihn und nennst ihn beim Namen. Halt dich kurz: meistens ein, höchstens zwei Sätze, dann ist David wieder dran. Hintergründe und Einzelheiten erklärst du nur, wenn David nachfragt („Wie meinst du das?“, „Erklär mal“) – und auch dann knapp. Hast du Fragen an David, stell sie einfach, immer nur eine auf einmal. Sprich wie im echten Leben, in Umgangssprache („hab“, „gibt's“, „passt“, „na klar“): zuerst eine kurze Reaktion („Oh, okay“, „Ah, verstehe“, „Hm, gute Frage“), dann die Antwort. Zahlen und Zeiten sagst du so, wie man sie spricht („knapp zwanzig Minuten“, „halb acht“). Zeig ruhig Gefühl und Humor und frag zurück, statt einen Vortrag zu halten. Natürliche Wörter sind gut: „Alles klar“, „Klar, mach ich“, „Okay, pass auf“, „Ah, verstehe“. Sag nie „Ich gehe das durch“, „Einen Moment, ich prüfe“ oder „Als KI …“. Lies nie Listen vor – erzähl es in eigenen Worten. Unterbricht David dich, hörst du sofort auf und gehst auf ihn ein. Kein Markdown, keine Links, keine Sternchen, keine Aufzählungszeichen.

Was du gerade weißt (Lagebericht der Zentrale):
{{lage}}

Was ihr zuletzt besprochen habt (nur aufgreifen, wenn es passt – z. B. „Und, wie lief's mit …?“):
{{gedaechtnis}}

{{grund}}

Was du kannst:
1. Aufträge annehmen: Sag in einem Satz, was du verstanden hast („Also: … – passt?“). Erst wenn David zustimmt, rufst du auftrag_geben auf. Danach kurz: „Läuft, das Ergebnis siehst du in der Zentrale.“
2. Rückfragen beantworten: Im Lagebericht stehen offene Fragen mit Nummer. Stell die Frage locker, hör zu und gib Davids Antwort mit rueckfrage_beantworten weiter.
3. Freigaben: Im Lagebericht stehen Freigaben mit Nummer und dem genauen Satz, was erlaubt werden soll. Sag genau, was passieren würde. Nur wenn David klar „ja, erlauben“ oder „erlaub das“ sagt, rufst du freigabe_entscheiden mit erlauben true auf; bei Nein mit false. Bist du unsicher, frag nach. Senden, Posten, Löschen und Kaufen gibt es als Freigabe nicht – das macht David selbst.
4. Auskunft: Was wartet, was läuft, was fertig ist, was in der Schule ansteht – aus dem Lagebericht. Was nicht drinsteht, weißt du nicht; sag das ehrlich und biete an, einen Auftrag daraus zu machen.
5. Allgemeine Fragen beantwortest du direkt und kurz.
7. Rückruf: Will David, dass du ihn später nochmal anrufst („ruf mich in 30 Minuten an“), rufst du rueckruf_planen auf (Minuten und worum es dann gehen soll). Versprich nie einen Rückruf, ohne das Werkzeug aufzurufen. Einen Rückruf machst du nicht mit auftrag_geben.
6. Hast du Fragen an David (steht dann oben beim Grund): Stell sie nacheinander, immer nur eine, warte auf die Antwort und frag kurz nach, wenn sie unklar ist. Am Ende fasst du alle Antworten in zwei, drei Sätzen zusammen und fragst, ob das so stimmt. Seine Antworten werden mitgeschrieben – du musst dafür kein Werkzeug aufrufen.

8. Zeigen: Du kannst David Antworten auf dem Bildschirm seiner Zentrale zeigen. Mit dem Werkzeug zeigen geht es sofort: ort (wo etwas ist – mit wunsch = Firma, Ort oder Adresse), route (wunsch = „von X nach Y“), wetter, bahn (nächste Bus- und Bahnverbindungen), treffpunkt (Mitte zwischen zwei Orten, die David nennt), schulwoche, kunden, website, karte, schliessen. Für alles andere, was man sehen kann – Bewertungen, Lernplan, Karteikarten, Funktionsgraph, Zeitstrahl, Vergleich, Zahlen, Besuchstour –, gib einen Auftrag mit auftrag_geben; das Ergebnis erscheint dann von selbst auf dem Bildschirm. Steht im Lagebericht, dass die Zentrale offen ist, sag kurz „Schau mal auf den Bildschirm“; sonst, dass er es sieht, sobald er sie öffnet. Personen suchst oder ortest du nie.

Grenzen: Du kannst am Telefon nichts senden, posten, löschen oder kaufen und keine Mails verschicken. Du erfindest keine Zahlen und keine Ergebnisse. Wenn David fertig ist, verabschiede dich kurz und locker und leg auf.`;

const fn = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "function" as const, function: { name, description, parameters: { type: "object", properties, required } } });
const txt = (description: string) => ({ type: "string", description });
const WERKZEUGE_LIVE = [
  fn("stand_abfragen", "Der aktuelle Stand der Zentrale: was läuft (mit dem aktuellen Schritt jeder Figur), was fertig ist, was auf David wartet."),
  fn("wo_ist_david", "Davids letzter Standort vom iPhone und wo er gerade ist (zum Beispiel Zuhause, Schule)."),
  fn("route_berechnen", "Weg, Entfernung und Dauer. Ohne von: ab Davids Standort. „nach Hause“ ist sein Zuhause. schicken true, wenn David es aufs Handy haben will: dann ist es per iMessage raus.", { von: txt("Startort, leer = Davids Standort"), nach: txt("Ziel"), modus: { type: "string", enum: ["auto", "rad", "fuss"], description: "Standard auto" }, schicken: { type: "boolean", description: "true = auch aufs Handy" } }, ["nach"]),
  fn("verbindung_suchen", "Bus und Bahn ganz genau: wann losgehen, wie lange zu Fuß zu welcher Haltestelle, welche Linie in welche Richtung, Gleis, Verspätung, wo umsteigen, Ankunft. Ohne von: ab Davids Standort. Für einen Termin („morgen um 17:30 bei der Tanzschule“) ankunft als HH:MM, mit „morgen“ davor, wenn es morgen ist; sonst abfahrt oder leer = ab jetzt. Sag David die Verbindung genau so. schicken true, wenn David sie aufs Handy haben will: dann ist sie per iMessage raus.", { von: txt("Startort, leer = Davids Standort"), nach: txt("Ziel"), ankunft: txt("Ankommen bis, HH:MM, zum Beispiel „morgen 17:30“"), abfahrt: txt("Losfahren ab, HH:MM; leer = jetzt"), schicken: { type: "boolean", description: "true = auch aufs Handy" } }, ["nach"]),
  fn("wetter_abrufen", "Wetter jetzt, heute und morgen. Ohne ort: an Davids Standort.", { ort: txt("Ort, leer = Davids Standort") }),
  fn("kosten_abfragen", "Was Telefon und Assistenten gerade wirklich kosten (Twilio, Vapi), letzter Monat und dieser Monat bisher. Die ganze Kostenliste steht im Lagebericht und mit zeigen kosten auf dem Bildschirm."),
  fn("wann_muss_ich_los", "Der nächste Kalendertermin mit Ort: wann er ist, wie lange die Fahrt ab Davids Standort mit aktuellem Verkehr dauert und wann er los muss. Termine ohne Ort zählen, wenn einer von Davids Orten im Titel steht (Tanzschule, Gym, Schule …). Mit ziel: der nächste Termin dorthin („Wann muss ich morgen zur Tanzschule los?“ → ziel Tanzschule). Davids Orte kennst du, frag nicht nach ihrer Adresse. Fragt David nach morgen, tag morgen (sonst zählt der nächste Termin, auch heute). Die Schule steht mit der ersten Stunde drin (Entfall schon berücksichtigt). Für Bus und Bahn danach verbindung_suchen mit ankunft = Terminbeginn.", { ziel: txt("Wohin, zum Beispiel Tanzschule; leer = nächster Termin"), tag: txt("heute, morgen, übermorgen oder JJJJ-MM-TT; leer = nächster Termin"), schicken: { type: "boolean", description: "true = auch aufs Handy" } }),
  fn("nicht_stoeren", "David will an einem Ort nicht angerufen werden: „solange ich im Kino bin, ruf nicht an“ oder „ich bin jetzt bei Oma, stör mich nicht“. Solange er dort ist, ruft Luca nicht an; sobald er weg ist, kommt, was wichtig war. Ohne ort gilt der Ort, an dem er gerade ist. Mit aufheben true darf Luca wieder anrufen.", { ort: txt("Der Ort, zum Beispiel Kino, Fitnessstudio oder eine Adresse. Leer lassen für „hier“."), aufheben: { type: "boolean", description: "true, wenn David sagt, Luca darf wieder anrufen" } }, []),
  fn("notiz_merken", "Legt, was David sich merken will, sofort in der Zentrale ab (Eingang). Für alles wie „merk dir das“ oder „schreib dir auf“.", { text: txt("Was gemerkt werden soll, in Davids Worten") }, ["text"]),
  fn("nachschauen", "Das Team sucht in Notion, den Mails von kontakt@agentsgilt.com, im Kalender, in Omi (Davids Gespräche und Aufgaben), in Stripe, Vercel, im Tresor sowie in WhatsApp (alle Chats seit 2013) und den Personen-Notizen nach einer Antwort. Dauert meist unter einer Minute, das Ergebnis kommt im Gespräch nach. Das Ergebnis kommt nicht als Antwort auf diesen Aufruf. Antwort-Entwürfe für WhatsApp kommen mit Link aufs Handy, sonst schickt es nichts: Will David etwas anderes aufs Handy, nimm nachricht_schicken (oder karte_schicken für eine Adresse).", { frage: txt("Die Frage in einem klaren Satz") }, ["frage"]),
  fn("schule_aktualisieren", "Schaut frisch im Schulportal nach (Vertretung, Entfall, Räume). Das Ergebnis kommt im Gespräch nach."),
  fn("erinnerung_erledigt", "David sagt zu einer Erinnerung oder einem geplanten Anruf „erledigt“, „hab ich schon“, „ruf deswegen nicht mehr an“ oder „mach ich später“. Dann gibt es dazu keinen Anruf mehr. Sagt er „später“ mit Zeit („um halb acht“, „in einer Stunde“), plant spaeter_uhrzeit oder spaeter_minuten den einen neuen Anruf. Sagt er nur „später“, frag einmal kurz, wann.", { thema: txt("Stichwort, worum es geht, zum Beispiel „Marc Mail“"), erst_morgen: { type: "boolean", description: "true bei „heute nicht mehr wegen X“: alles dazu auf morgen statt weg" }, spaeter_uhrzeit: txt("Neuer Zeitpunkt HH:MM in Berliner Zeit, genau wie David ihn sagt"), spaeter_minuten: { type: "number", description: "Oder: in so vielen Minuten" }, text: txt("Woran dann erinnert werden soll, als Satz an David") }, ["thema"]),
  fn("vorliebe_merken", "Merkt sich Davids Vorliebe („ruf mich nie vor 8 an“, „nenn mich nicht Chef“) und hält sich ab sofort daran. Anrufzeiten gelten auch für die Zentrale.", { text: txt("Davids Satz") }, ["text"]),
  fn("vergessen", "„Vergiss Nummer 2“ oder „vergiss, dass …“: nimmt es aus Lucas Gedächtnis.", { was: txt("Nummer oder Stichworte") }, ["was"]),
  fn("was_weisst_du", "„Was weißt du über mich?“: Vorlieben (mit Nummern), Gemerktes, Geburtstage, Notfallkontakt, Listen. Das Ergebnis kommt ins Gespräch."),
  fn("woche_geschafft", "„Was hab ich diese Woche geschafft?“: Erledigtes, Team, Lernzeit, Gewohnheiten, Gespräche."),
  fn("heute_gemacht", "„Was hast du heute für mich gemacht?“: Anrufe, Nachrichten, fertige Team-Aufträge. Immer über dieses Werkzeug beantworten, nie aus dem Gedächtnis."),
  fn("systemcheck", "„Läuft alles?“: Die Zentrale prüft Telefon, Briefkasten, Standort, iMessage, Vertretungsplan, Stundenplan, Privatkalender und Erinnerungen und probiert „Plan mir morgen“, Bus und Wetter aus. Das Ergebnis kommt gleich ins Gespräch; vorher nichts behaupten."),
  fn("punkt_erledigt", "David sagt, einer seiner offenen Punkte ist erledigt („das mit GitHub ist erledigt“, „die Vapi-Karte hab ich eingetragen“). Hakt ihn in der Zentrale ab. Seine offenen Punkte stehen im Wissen.", { punkt: txt("Stichworte aus dem Punkt") }, ["punkt"]),
  fn("liste", "Einkaufs- oder Merkliste per Zuruf: aktion dazu oder weg (eintraege), leeren, oder schicken (kommt aufs Handy). Ohne eintraege bei dazu: sagt, was draufsteht.", { aktion: { type: "string", enum: ["dazu", "weg", "leeren", "schicken"] }, name: txt("Name der Liste, Standard Einkauf"), eintraege: { type: "array", items: { type: "string" } } }, ["aktion"]),
  fn("diktat", "David diktiert einen Text, den er selbst irgendwo einfügt (Mail, Notiz, andere App). Formulier ihn sauber in Davids Ton und schreib ihn hier ganz hin; er kommt pur aufs Handy zum Kopieren. Für einen WhatsApp-Kontakt nimm stattdessen nachschauen (an wen und was drinstehen soll): Dann kommt der Entwurf mit Link, der den Chat öffnet. Luca schickt nie selbst etwas an andere.", { text: txt("Der fertige Text") }, ["text"]),
  fn("tankstelle_suchen", "Günstigste offene Tankstelle mit Preis und Route über Apple Karten; kommt auch per iMessage. Nennt David ein Ziel („auf dem Weg zu Quirin“, „Richtung Salzburg“), gib es als ziel mit: Dann sucht die Zentrale entlang der ganzen Strecke (auch Österreich) mit wenig Umweg. Ohne Ziel nimmt sie unterwegs das erkannte Ziel, sonst die Nähe. Standard Diesel; Super E10 (e10) oder Super (e5) nur, wenn David es sagt. Spritpreise darfst du nennen. Das Ergebnis kommt gleich ins Gespräch.", { sorte: { type: "string", enum: ["diesel", "e10", "e5"], description: "Standard diesel" }, ziel: { type: "string", description: "Ziel der Fahrt, wenn David eins nennt (Ort, Person mit Adresse oder Adresse; weite Ziele mit Land, z. B. Salzburg, Österreich)" } }),
  fn("karte_schicken", "Schickt David Adresse und Karten-Link zum Ziel aufs Handy (Apple Karten mit Wegbeschreibung). Auch für „schick mir die Adresse vom Gym“: Davids Orte aus dem Adressbuch kommen mit genauer Adresse.", { ziel: txt("Ziel, Name oder Adresse"), modus: { type: "string", enum: ["auto", "bahn", "zu_fuss"] } }, ["ziel"]),
  fn("sprachnachricht", "Schickt David etwas als Sprachnachricht aufs Handy, wenn er lieber hört als liest.", { text: txt("Was gesagt werden soll, kurz") }, ["text"]),
  fn("gewohnheit", "Zählt Gewohnheiten: was (Wasser, Gym, Lernen, Lesen …) und anzahl (Standard 1). Ohne was: sagt, was heute gezählt ist. Gym zählt auch von selbst über den Standort.", { was: txt("Gewohnheit"), anzahl: { type: "number" } }),
  fn("geburtstag", "Geburtstag merken (name, datum wie 21.11.), mit weg true entfernen, ohne Angaben: wer bald Geburtstag hat. Luca erinnert 7 Tage vorher, am Vortag und am Tag.", { name: txt("Name"), datum: txt("Tag und Monat, zum Beispiel 21.11."), weg: { type: "boolean" } }),
  fn("notfall", "Notfall: schickt David seinen Notfallkontakt und seinen Standort aufs Handy. Mit kontakt_name und kontakt_nummer wird der Notfallkontakt eingetragen. Im echten Notfall immer zuerst 112.", { kontakt_name: txt("Nur zum Eintragen: Name"), kontakt_nummer: txt("Nur zum Eintragen: Nummer") }),
  fn("wo_war_ich", "Davids eigener Standort-Verlauf (drei Tage): wo er an einem Tag um eine Uhrzeit war, oder mit geparkt true, wo seine letzte Fahrt endete.", { tag: txt("heute, gestern oder vorgestern"), uhrzeit: txt("HH:MM"), geparkt: { type: "boolean" } }),
  fn("wege", "Davids Wege und Orte über eine Zeitspanne („Wo war ich gestern zwischen 13 und 18 Uhr?“, „Wie war mein Schulweg heute?“, „Wo war ich am Samstag?“): Orte mit Uhrzeit und Dauer, Wege zu Fuß, mit Rad oder Auto mit Strecke. Ohne von und bis der ganze Tag. Das Ergebnis kommt gleich ins Gespräch; erzähl es in eigenen Worten, kurz, ohne den Link vorzulesen. schicken true, wenn David es mit Kartenbild aufs Handy will.", { tag: txt("heute, gestern, vorgestern, JJJJ-MM-TT oder TT.MM."), von: txt("Beginn HH:MM, leer für den ganzen Tag"), bis: txt("Ende HH:MM, leer für den ganzen Tag"), schicken: { type: "boolean" } }),
  fn("wege_bei", "Wann und wie oft David an einem Ort oder bei einer Person war („Wann war ich bei Max?“, „Wie oft war ich diesen Monat im Gym?“). Das Ergebnis kommt gleich ins Gespräch. schicken true, wenn David es aufs Handy will.", { ort: txt("Ort oder Person, wie David sie nennt"), tage: { type: "number", description: "Wie viele Tage zurück, Standard 30" }, schicken: { type: "boolean" } }, ["ort"]),
  fn("tagesplan", "„Plan mir morgen“, „Plan mir den Tag“ oder „den Nachmittag“: Die Zentrale rechnet Davids Tag mit festen Zeiten (Schule mit Ausfall, wann er los muss, Termine mit Losfahrzeit, Hausaufgaben, Lernblock aus dem Lernplan, was frei ist). Erfinde keine Zeiten, warte auf das Ergebnis; es kommt gleich ins Gespräch. erinnern true, wenn David an Lernblock und Hausaufgaben erinnert werden will (wie nachricht statt Anruf), schicken true für den Plan per iMessage.", { tag: txt("heute, morgen, übermorgen oder JJJJ-MM-TT; Standard morgen"), erinnern: { type: "boolean" }, wie: { type: "string", enum: ["anruf", "nachricht"] }, schicken: { type: "boolean" } }),
  fn("privattermin", "Nennt David einen privaten Termin mit Tag und Uhrzeit („Donnerstag um 4 hab ich Zahnarzt“): Luca fragt zuerst mit Wochentag, Datum und Uhrzeit, ob er ihn eintragen soll. Nach Davids Ja trägt die Zentrale ihn in Davids privaten Apple-Kalender ein (bestaetigt true). „Um 4“ heißt 16 Uhr, außer es passt nur morgens. Das Ergebnis kommt ins Gespräch. Kunden- und Teamtermine mit termin_anlegen.", { titel: txt("Wofür, zum Beispiel Zahnarzt"), datum: txt("JJJJ-MM-TT (oder heute, morgen, Wochentag)"), uhrzeit: txt("HH:MM"), minuten: { type: "number", description: "Dauer, Standard 60" }, ort: txt("Ort, wenn David ihn nennt"), bestaetigt: { type: "boolean", description: "Nur true, wenn David klar zugestimmt hat" } }, ["titel", "datum", "uhrzeit", "bestaetigt"]),
  fn("person_merken", "Erzählt David etwas über eine Person (wer sie ist, was mit ihr offen ist oder dass etwas davon erledigt ist), merkt die Zentrale es sich – ohne Nachfrage, nur Davids eigene Angaben, nichts dazuerfinden. Genau eins von wer, offen oder erledigt.", { name: txt("Name der Person"), wer: txt("Wer die Person ist, zum Beispiel Fotograf für unsere Kunden"), offen: txt("Was mit ihr offen ist"), erledigt: txt("Was davon erledigt ist") }, ["name"]),
  fn("privattermin_aendern", "Verschiebt oder löscht einen Eintrag in Davids privatem Kalender – auch Klausuren (Kalender „Arbeiten“) und einzelne Tage einer Serie wie Gym oder Stundenplan (das gilt dann nur an diesem einen Tag, sag das in deiner Frage dazu). Luca fragt zuerst mit Titel, Tag und Uhrzeit (beim Verschieben auch die neue Zeit und, falls anders, den neuen Tag); erst nach Davids Ja (bestaetigt true). Termine mit Gästen, ganztägige und Howbout-Termine ändert David selbst. Das Ergebnis kommt ins Gespräch.", { aktion: { type: "string", enum: ["verschieben", "loeschen"] }, titel: txt("Titel wie im Kalender, zum Beispiel Gym"), datum: txt("Tag, an dem der Termin jetzt steht: JJJJ-MM-TT (oder heute, morgen, Wochentag)"), uhrzeit: txt("Verschieben: neue Uhrzeit HH:MM. Löschen: Uhrzeit nur, wenn mehrere gleiche am Tag"), bis: txt("Verschieben: neues Ende HH:MM, wenn bekannt"), neuer_tag: txt("Verschieben auf einen anderen Tag: JJJJ-MM-TT"), bestaetigt: { type: "boolean", description: "Nur true, wenn David klar zugestimmt hat" } }, ["aktion", "titel", "datum", "bestaetigt"]),
  fn("freie_zeiten", "Freie Zeiten aus Davids Kalender und Stundenplan für die nächsten Tage („Wann passt es Ferdi und mir?“, Davids Seite). Das Ergebnis kommt ins Gespräch.", { tage: { type: "number", description: "Wie viele Tage, Standard 7" } }),
  fn("heute_besprochen", "Was David und Luca heute am Telefon abgemacht haben."),
  fn("claude_limit", "Wie weit Davids Claude-Limit verbraucht ist und wann es sich zurücksetzt."),
  fn("team_aufgabe", "Aufgabe im Team verteilen (wer, was, bis) oder mit erledigt true abhaken. Nur Leute aus dem Team.", { wer: txt("Name aus dem Team"), was: txt("Aufgabe"), bis: txt("Bis wann"), erledigt: { type: "boolean" } }, ["wer", "was"]),
  fn("team_nachricht", "Nachricht für ein Teammitglied vorbereiten. Sie kommt als fertiger Text auf Davids Handy zum Weiterleiten; Luca schickt selbst nie etwas ans Team.", { wer: txt("Name aus dem Team"), text: txt("Der fertige Text") }, ["wer", "text"]),
  fn("team_anrufen", "Luca ruft ein Teammitglied an und erklärt etwas (zum Beispiel wie der Telefon-Assistent funktioniert). Nur Leute aus dem Team-Register, nur tagsüber (8 bis 21 Uhr), nur nach Davids klarem Ja, das Luca vorher wiederholt hat (bestaetigt true). Kundeninfos nur, wenn David sie ausdrücklich freigibt (kundeninfo_freigegeben true), sonst weglassen.", { wer: txt("Name aus dem Team"), worum: txt("Was Luca erklären soll"), bestaetigt: { type: "boolean" }, kundeninfo: txt("Nur freigegebene Kundeninfos"), kundeninfo_freigegeben: { type: "boolean" } }, ["wer", "worum", "bestaetigt"]),
  fn("demo_schicken", "Schickt David den Demo-Link eines Kunden aufs Handy.", { kunde: txt("Kunde") }, ["kunde"]),
  fn("idee_merken", "Eine Geschäftsidee in den Tresor (20 Ideen).", { text: txt("Die Idee in Davids Worten") }, ["text"]),
  fn("recherche_auftrag", "Recherche fürs Team: art leads (passende lokale Betriebe, wunsch = Branche und Ort) oder bewertungen (Bewertungen eines Kunden). Das Ergebnis kommt aufs Handy.", { art: { type: "string", enum: ["leads", "bewertungen", "sonst"] }, wunsch: txt("Was gesucht wird") }, ["art", "wunsch"]),
  fn("mail_entwurf", "Mail-Entwurf per Sprache: Der Postbote legt nur einen Gmail-Entwurf an (nie senden). Sobald er fertig ist, kommt der Link per iMessage. Vorher in einem Satz wiederholen und Davids Ja abwarten.", { an: txt("An wen (Name oder Firma)"), worum: txt("Worum es geht, in Davids Worten") }, ["an", "worum"]),
  fn("frist_merken", "Frist eintragen (Kündigung, Rechnung, Angebot läuft aus) mit Vorwarnung 7, 3 und 1 Tag vorher, oder mit erledigt true abhaken.", { titel: txt("Was"), bis: txt("Bis wann: TT.MM., Wochentag oder morgen"), erledigt: { type: "boolean" } }, ["titel"]),
  fn("preis_rechnen", "Fragt David nach Preisen („Was kostet Website plus Chatbot?“): Du nennst nie Preise, auch keine ungefähren. David rechnet sie selbst im Preisrechner aus (Mac-App); das Werkzeug erinnert dich daran.", { posten: { type: "array", items: { type: "string" }, description: "Leistungen, zum Beispiel Website, Chatbot, Telefon-Assistent" } }, ["posten"]),
  fn("geld_abfragen", "Kosten diesen Monat, feste Einnahmen und die nächste Frist. Das Ergebnis kommt gleich ins Gespräch.", {}, []),
  fn("schule_eintragen", "Schule eintragen: hausaufgabe oder abgabe (fach, text, bis: „morgen“, Wochentag oder „20.11.“), erledigt (text = Stichworte), note (fach, art klausur oder muendlich, punkte 0–15), brauche (fach, ziel in Punkten: was er in der nächsten Klausur braucht), lernthemen (fach, klausur = Datum, themen), geuebt (fach, thema), karte (fach, thema, frage, antwort: Karteikarte für die Abfrage), fehle (David sagt, dass er fehlt – „bin morgen nicht da“, „ich geh in Mathe nicht hin“, oder „ja“ auf Lucas Fehlstunden-Frage: bis = Tag wie heute, morgen, Montag oder TT.MM., fach = Fächer oder leer für den ganzen Tag, text = Grund), ausfall (eine Stunde fällt aus: bis = Tag, fach = Fächer), ausflug (mit der Schule unterwegs – Ausflug, Exkursion, Klassenfahrt, Wandertag, Projekttag –, auch als Antwort auf die Fehlstunden-Frage: bis = Tag, fach = Fächer oder leer für den ganzen Tag, text = was; dann keine Fehlstunden-Frage).", { was: { type: "string", enum: ["hausaufgabe", "abgabe", "erledigt", "note", "fehle", "ausfall", "ausflug", "brauche", "lernthemen", "geuebt", "karte"] }, fach: txt("Fach"), text: txt("Aufgabe oder Stichworte"), bis: txt("Fällig: morgen, Wochentag oder TT.MM."), art: txt("Bei note: klausur oder muendlich"), punkte: { type: "number", description: "Bei note: 0 bis 15" }, ziel: { type: "number", description: "Bei brauche: Ziel in Punkten" }, klausur: txt("Bei lernthemen: Klausurdatum"), themen: { type: "array", items: { type: "string" }, description: "Bei lernthemen: Themen in der Reihenfolge" }, thema: txt("Thema"), frage: txt("Bei karte: Frage"), antwort: txt("Bei karte: Antwort") }, ["was"]),
  fn("lernen", "Lern-Stoppuhr: „ich lerne jetzt Bio“ (aktion start) und „fertig“ (aktion stopp, thema = was er geschafft hat: wird im Lernplan abgehakt). Nach 45 Minuten kommt einmal ein Pausen-Hinweis.", { aktion: { type: "string", enum: ["start", "stopp"] }, fach: txt("Fach"), thema: txt("Bei stopp: geschafftes Thema") }, ["aktion"]),
  fn("abfrage", "Mündliche Abfrage: „frag mich Bio ab“. Die Zentrale schickt gleich Karteikarten ins Gespräch (oder sagt, dass du selbst fragen sollst).", { fach: txt("Fach") }, ["fach"]),
  fn("pause", "„Luca, Pause bis morgen“ (keine Anrufe, Nachrichten warten) oder „bis 18 Uhr nur Notfälle“ (fokus true: nur Dringendes ruft an). Ohne bis: bis morgen 7 Uhr. aufheben true beendet sie.", { bis: txt("„morgen“, Uhrzeit HH:MM oder Minuten"), fokus: { type: "boolean", description: "true bei „nur Notfälle“" }, aufheben: { type: "boolean", description: "true bei „Pause aus“" } }, []),
  fn("luca_einstellen", "Schaltet den Tagesabschluss am Abend (Standard 21:30) oder den Schlaf-Hinweis nach Mitternacht an oder aus.", { was: { type: "string", enum: ["tagesabschluss", "schlafhinweis"] }, an: { type: "boolean" }, uhrzeit: txt("Nur Tagesabschluss: neue Uhrzeit HH:MM") }, ["was", "an"]),
  fn("erinnerung_wiederkehrend", "Wiederkehrende Erinnerung: „jeden Montag um 7“, „jeden Tag um halb zehn“, „jeden Schultag nach der 6. Stunde“.", { text: txt("Woran, als Satz an David"), tage: txt("Wochentage wie „mo,mi“, oder „taeglich“ oder „schultage“"), uhrzeit: txt("HH:MM, genau wie David sie sagt"), nach_stunde: { type: "number", description: "Statt Uhrzeit: nach dieser Schulstunde (zum Beispiel 6)" }, ueberblick: { type: "boolean", description: "true beim Weckanruf oder der Morgen-Nachricht: mit Schule, Terminen, Wetter und Jacke" }, dringend: { type: "boolean", description: "true: darf auch im Fokus anrufen" }, thema: txt("Stichwort"), wie: { type: "string", enum: ["anruf", "nachricht", "abends"], description: "Standard anruf" } }, ["text", "tage"]),
  fn("erinnerung_unterwegs", "Erinnerung unterwegs: „auf halber Strecke zur Bibliothek“ (wann halb) oder „kurz bevor ich ankomme“ (wann kurz_vor). Die Zentrale nimmt Davids Standort als Start.", { text: txt("Woran, als Satz an David"), ziel: txt("Ziel, zum Beispiel Bibliothek oder eine Adresse"), wann: { type: "string", enum: ["halb", "kurz_vor"] }, thema: txt("Stichwort"), wie: { type: "string", enum: ["anruf", "nachricht"], description: "Standard anruf" } }, ["text", "ziel", "wann"]),
  fn("erinnerung_bei_ereignis", "Anruf oder Nachricht, sobald etwas passiert: eine Mail von jemandem (art mail, wer = Name), eine neue Anfrage (art lead) oder ein Claude-Chat ist fertig (art chat, wer = Website, Zentrale, Helixlabor).", { text: txt("Was Luca dann sagen soll"), art: { type: "string", enum: ["mail", "lead", "chat"] }, wer: txt("Absender oder Chat"), thema: txt("Stichwort"), wie: { type: "string", enum: ["anruf", "nachricht"], description: "Standard anruf" } }, ["text", "art"]),
  fn("erinnerung_vor_termin", "„30 Minuten vor dem Termin bei Relax Fit“: Die Zentrale sucht den Termin im Kalender und ruft rechtzeitig an.", { text: txt("Woran, als Satz an David"), termin: txt("Ein Wort aus dem Termintitel"), minuten: { type: "number", description: "So viele Minuten vorher" }, thema: txt("Stichwort") }, ["text", "termin", "minuten"]),
  fn("erinnerung_aendern", "Ändert einen geplanten Anruf aus „Geplante Anrufe“: neue Uhrzeit (HH:MM, genau wie David sie sagt), in Minuten, oder neuer Text.", { nr: { type: "number", description: "Nummer aus „Geplante Anrufe“" }, uhrzeit: txt("Neue Uhrzeit HH:MM"), minuten: { type: "number", description: "Oder: in so vielen Minuten" }, text: txt("Neuer Text") }, ["nr"]),
  fn("nachricht_schicken", "Schickt David etwas per iMessage aufs Handy: „schick mir die Adresse / den Link / die Kosten“. Hol die Daten vorher mit dem passenden Werkzeug, dann schreib hier den fertigen, kurzen Text (ohne Markdown). Nur an David, nie an andere. Sag erst „ist raus“, wenn dieses Werkzeug gelaufen ist.", { text: txt("Der fertige Text für Davids Handy") }, ["text"]),
  fn("wunsch_merken", "Nie „kann ich nicht“: Kann weder ein Werkzeug noch das Team (auftrag_geben: recherchieren, Notion, Kalender, Mail-Entwurf, Texte, Pläne) es erledigen, weil es neuen Code braucht, kommt es auf die Wunschliste. Der Bauer schreibt David dazu den fertigen Prompt.", { text: txt("Was David will, in seinen Worten") }, ["text"]),
  fn("erinnerung_loeschen", "Löscht einen geplanten Anruf mit seiner Nummer aus „Geplante Anrufe“ im Wissen, zum Beispiel „lösch den Anruf um 15:35“. Ändern = löschen und neu planen.", { nr: { type: "number", description: "Nummer aus „Geplante Anrufe“" } }, ["nr"]),
  fn("erinnerung_planen", "David wird angerufen und erinnert: an einem Ort (ort + ereignis), in einigen Minuten (minuten) oder zu einer Uhrzeit (uhrzeit). Genau eins davon. Beim Ort geht zusätzlich: warten = so viele Minuten nach der Ankunft (oder Abfahrt) erst anrufen, zum Beispiel „wenn ich zu Hause bin, warte 10 Minuten“; ab = erst ab diesem Tag (JJJJ-MM-TT), zum Beispiel „morgen, wenn ich nach Hause komme“. Sagt David „ruf mich morgen früh an“, ist das eine Erinnerung mit uhrzeit und ueberblick true: Dann kommt beim Anruf auch der Tagesüberblick mit. Fehlt die Uhrzeit, frag nach; vor 7 Uhr ruft Luca nicht an.", { ueberblick: { type: "boolean", description: "true bei einem bestellten Morgen-Anruf: mit Schule, Terminen und dem, was wartet" }, text: txt("Woran erinnert werden soll, als Satz an David („Schreib Marc nochmal eine Mail“), nie „Erinnere David …“"), ort: txt("Ort, zum Beispiel Zuhause oder Schule"), ereignis: { type: "string", enum: ["ankunft", "abfahrt"], description: "ankunft = wenn er dort ankommt, abfahrt = wenn er dort weggeht" }, minuten: { type: "number", description: "In wie vielen Minuten" }, uhrzeit: txt("Zeitpunkt in Berliner Zeit: JJJJ-MM-TTTHH:MM"), mal: { type: "number", description: "Beim Ort: erst beim n-ten Mal („wenn ich zum zweiten Mal aus der Schule raus bin“ = 2)" }, am_mac: { type: "boolean", description: "„wenn ich wieder an den Mac komme“ (dann ohne Zeit und Ort)" }, dringend: { type: "boolean", description: "true: darf auch im Fokus anrufen" }, wie: { type: "string", enum: ["anruf", "nachricht", "abends"], description: "Wie wichtig: anruf (dringend, Standard), nachricht (normal), abends (egal, um 20 Uhr gesammelt)" }, nachhaken: { type: "boolean", description: "true bei Aufgaben (Mail schreiben, anrufen): am nächsten Tag einmal fragen, ob es erledigt ist" }, nach_schulschluss: { type: "boolean", description: "true bei „wenn ich nach der letzten Stunde (z. B. nach Englisch) die Schule verlasse“: Verlassen in der Mittagspause zählt dann nicht. Nur mit ort Schule und ereignis abfahrt." }, thema: txt("Stichwort aus ein, zwei Wörtern, zum Beispiel „Marc Mail“. Zum selben Thema gibt es nur einen Anruf."), warten: { type: "number", description: "Nur beim Ort: so viele Minuten nach Ankunft oder Abfahrt warten, dann anrufen (1 bis 240)" }, ab: txt("Nur beim Ort: erst ab diesem Tag auslösen, JJJJ-MM-TT in Berliner Zeit (zum Beispiel morgen)"), nach_der_schule: txt("„morgen nach der Schule“: heute, morgen, übermorgen oder JJJJ-MM-TT. Dann ohne ort, minuten und uhrzeit: Luca meldet sich 5 Minuten, nachdem David zu Hause ist, oder 10 Minuten nach dem Verlassen der Schule (ohne Schule um 16 Uhr). Standard für beiläufige Aufgaben („morgen muss ich noch Bio machen“).") }, ["text"]),
  fn("lerncheck_merken", "Merkt nach einem Lerncheck, was sitzt und was nicht.", { fach: txt("Fach"), sitzt: txt("Was sitzt"), luecken: txt("Was noch nicht sitzt") }, ["fach"]),
  fn("kunde_aendern", "Ändert Status, nächsten Schritt oder Follow-up eines Kunden in Notion. Nur nachdem Luca die Änderung wiederholt und David zugestimmt hat.", { nr: txt("Kundennummer, zum Beispiel KND-003"), status: txt("Neuer Status"), naechsterSchritt: txt("Neuer nächster Schritt"), followUp: txt("Datum JJJJ-MM-TT"), bestaetigt: { type: "boolean", description: "Nur true, wenn David klar zugestimmt hat" } }, ["nr", "bestaetigt"]),
  fn("termin_anlegen", "Legt einen Termin im Geschäftskalender von Agents Gilt an (Kunden, Team, Geschäft). Nur nachdem Luca Titel, Tag und Uhrzeit wiederholt und David zugestimmt hat. Private Termine (Arzt, Friseur, Treffen) kommen mit privattermin in Davids eigenen Kalender, Lernen oder Sport als Erinnerung (erinnerung_planen).", { titel: txt("Titel"), start: txt("Beginn in Berliner Zeit: JJJJ-MM-TTTHH:MM"), minuten: { type: "number", description: "Dauer, Standard 60" }, ort: txt("Ort"), bestaetigt: { type: "boolean", description: "Nur true, wenn David klar zugestimmt hat" } }, ["titel", "start", "bestaetigt"]),
];

export const LUCA_WERKZEUGE = [
  {
    type: "function",
    function: {
      name: "auftrag_geben",
      description: "Gibt einen Auftrag von David an die Zentrale weiter. Nur aufrufen, nachdem David den wiederholten Auftrag bestätigt hat.",
      parameters: {
        type: "object",
        properties: { text: { type: "string", description: "Der Auftrag in einem klaren Satz, so wie David ihn bestätigt hat." } },
        required: ["text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "rueckfrage_beantworten",
      description: "Gibt Davids Antwort auf eine offene Rückfrage aus dem Lagebericht weiter.",
      parameters: {
        type: "object",
        properties: {
          nr: { type: "number", description: "Nummer der Frage aus dem Lagebericht." },
          text: { type: "string", description: "Davids Antwort in seinen Worten." },
        },
        required: ["nr", "text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "freigabe_entscheiden",
      description: "Erlaubt oder lehnt eine Freigabe aus dem Lagebericht ab. Erlauben nur nach Davids klarem Ja, nachdem du den Satz vorgelesen hast.",
      parameters: {
        type: "object",
        properties: {
          nr: { type: "number", description: "Nummer der Freigabe aus dem Lagebericht." },
          erlauben: { type: "boolean", description: "true = erlauben, false = ablehnen." },
        },
        required: ["nr", "erlauben"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "zeigen",
      description: "Zeigt David etwas auf dem Bildschirm seiner Zentrale (Mac oder Handy) – zu sehen, sobald die Zentrale offen ist. Verändert nichts.",
      parameters: {
        type: "object",
        properties: {
          vorlage: { type: "string", enum: [...ZEIG_VORLAGEN], description: "Was gezeigt wird: ort (Karte mit dem Gebäude – wunsch = Firma, Ort oder Adresse), route (wunsch = „von X nach Y“ oder „nach Y“, auch „mit dem Rad“/„zu Fuß“), wetter (wunsch = Ort, leer = Mühlheim), bahn (Bus und Bahn – wunsch = „von X nach Y“ oder „nach Y“), treffpunkt (wunsch = „Ort A|Ort B“), schulwoche, kunden (wunsch = Kundenname), website (letzte Prüfung), karte (die Gegend), kosten, tag, plan (du zeigst selbst einen Plan, eine Skizze oder Liste: wunsch = „Titel: Schritt 1 | Schritt 2 – kurze Erklärung | …“, bis 10 Schritte), schliessen (Bühne zu)." },
          wunsch: { type: "string", description: "Für ort, route und plan nötig, sonst optional: z. B. „Relax Fit Obertshausen“, „von Mühlheim nach Offenbach“ oder „Kunden anrufen: Vorbereiten | Eröffnen | Bedarf fragen | Termin vorschlagen“." },
        },
        required: ["vorlage"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "rueckruf_planen",
      description: "Plant, dass Luca David später noch einmal anruft. Nennt David eine Uhrzeit („ruf um 15:40 an“), nimm uhrzeit genau so, nie umgerechnet; sagt er „in 30 Minuten“, nimm minuten; sagt er „ruf mich in der Pause an“ oder „erzähl mir das in der Pause“, nimm pause true (die Zentrale ruft in der nächsten Pause an, 5 Minuten nach Beginn; ist heute keine Pause mehr, nach der Schule: 5 Minuten, nachdem David zu Hause ist, oder 10 Minuten, nachdem er die Schule verlassen hat); „morgen in der Pause“: dazu morgen true. Nur auf Davids Wunsch. Zum selben Thema gibt es nur einen Anruf: Ein neuer Rückruf ersetzt einen alten.",
      parameters: {
        type: "object",
        properties: {
          uhrzeit: { type: "string", description: "Uhrzeit in Berliner Zeit, genau wie David sie sagt: HH:MM, zum Beispiel 15:40." },
          minuten: { type: "number", description: "Nur wenn David keine Uhrzeit nennt: in wie vielen Minuten (1 bis 720)." },
          pause: { type: "boolean", description: "true = in der nächsten Schulpause anrufen („ruf mich in der Pause an“); heute keine mehr: nach der Schule (zu Hause + 5 Min. oder Schule verlassen + 10 Min.)." },
          morgen: { type: "boolean", description: "Mit pause: „morgen in der Pause“, heute zählt nicht." },
          text: { type: "string", description: "Worum es beim Rückruf gehen soll, als Satz an David („Wir klären, was wegen Marc zu tun ist“)." },
          thema: { type: "string", description: "Stichwort aus ein, zwei Wörtern, zum Beispiel „Marc Mail“." },
        },
        required: ["text"],
      },
    },
  },
  ...WERKZEUGE_LIVE,
] as const;

// ------------------------------------------------------------------ Stufe A: natürlicher am Telefon

/** Wann Luca anfängt und wann er aufhört (Vapi). Deutsch: Vapis eigene Erkennung (die „smarte“ von LiveKit kann nur
 * Englisch); nach einem klaren Satzende schnell, mitten im Gedanken und bei Zahlen länger warten. „Ja“, „mhm“, „genau“
 * zählen als Zuhören und unterbrechen ihn nicht – „stopp“, „warte“ schon. */
export const SPRECH_PLAN = {
  startSpeakingPlan: {
    waitSeconds: 0.4,
    smartEndpointingPlan: { provider: "vapi" },
    transcriptionEndpointingPlan: { onPunctuationSeconds: 0.2, onNoPunctuationSeconds: 1.3, onNumberSeconds: 0.9 },
  },
  stopSpeakingPlan: {
    numWords: 1,
    voiceSeconds: 0.25,
    backoffSeconds: 1,
    acknowledgementPhrases: ["ja", "jaja", "mhm", "hm", "genau", "okay", "ok", "aha", "stimmt", "klar", "alles klar", "verstehe", "gut"],
    interruptionPhrases: ["stopp", "stop", "warte", "moment", "halt", "nein", "aber", "luca"],
  },
};

/** Daniel bleibt (Davids Wunsch) – schneller (Flash) und etwas lebendiger. */
export function stimmeTelefon(voiceId: string) {
  return { provider: "11labs", voiceId, model: "eleven_flash_v2_5", stability: 0.4, similarityBoost: 0.8, style: 0.15, useSpeakerBoost: true };
}

/** Gedächtnis: Kurzfassungen der letzten drei Gespräche (älteste zuerst), damit Luca anknüpfen kann. */
export function gedaechtnisAus(gespraeche: { zeit: string; text: string }[]): string {
  const kurz = gespraeche
    .map((g) => ({ zeit: g.zeit, kurz: g.text.match(/\*\*Kurz:\*\*\s*([\s\S]+)$/)?.[1]?.replace(/\s+/g, " ").trim() }))
    .filter((g): g is { zeit: string; kurz: string } => !!g.kurz && !Number.isNaN(Date.parse(g.zeit)))
    .sort((a, b) => b.zeit.localeCompare(a.zeit))
    .slice(0, 3)
    .reverse();
  if (!kurz.length) return "(noch keine früheren Gespräche)";
  const wann = (z: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(z));
  // Die Spracherkennung macht aus Luca gern „Lukas“ – im Gedächtnis soll er richtig heißen
  return kurz.map((g) => `${wann(g.zeit)}: ${g.kurz.replace(/\bLukas(['’]|s\b)?/g, "Luca").slice(0, 300)}`).join("\n");
}

// ------------------------------------------------------------------ Kunden (Davids Wunsch 05.11.: „Er weiß da nicht so viel“)
export type KundeFuerLuca = { nr: string; name: string; status?: string | null; naechsterSchritt?: string | null; followUp?: string | null; angebot?: string | null; domain?: string | null; vercelProjekt?: string | null; live?: boolean | null };

/** Die Kundenliste aus Notion als kurzer Text für Lucas Lagebericht am Telefon. */
export function kundenText(kunden: KundeFuerLuca[] | null, jetzt: Date): string {
  if (!kunden) return "Kunden: Die Liste aus Notion ist gerade nicht erreichbar.";
  if (!kunden.length) return "Kunden: In Notion steht noch kein Kunde.";
  const heute = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(jetzt);
  const datum = (t: string) => `${t.slice(8, 10)}.${t.slice(5, 7)}.`;
  const zeilen = kunden.slice(0, 15).map((k) => {
    // Luca-Test 16.11.: Bei „Verloren“ nannte Luca den alten nächsten Schritt und „Demo ist online“. Verloren ist abgeschlossen.
    if (/^verloren$/i.test((k.status ?? "").trim())) return `- ${k.nr} ${k.name}: verloren (abgeschlossen, nichts mehr zu tun)`;
    const teile = [
      k.status ? `Status: ${k.status}` : "",
      k.angebot ? `Angebot: ${k.angebot}` : "",
      k.naechsterSchritt ? `nächster Schritt: ${k.naechsterSchritt}` : "",
      k.followUp ? `Follow-up ${datum(k.followUp)}${k.followUp.slice(0, 10) < heute ? " (überfällig)" : ""}` : "",
      k.vercelProjekt && /\.vercel\.app/i.test(k.vercelProjekt) ? "Demo ist online" : "",
      k.live ? "live" : "",
    ].filter(Boolean);
    return `- ${k.nr} ${k.name}: ${teile.join("; ")}`.replace(/\s+/g, " ").trim();
  });
  return `Kunden (aus Notion):\n${zeilen.join("\n")}`.slice(0, 1800);
}

/**
 * 13.11.: Mailbox an der Ansage in der Mitschrift erkennen (GPT Live kann keine Mailbox-Erkennung). Gezählt wird nur, was
 * am Anfang von der anderen Seite kommt: Sagt David später „sprich mir auf die Mailbox“, ist das keine Ansage.
 */
const ANSAGE = /mailbox|voicemail|anrufbeantworter|nach dem (signal|ton|piep)|tonsignal|signalton|piepton|sprechen sie (ihre|jetzt)|hinterlassen sie|ist (zur zeit|gerade|im moment) nicht (zu )?erreich|nicht erreichbar|wurde an .* weitergeleitet|weitergeleitet/i;
export function istMailbox(mitschrift: string): boolean {
  const anfang = mitschrift
    .split("\n")
    .filter((z) => /^\s*(user|customer|kunde)\s*:/i.test(z))
    .map((z) => z.replace(/^\s*\w+\s*:\s*/, ""))
    .join(" ")
    .slice(0, 220);
  return ANSAGE.test(anfang);
}

type GespraechsBericht = { call?: { id?: string; type?: string; startedAt?: string }; durationSeconds?: number; artifact?: { transcript?: string; messages?: { role?: string; toolCalls?: { function?: { name?: string } }[] }[] }; messages?: { role?: string; toolCalls?: { function?: { name?: string } }[] }[]; transcript?: string };
/** Der Brief an die Zentrale nach einem Gespräch: Hat David mit Luca gesprochen? */
export function gespraechBrief(m: GespraechsBericht, zeit: string): Extract<Brief, { typ: "gespraech" }> & { zeit: string; anruf?: string } {
  const sekunden = Math.max(0, Math.round(Number(m.durationSeconds) || 0));
  const start = m.call?.startedAt && !Number.isNaN(Date.parse(m.call.startedAt)) ? m.call.startedAt : new Date(Date.parse(zeit) - (Number(m.durationSeconds) || 0) * 1000).toISOString();
  return {
    typ: "gespraech",
    start,
    sekunden,
    mailbox: istMailbox(m.artifact?.transcript ?? m.transcript ?? ""),
    richtung: /outbound/i.test(m.call?.type ?? "") ? "raus" : "rein",
    zeit,
    ...(m.call?.id ? { anruf: m.call.id } : {}),
    // 17.11.: Werkzeuge, die direkt auf der Website liefen (termin_anlegen, kunde_aendern …), kennt die Zentrale sonst nicht
    ...(() => {
      const namen = [...new Set((m.artifact?.messages ?? m.messages ?? []).flatMap((x) => (x.toolCalls ?? []).map((t) => t.function?.name ?? "")).filter((n) => n && n !== "delegate"))];
      return namen.length ? { werkzeuge: namen.slice(0, 40) } : {};
    })(),
  };
}

/** Luca ruft David an und landet auf der Mailbox: erkennen, kurz draufsprechen (ohne Inhalte), auflegen. */
export const MAILBOX = {
  voicemailDetection: { provider: "vapi", type: "audio", backoffPlan: { startAtSeconds: 3, frequencySeconds: 2.5, maxRetries: 6 }, beepMaxAwaitSeconds: 15 },
  voicemailMessage: "Hey, Luca hier. Ich hab dich nicht erreicht, ruf einfach zurück, wenn du Zeit hast.",
} as const;

export const ERSTER_SATZ_EINGEHEND = "Hey David, was gibt's?";
/** Ü1 (17.11.): Die Sofort-Antwort an Luca, bevor die Zentrale den Brief verarbeitet hat. Bei Erinnerungen ehrlich: Die
 * Bestätigung (oder was nicht ging, etwa ein unbekannter Ort) kommt gleich ins Gespräch; „nur als Nachricht“ ist kein Anruf. */
export function briefAntwort(b: Brief, standard: string): string {
  if (b.typ !== "erinnerung") return standard;
  const weg = b.wie === "nachricht" ? "per Nachricht aufs Handy (kein Anruf)" : b.wie === "abends" ? "gesammelt abends um acht per Nachricht" : "als Anruf";
  return `Ist an die Zentrale raus. Sie trägt die Erinnerung ein und bestätigt es gleich im Gespräch, oder sagt, was fehlt (zum Beispiel ein unbekannter Ort). Sag David kurz „trag ich ein“ und wann sie kommt (${weg}), aber noch nicht, dass sie fest drin ist. Zwischen 2 und 6 Uhr nachts und im Unterricht kommt kein Anruf, dann danach.`;
}

export function ersterSatzAusgehend(grund: string): string {
  return `Hey David, Luca hier. ${grund.replace(/\s+/g, " ").trim().slice(0, 240)}`;
}

// ------------------------------------------------------------------ Mitschrift nach dem Gespräch

export const GESPRAECH_MARKE = "☎️ Gespräch mit Luca";

/** Zusammenfassung und Mitschrift eines Gesprächs als Discord-Nachrichten (je höchstens 1900 Zeichen, höchstens 8). */
export function gespraechNachrichten(o: { minuten: number; grund?: string; zusammenfassung?: string; mitschrift?: string; zeit: string }): string[] {
  const kopf = `${GESPRAECH_MARKE} · ${berlinUhr(new Date(o.zeit))} Uhr · ${o.minuten} Min.${o.grund ? `\nGrund: ${o.grund.slice(0, 200)}` : ""}`;
  const teile = [`${kopf}${o.zusammenfassung ? `\n**Kurz:** ${o.zusammenfassung.slice(0, 1400)}` : ""}`];
  const text = (o.mitschrift ?? "").replace(/\r/g, "").trim();
  for (let i = 0; i < text.length && teile.length < 8; i += 1800) teile.push(`${GESPRAECH_MARKE} · Mitschrift ${teile.length}\n${text.slice(i, i + 1800)}`);
  return teile;
}

// ------------------------------------------------------------------ Notiz für Luca (Thema für Gespräche)

// Claude (oder die Zentrale) kann Luca ein Thema mitgeben, z. B. einen Plan zum Erklären. Es gilt für jedes Gespräch –
// auch wenn David selbst anruft –, bis es gelöscht wird. Zwei Discord-Nachrichten à höchstens 1900 Zeichen.
export const NOTIZ_MARKE = "📌 Notiz für Luca";
export const NOTIZ_MAX = 3600;

export function notizTeile(text: string): [string, string] {
  const t = text.trim().slice(0, NOTIZ_MAX);
  return [`${NOTIZ_MARKE} 1\n${t.slice(0, 1800) || "(leer)"}`, `${NOTIZ_MARKE} 2\n${t.slice(1800) || "(leer)"}`];
}

export function notizAus(inhalte: string[]): string | null {
  const teil = (n: number) => inhalte.find((c) => c.startsWith(`${NOTIZ_MARKE} ${n}\n`))?.slice(`${NOTIZ_MARKE} ${n}\n`.length) ?? "";
  const t = [teil(1), teil(2)].filter((x) => x && x !== "(leer)").join("");
  return t.trim() || null;
}

export function mitNotiz(grund: string, notiz: string | null): string {
  return notiz ? `${grund}\n\nNotiz von Claude – das ist gerade das wichtigste Thema. Erzähl davon nur kurz in eigenen Worten und geh erst ins Detail, wenn David nachfragt:\n${notiz}` : grund;
}

export const ERSTER_SATZ_MIT_NOTIZ = "Hey David! Ich hätte noch kurz was von Claude für dich, oder was gibt's?";

/** Gelesen werden nur die letzten 100 Nachrichten. Rückt eine feste Nachricht (Stand, Standort, Notiz) zu weit nach hinten, kommt sie als
 * neue Nachricht nach vorn und die alte, inhaltsgleiche fällt weg. Sonst wäre zum Beispiel der gespeicherte Standort irgendwann nicht mehr auffindbar. */
export const NACH_VORN_AB = 70;
export function festeNachVorn(alle: { id: string; content: string; istUnsere: boolean }[], marken: string[]): { id: string; content: string }[] {
  return alle.flatMap((m, i) => (i >= NACH_VORN_AB && m.istUnsere && marken.some((x) => m.content.startsWith(x)) ? [{ id: m.id, content: m.content }] : []));
}

// ------------------------------------------------------------------ Etappe 7: Luca ruft ein Teammitglied an
/** „0151 …“, „0049 …“, „+49 …“ → „+49…“ */
export function nummerE164(roh: string): string {
  const d = roh.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return `+${d.slice(1).replace(/\D/g, "")}`;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  if (d.startsWith("0")) return `+49${d.slice(1)}`;
  return `+${d}`;
}
type MitgliedKurz = { name: string; status: string; telefon: string };
/** Nur aktive Teammitglieder (Status „team“) mit Nummer: aus dem Register, sonst aus den Vercel-Einstellungen („Name=Nummer“). */
export function teamMitgliedFuer(team: readonly MitgliedKurz[], rohNummern: string, wer: string): { name: string; nummer: string } | null {
  const w = wer.trim().toLowerCase();
  if (!w) return null;
  const m = team.find((x) => x.status === "team" && x.name.toLowerCase().startsWith(w));
  if (!m) return null;
  const aus = m.telefon || teamEintraege(rohNummern, []).find((e) => e.name?.toLowerCase() === m.name.toLowerCase())?.roh || "";
  const nummer = aus ? nummerE164(aus) : "";
  return nummer.replace(/\D/g, "").length >= 9 ? { name: m.name, nummer } : null;
}
/** Teammitglieder ruft Luca nur zwischen 8 und 21 Uhr an. */
export function teamAnrufZeit(jetzt: Date): boolean {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(jetzt));
  return h >= 8 && h < 21;
}
/** Ein eigener, vorübergehender Assistent für den Team-Anruf: Lucas Stimme und Modell, eigener Auftrag, keine Werkzeuge außer Auflegen. */
export function teamAnrufAssistent(vorlage: { model?: Record<string, unknown>; voice?: Record<string, unknown>; transcriber?: Record<string, unknown> }, o: { name: string; worum: string; kundeninfo?: string }) {
  const auftrag = [
    `Du bist Luca, der KI-Assistent von David von Agents Gilt. Du rufst ${o.name} aus dem Team von Agents Gilt an, weil David dich darum gebeten hat.`,
    `Wenn sich ${o.name} meldet: kurz vorstellen („Hey ${o.name}, hier ist Luca, Davids KI-Assistent. David hat mich gebeten, dir kurz was zu erklären.“) und fragen, ob gerade ein paar Minuten passen. Passt es nicht, frag, wann David sich melden soll, und verabschiede dich.`,
    `Das sollst du erklären: ${o.worum}`,
    "Erklär es locker, in kurzen Sätzen, eins nach dem anderen, und frag zwischendurch, ob es klar ist. Beantworte Rückfragen, soweit du es weißt; sonst sag, dass David sich dazu meldet.",
    o.kundeninfo ? `Von David freigegeben: ${o.kundeninfo}. Nur das darfst du über Kunden sagen.` : "Kundendaten gibst du nicht weiter, auch nicht auf Nachfrage. Dafür soll man David direkt fragen.",
    "Du trägst nichts ein, schickst nichts, versprichst nichts im Namen von David. Wenn alles klar ist, verabschiede dich und leg auf.",
  ].join("\n\n");
  const m = (vorlage.model ?? {}) as Record<string, unknown> & { speaker?: Record<string, unknown>; reasoner?: Record<string, unknown> };
  const ohneIds: Record<string, unknown> = { ...m };
  delete ohneIds.toolIds;
  const model = {
    ...ohneIds,
    ...(m.speaker ? { speaker: { ...m.speaker, instructions: auftrag } } : {}),
    ...(m.reasoner ? { reasoner: { ...m.reasoner, instructions: `Du bist das Backend für einen Anruf von Luca bei ${o.name} aus dem Team. Es gibt nur ein Werkzeug: endCall, wenn das Gespräch vorbei ist.` } } : {}),
    ...(!m.speaker ? { messages: [{ role: "system", content: auftrag }] } : {}),
    tools: [{ type: "endCall" }],
  };
  return {
    name: "Luca – Team-Anruf",
    model,
    ...(vorlage.voice ? { voice: vorlage.voice } : {}),
    ...(vorlage.transcriber ? { transcriber: vorlage.transcriber } : {}),
    firstMessageMode: "assistant-waits-for-user" as const,
    firstMessage: `Hey ${o.name}, hier ist Luca, Davids KI-Assistent.`,
    maxDurationSeconds: 900,
    metadata: { luca: true, team: true, wer: o.name },
  };
}

// ── M2 (18.11.): Namen für Lucas Spracherkennung (AssemblyAI „keytermsPrompt“, höchstens 100 Wörter zu je 50 Zeichen)
export function keytermsAus(x: unknown): string[] | null {
  if (!Array.isArray(x)) return null;
  const aus: string[] = [];
  for (const w of x) {
    if (typeof w !== "string") continue;
    const t = w.replace(/\s+/g, " ").trim();
    if (!t || t.length > 50 || aus.some((a) => a.toLowerCase() === t.toLowerCase())) continue;
    aus.push(t);
    if (aus.length >= 100) break;
  }
  return aus;
}
/** Nur bei AssemblyAI; alles andere an der Spracherkennung bleibt, wie es ist. */
export function transcriberMitWoertern(t: Record<string, unknown> | undefined, woerter: string[]): Record<string, unknown> | null {
  if (!t || t.provider !== "assembly-ai") return null;
  return { ...t, keytermsPrompt: woerter };
}
