# T076 – V1 auf zwei aktive Angebote begrenzen

Status: done
Priorität: P0
Bezug: T064, T069, T075

## Ziel und Abnahme

Nutzerentscheidung 04.12.2026: Zum Start ausschließlich Fotobox und Fotospiegel öffentlich anbieten. Weitere Angebote nicht bewerben, nicht auswählbar machen und nicht als Buchungsanfrage annehmen; vorhandene Inhalte intern erhalten. Bestehende freigegebene Preise beibehalten, keine unbestätigten Leistungen versprechen.

- Landingpage, Produktseiten, Preise, Navigation, FAQ, SEO und Anfragekonfigurator konsistent auf zwei Angebote begrenzen.
- Direkte Aufrufe inaktiver Produktseiten und manipulierte Anfragen ablehnen.
- Produktionsfreigaben, Datenschutz- und Betriebs-Gates unverändert lassen.
- `npm ci`, `npm run verify`, PR/CI und öffentliche Prüfung der aktiven Revision vor Abschluss.

## Journal

- 04.12.2026: Implementierung in isoliertem Worktree auf GitHub-main `2ae95cf759e308ed81ba8dbc184c47f85c68368a`. Gemeinsamer aktiver Angebotskatalog, öffentliche Projektion und Regressionstests angepasst. Historischer Produktbestand bleibt intern erhalten. npm ci erfolgreich; Verify/PR/Deployment noch ausstehend.
- Unabhängig verbleibende Arbeiten über bestehende Aufgaben T006/T025/T069/T008/T009/T057 verfolgen. Keine parallele Aufgabenverwaltung.
- 04.12.2026: Kanonischer Verify unter Node 22.23.4 und Chromium 156.0.8078.79 vollständig erfolgreich (23/23, Job `grabowski-job-52b368a47a1c`). Erster Lauf: veralteter Sitemap-Zähltest und nicht aufgelöster Browserpfad; beide korrigiert, erneuter Volltest bestanden. PR/CI und Live-Abnahme weiterhin offen. npm ci meldete 1 moderate und 3 hohe Dependency-Audit-Befunde; getrennt bewerten, kein erzwungenes Upgrade.

- 04.12.2026: PR #146 regulär gemergt (main `40c4f7b9fc28b5dd016f48af3abacd9961ce1ad2`); GitHub verify, Pages-Runtime und Cloudflare-Produktionsbuild `7272629c-47b1-4dbd-a110-09501261a702` erfolgreich. Öffentlicher HTTP-Readback: beide aktiven Angebote, Magazinbox nicht im HTML, alte Detailroute HTTP 404. Kanonischer Live-Browser-Smoke (Job `grabowski-job-effd10d662a6`) erfolgreich auf 1440/1024/834/390 px: alle zwölf Paketlinks, beide Produkt-CTAs, vier Schritte, Validierung, Zurück/Ändern, Preisberechnung 349→449, keine Netzwerk-Schreibzugriffe. Draft/noindex/sendefrei unverändert. T076 abgeschlossen; echter Anfrageversand bleibt T069/T009/T057.
