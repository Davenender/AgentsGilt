// Sicherheits-Kopfzeilen für alle Seiten (Sicherheitsbericht 01.12.2026: CSP, Einbettungsschutz,
// nosniff, Referrer-Policy und Permissions-Policy fehlten).
// Die Seite lädt nichts von fremden Adressen (Schriften liegen selbst auf der Seite, Vercel Analytics
// läuft über /_vercel/insights), deshalb reicht 'self'. Inline-Skripte bleiben erlaubt, weil Next.js
// und der Vorstart-Schnipsel im Layout sie brauchen; mit Nonces würde jede Seite dynamisch.

export function cspText(entwicklung = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${entwicklung ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${entwicklung ? " ws: https://va.vercel-scripts.com" : ""}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(entwicklung ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function sicherheitsKoepfe(entwicklung = false): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: cspText(entwicklung) },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  ];
}
