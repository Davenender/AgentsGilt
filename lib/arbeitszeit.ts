// Stream Deck S7 (29.11.2026): Die Stempeluhr am Stream Deck (Zentrale auf Davids Mac) schickt fertige Zeitblöcke über
// /api/luca?a=arbeitszeit; hier wird daraus eine Zeile in „Arbeitszeiten – Agents Gilt“ (als Bot, Wer = David – die
// Notion-Sperre lässt Bot-Einträge stehen). Reine Logik, testbar mit `npm test`.

export type Arbeitszeit = { kundeSeite: string | null; start: string; ende: string; notiz?: string; taetigkeit?: string };

const ISO = (s: unknown) => typeof s === "string" && !Number.isNaN(Date.parse(s));
const ID = /^[0-9a-f]{32}$/;

/** Notion-Seiten-ID aus URL oder ID (mit/ohne Striche), sonst null. */
export function seitenKennung(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const m = s.replace(/-/g, "").match(/([0-9a-f]{32})(?:[?#].*)?$/i);
  return m && ID.test(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
}

/** Prüft die Eingabe der Zentrale: Start vor Ende, höchstens 16 Std., nicht in der Zukunft. */
export function pruefeArbeitszeit(b: Record<string, unknown>, jetzt = new Date()): Arbeitszeit | { fehler: string } {
  if (!ISO(b.start) || !ISO(b.ende)) return { fehler: "start/ende fehlen" };
  const a = Date.parse(b.start as string), e = Date.parse(b.ende as string);
  if (e <= a) return { fehler: "ende vor start" };
  if (e - a > 16 * 3_600_000) return { fehler: "länger als 16 Stunden" };
  if (e > jetzt.getTime() + 5 * 60_000) return { fehler: "ende in der Zukunft" };
  const kunde = b.kunde === null || b.kunde === undefined || b.kunde === "" ? null : seitenKennung(b.kunde);
  if (b.kunde && !kunde) return { fehler: "kunde unbekannt" };
  const notiz = typeof b.notiz === "string" ? b.notiz.trim().slice(0, 300) : "Stream Deck";
  const taetigkeit = typeof b.taetigkeit === "string" && b.taetigkeit.trim() ? b.taetigkeit.trim().slice(0, 100) : "Arbeitszeit";
  return { kundeSeite: kunde, start: new Date(a).toISOString(), ende: new Date(e).toISOString(), notiz, taetigkeit };
}

/** Body für POST https://api.notion.com/v1/pages */
export function arbeitszeitSeite(datenbank: string, a: Arbeitszeit, david: string): Record<string, unknown> {
  return {
    parent: { database_id: datenbank },
    properties: {
      "Tätigkeit": { title: [{ type: "text", text: { content: a.taetigkeit ?? "Arbeitszeit" } }] },
      Start: { date: { start: a.start } },
      Ende: { date: { start: a.ende } },
      Wer: { people: [{ id: david }] },
      ...(a.kundeSeite ? { Kunde: { relation: [{ id: a.kundeSeite }] } } : {}),
      ...(a.notiz ? { Notiz: { rich_text: [{ type: "text", text: { content: a.notiz } }] } } : {}),
    },
  };
}
