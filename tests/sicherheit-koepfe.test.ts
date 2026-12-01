// Sicherheitsbericht 01.12.2026: alle fünf fehlenden Kopfzeilen werden gesetzt.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cspText, sicherheitsKoepfe } from "../lib/sicherheit-koepfe.ts";

test("live: CSP ohne fremde Adressen, Einbetten verboten, nosniff, Referrer und Permissions gesetzt", () => {
  const k = Object.fromEntries(sicherheitsKoepfe().map((h) => [h.key, h.value]));
  assert.match(k["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(k["Content-Security-Policy"], /object-src 'none'/);
  assert.doesNotMatch(k["Content-Security-Policy"], /unsafe-eval|https:\/\//);
  assert.equal(k["X-Frame-Options"], "DENY");
  assert.equal(k["X-Content-Type-Options"], "nosniff");
  assert.equal(k["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(k["Permissions-Policy"], /camera=\(\)/);
});

test("nur in der Entwicklung: eval und Hot-Reload erlaubt", () => {
  assert.match(cspText(true), /'unsafe-eval'/);
  assert.match(cspText(true), /connect-src 'self' ws:/);
});
