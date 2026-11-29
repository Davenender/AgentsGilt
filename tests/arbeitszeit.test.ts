// Stream Deck S7: Arbeitszeiten aus der Stempeluhr. `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arbeitszeitSeite, pruefeArbeitszeit, seitenKennung } from "../lib/arbeitszeit.ts";

const J = new Date("2026-11-29T18:00:00.000Z");

test("Seiten-ID aus Notion-URL oder ID", () => {
  assert.equal(seitenKennung("https://www.notion.so/Relax-Fit-3d503fa227fb8082a6c7d2059979c4b5"), "3d503fa227fb8082a6c7d2059979c4b5");
  assert.equal(seitenKennung("3d503fa2-27fb-8082-a6c7-d2059979c4b5"), "3d503fa227fb8082a6c7d2059979c4b5");
  assert.equal(seitenKennung("https://app.notion.com/p/3d503fa227fb8082a6c7d2059979c4b5?pvs=204"), "3d503fa227fb8082a6c7d2059979c4b5");
  assert.equal(seitenKennung("kaputt"), null);
});

test("Prüfung: Start vor Ende, höchstens 16 Std., nicht in der Zukunft, Kunde gültig", () => {
  const ok = pruefeArbeitszeit({ start: "2026-11-29T16:00:00Z", ende: "2026-11-29T17:30:00Z", kunde: "3d503fa227fb8082a6c7d2059979c4b5" }, J);
  assert.deepEqual(ok, { kundeSeite: "3d503fa227fb8082a6c7d2059979c4b5", start: "2026-11-29T16:00:00.000Z", ende: "2026-11-29T17:30:00.000Z", notiz: "Stream Deck", taetigkeit: "Arbeitszeit" });
  assert.ok("fehler" in pruefeArbeitszeit({ start: "2026-11-29T17:00:00Z", ende: "2026-11-29T16:00:00Z" }, J));
  assert.ok("fehler" in pruefeArbeitszeit({ start: "2026-11-28T00:00:00Z", ende: "2026-11-29T17:00:00Z" }, J));
  assert.ok("fehler" in pruefeArbeitszeit({ start: "2026-11-29T17:00:00Z", ende: "2026-11-29T19:00:00Z" }, J));
  assert.ok("fehler" in pruefeArbeitszeit({ start: "2026-11-29T16:00:00Z", ende: "2026-11-29T17:00:00Z", kunde: "xyz" }, J));
  assert.equal((pruefeArbeitszeit({ start: "2026-11-29T16:00:00Z", ende: "2026-11-29T17:00:00Z", kunde: null }, J) as { kundeSeite: null }).kundeSeite, null);
});

test("Notion-Seite: Tätigkeit, Start, Ende, Wer = David, Kunde und Notiz", () => {
  const s = arbeitszeitSeite("db-1", { kundeSeite: "k1", start: "2026-11-29T16:00:00.000Z", ende: "2026-11-29T17:00:00.000Z", notiz: "Stream Deck", taetigkeit: "Arbeitszeit" }, "david-1") as { parent: unknown; properties: Record<string, unknown> };
  assert.deepEqual(s.parent, { database_id: "db-1" });
  assert.deepEqual(s.properties.Wer, { people: [{ id: "david-1" }] });
  assert.deepEqual(s.properties.Kunde, { relation: [{ id: "k1" }] });
  assert.deepEqual(s.properties.Start, { date: { start: "2026-11-29T16:00:00.000Z" } });
  const ohne = arbeitszeitSeite("db-1", { kundeSeite: null, start: "a", ende: "b" }, "d") as { properties: Record<string, unknown> };
  assert.equal(ohne.properties.Kunde, undefined);
});
