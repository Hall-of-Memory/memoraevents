---
id: T057
status: blocked_external
priority: P0
dependencies: [T027]
---
# Business + Legal Ground Truth für V1

## Ziel

Die mehrfach verteilten externen **Legal-/Privacy-/Inquiry-Blocker** aus T008, T011 und T049 in eine einzige fachliche Wahrheitsquelle überführen, ohne Rechts-, Vertrags- oder Geschäftsregeln zu erfinden.

T057 erzeugt keine neue Runtime und keine neue Plattform. Der Task hält ausschließlich fest:

1. was für die V1-Anfrage-/Legal-Lane bereits bestätigt und technisch belegt ist;
2. welche Betreiber-/Geschäftsentscheidungen für deren Freigabe wirklich noch fehlen;
3. welche Themen bewusst auf spätere Produktstufen verschoben bleiben;
4. welche Evidenz anschließend T008/T049/T011 zum Entblocken verwenden dürfen.

Kanonische Arbeitsdatei: `docs/business-legal-ground-truth.md`.

T057 ist **kein vollständiges V1-Launchregister**. Insbesondere T010 und `src/release/production-approvals.json` bleiben autoritativ für noch fehlende bzw. nicht freigegebene öffentliche Medien und Produktinhalte; T009/T045 führen Domain-/Deploymentgrenzen.

## Bestätigte V1-Grenze

- V1 bleibt **inquiry-only**: Eine Website-Anfrage ist keine Reservierung, keine Buchung und keine Zahlungszusage.
- Der bestehende Pfad Browser → Worker → Validierung/Turnstile → D1 → Outbox bleibt die technische Basis; seit PR #154 zwei getrennte Benachrichtigungsarten.
- D1 bleibt für Anfragen die fachliche Wahrheit; E-Mail ist nur Benachrichtigung.
- Die automatische unverbindliche Kunden-Eingangsbestätigung ist seit der V1-Entscheidung vom 05.12. ausdrücklich beschlossen, lokal getestet (PR #154), aber noch nicht produktiv aktiviert.
- Der öffentliche Build erhält keine prophylaktische Analyse-, Marketing-, Social-Embed- oder Consent-Schicht.
- Git + Codex bleibt der bevorzugte Basispfad für klassische öffentliche Inhalte, solange reale Benutzung keine Bedienlücke belegt.
- Der private Event-Fotobereich bleibt ein getrenntes Produktziel in T025 und wird nicht stillschweigend Teil des Inquiry-V1-Livegangs.
- Eine verbindliche Sofortbuchung bleibt T013 und darf nicht aus T057 abgeleitet werden.

## Noch fehlende Entscheidungen dieser Lane

Die folgenden Punkte sind echte externe Inputs. Solange sie fehlen, bleiben die jeweiligen Legal-/Privacy-/Inquiry-Production-Gates fail-closed:

1. **Betreiberidentität für Impressum und Datenschutz**
   - Name/Firma bzw. Rechtsform
   - ladungsfähige Anschrift
   - vertretungsberechtigte Person, soweit einschlägig
   - öffentliche Kontaktangaben
   - Register-/Steuer-/USt.-Angaben nur, soweit tatsächlich einschlägig und belegt

2. **Produktive Kontakt- und Betriebsziele**
   - vorgegebene Betreiber-Zieladresse `Memoraevents@outlook.com`: tatsächliche Verifikation und Postfacheingang offen
   - freigegebene Absender-/Reply-to-Regel
   - berechtigte Adminidentitäten

3. **Inquiry-Retention und Löschung**
   - konkrete Aufbewahrungsfrist für unverbindliche Anfragen
   - Lösch-/Lifecycle-Regel für erledigte, abgelehnte oder unbeantwortete Anfragen
   - Behandlung von Outbox-/Notification-Metadaten
   - Behandlung von Betreiberpostfach, Exporten und gegebenenfalls Backups innerhalb derselben Policy
   - revisionsgebundene Enforcement-Evidenz für T049

4. **Produktions-Dienstleisterinventar**
   - tatsächlich aktivierte Cloudflare-Dienste/Bindings im personenbezogenen Pfad
   - realer E-Mail-/Benachrichtigungsdienst und dessen Rolle
   - Bestätigung, dass Preview-/Entwicklungssysteme keine produktiven Anfragedaten erhalten
   - weitere Drittanbieter nur, wenn sie real eingesetzt werden

5. **Freigabe der öffentlichen Rechtstexte**
   - finale Impressumsangaben
   - finale Datenschutzinformationen auf Basis des belegten Datenflusses
   - konkrete Consent-Entscheidung auf Basis des realen Dienstleisterinventars

6. **Entscheidung über externe juristische Prüfung / Rechtstext-Service**
   - T057 behauptet weder, dass externe Prüfung erforderlich ist, noch dass sie entbehrlich ist
   - Betreiber entscheidet den Prüf-/Freigabepfad auf Basis des konkreten Risikos und geeigneter rechtlicher Primärevidenz
   - bei externer Prüfung werden Umfang, Anbieter und revisionsgebundene Freigabeevidenz dokumentiert

## Bewusst nicht als Legal-/Privacy-/Inquiry-V1-Blocker behandeln

Diese Punkte sind wichtig, werden aber nicht in diese Lane hineinerfunden:

- verbindliche Buchungs-, Reservierungs-, Zahlungs-, Storno- und Umbuchungslogik → T013/T011;
- private Eventgalerie einschließlich Upload, Downloadrechten, Widerruf, Aufbewahrung und Bildrechtsfragen → T025;
- n8n, Cloudflare Workflows oder andere Orchestrierungsplattformen → nur bei später belegtem Automationsbedarf;
- vollumfängliche AGB → erst nach bestätigten realen Vertrags- und Betriebsregeln;
- verbleibende öffentliche Medien und finale Produkttexte (keine öffentlichen Pakete/Preise in Launch-V1) → T010 und `src/release/production-approvals.json`.

## Arbeitsjournal — 2026-09-14

Vor der Mutation wurde der Livezustand frisch gelesen:

- `main` stand auf dem Merge von PR #51/T056;
- es gab keine offene PR-Lane, die für diesen Scope autoritativ weiterzuverwenden war;
- `tasks/INDEX.md`, T008, T010, T011, T027, T049, `docs/legal-privacy-baseline.md`, `src/release/production-approvals.json` und der fail-closed Inquiry-Datenpolicy-Stand wurden gegengeprüft;
- die wiederkehrenden externen Legal-/Privacy-/Inquiry-Blocker wurden als echte Doppelung bestätigt: Betreiberidentität, produktive Kontakt-/Adminziele, Retention/Löschung, reales Dienstleisterinventar und Legal-Freigabe.

Umsetzung:

- Branch `docs/t057-business-legal-ground-truth` wurde vom frisch gelesenen `main` erstellt;
- `docs/business-legal-ground-truth.md` als kanonische Entscheidungsmatrix ergänzt;
- T058 als spätere, evidenzgetriebene Automationsbewertung registriert;
- `tasks/INDEX.md` und `docs/legal-privacy-baseline.md` auf die neue Ground-Truth-Lane ausgerichtet;
- PR #55 enthält ausschließlich Dokumentations-/Taskänderungen und keine Runtime- oder Production-Mutation.

Review-Follow-up:

- Codex wies korrekt darauf hin, dass nach der autonomen Dokumentationsarbeit nur noch externe bzw. nachgelagerte Evidenz fehlt; T057 ist deshalb `blocked_external` statt `active`.
- D1–D7 werden ausdrücklich nur als Legal-/Privacy-/Inquiry-Blocker geführt; T010 und `production-approvals.json` bleiben separate Launchautorität für Public Media und Product Content.
- Eine Schwelle für externe anwaltliche Prüfung wird nicht als Projektregel erfunden; der konkrete Prüf-/Freigabepfad bleibt eine belegpflichtige Betreiberentscheidung.

Verifikationsgrenze:

- ein unabhängiger lokaler Clone/Verify war in der ausführenden Containerumgebung wegen fehlender DNS-/GitHub-Netzauflösung nicht möglich;
- deshalb bleibt gemäß `AGENTS.md` der Required-GitHub-`verify` auf dem **exakten finalen PR-Head** das kanonische Merge-Gate;
- nach dem Review-Follow-up wird der Diff erneut für Exact-Head-Review/CI eingefroren; ein Merge darf nur nach grünem Verify und aufgelösten Reviewthreads erfolgen.

## Akzeptanz

- [x] bestehende technische und fachliche Legal-/Privacy-/Inquiry-Wahrheiten sind aus T008/T011/T027/T049 dedupliziert;
- [x] `docs/business-legal-ground-truth.md` trennt `confirmed`, `decision-required` und `deferred`;
- [x] keine Retentionfrist, Rechtsform, Dienstleisterrolle, Vertragsregel oder Anwaltsschwelle wird erfunden;
- [x] T008/T049/T011 bleiben ausführende Tasks und werden nicht dupliziert;
- [x] T010/Production-Approvals bleiben als separate V1-Launchblocker sichtbar;
- [x] spätere Automationsbewertung ist als eigene Folgetask registriert;
- [x] Branch/PR und Verifikationsgrenze sind im Task-Journal dokumentiert;
- [ ] Betreiber-/Geschäftsentscheidungen in der Ground-Truth-Datei sind mit Primärevidenz befüllt;
- [ ] T008 kann die finalen öffentlichen Rechtstexte daraus ableiten;
- [ ] T049 kann daraus eine konkrete Retention-/Löschpolicy samt Enforcement-Evidenz ableiten;
- [ ] T011 kann die verbleibenden V1-Produktentscheidungen schließen bzw. bewusst auf spätere Stufen begrenzen.

## Abschlussregel

T057 bleibt `blocked_external`, bis keine für diese Lane relevante Betreiber-/Daten-/Legal-Entscheidung mehr implizit oder widersprüchlich über mehrere Tasks verteilt ist. Spätere Buchungs-/Galeriefragen und separate Content-/Media-Launchblocker dürfen danach weiterhin ausdrücklich in T013/T025/T010 verbleiben.

## Consolidation-/Freigabe-Readback — 03.11.2026

Die einheitliche Betreiber-Entscheidungsvorlage steht nun in **`docs/business-legal-ground-truth.md`, Abschnitt 6, F1–F12** und verknüpft die unveränderten D1–D7-Entscheidungen mit T010-Inhalten/Medien, T049-Retention, T009-Betrieb und T069-Inquiry. Das ist keine neue parallele Wahrheitsquelle und kein Bureau-Ticket. Die zwölf Paketstufen und der technische Stage-1-Kundenweg sind bereits real implementiert; fehlende Betreiberidentität, Empfänger-/Adminziele, Lösch-/Postfach-/Backupregeln, Dienstleister-Readback, Rechtstexte und öffentliche Medienfreigaben bleiben `blocked_external`.

Ausführungsregel: fehlende externen Daten **nur an F1–F12** nachpflegen, vorhandene technische Tatsachen nicht erneut erfragen, keine privaten Admin-/Postfach- oder Secretwerte im öffentlichen Repo. T057 wird erst nach dokumentierten Entscheidungen und fachlicher Übernahme in T008/T049/T011 geschlossen. Bis dahin keine Änderung der produktiven Sendesperre.
