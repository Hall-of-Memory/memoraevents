# Deployment- und Handover-Runbook

Stand: 2026-12-06 (Stage-1-Historie und Stage-2-Vertrag)

Dieses Runbook trennt zwei Stufen:

1. **Domain-Arbeitsstand:** die gepflegte MEMORA-EVENT-Website ist unter `https://memoraevents.de` erreichbar und wird dort weiterentwickelt; sie bleibt bis zur inhaltlichen/rechtlichen Freigabe `noindex` und das produktive Anfrageformular bleibt fail-closed.
2. **Vollständige V1-Produktion:** Anfrage-Worker, Turnstile, Access, D1, Email-Binding und finale Recht-/Inhaltsfreigaben werden erst nach den Gates aus T008/T010/T011 aktiviert.

Die korrigierte Kundenentscheidung vom 30.09.2026 setzt `memoraevents.de` als neue Primärdomain und autorisiert Stufe 1. Sie ist keine pauschale Freigabe neuer kostenpflichtiger Dienste oder der Backend-Stufe 2.

## 1. Aktuelle Kundeninfrastruktur

- Produktions-/Primärdomain: `https://memoraevents.de`
- Registrar/DNS: kundeneigen bei INWX
- autoritative Nameserver zum Stand 01.10.2026: `quentin.ns.cloudflare.com`, `tia.ns.cloudflare.com`
- Apex: Worker-Custom-Domain auf `hall-of-memory`; öffentliche Resolver liefern Cloudflare-Anycast statt des früheren INWX-A `185.181.104.242`
- `www.memoraevents.de`: proxied Cloudflare-DNS + Single Redirect `302` auf den Apex, Pfad/Query erhalten
- Wildcard `*`: A `185.181.104.242`
- aktuell keine Apex-MX/TXT/CAA- oder `_dmarc`-TXT-Records; Parent-DS leer
- kanonisches Source-Repo: `Hall-of-Memory/memoraevents`
- `main`: PR-geschützt, Required Check `verify`, Admin-Enforcement, Conversation Resolution, kein Force-Push/Branch-Löschen
- GitHub Pages: nur Übergangs-Fallback, nicht Produktionsplattform
- Cloudflare: vorgesehene produktive Auslieferung; bestehender Worker `hall-of-memory` ist Zielruntime
- Cloudflare-Zone `memoraevents.de`: Plan `Free Website`, Status `active`; Worker-Custom-Domain an Production/`hall-of-memory` gebunden; Ruleset `d0e0eb3bf2964c0da4c790db1b753fd4` kanonisiert `www` temporär auf den Apex
- frühere Zwischen-Domain `memoraevent.de`: bei INWX `DELETE SCHEDULED`; Löschung am 30.09.2026 durch `aram222` angefordert, daher kein Legacy-Redirect und kein Storno durch den Operator

T061 ist die operative Wahrheit für den Domain-Cutover. T045/T059/T060 bleiben historische Evidenz der früheren Domainpfade.

## 2. Öffentlicher Buildvertrag

Öffentliche, nicht geheime Buildwerte:

| Name | Vertrag |
|---|---|
| `PUBLIC_SITE_URL` | für den Domain-Build exakt `https://memoraevents.de`, ohne Pfad/Query/Fragment |
| `PUBLIC_INQUIRY_API_URL` | leer, solange Stufe 2 nicht aktiviert ist; später relative Same-Origin-Route oder vollständiger HTTPS-Endpunkt |
| `PUBLIC_TURNSTILE_SITE_KEY` | leer, solange Stufe 2 nicht aktiviert ist; später öffentlicher produktiver Site-Key |
| `PUBLIC_WHATSAPP_NUMBER` | nur bestätigte Business-Nummer; sonst leer |

Solange Inhalte/Legal noch Entwurfsstand sind, bleibt `noindex` bewusst erhalten. Das ist für die Arbeitsdomain kein Fehler.

`public/_redirects` enthält keine aktive Root-Regel mehr. Der kanonische öffentliche Einstieg `https://memoraevents.de/` liefert die bestehende Homepage unmittelbar aus; QR-Code und Produkt-/Anfrage-Rücklinks nutzen die Domainwurzel. Der historische Designpfad `/demo/` bleibt erreichbar und immer noindex. Die separate GitHub-Pages-Vorschau behält ihren eigenen Artefaktvertrag.

Die Root-Umstellung allein ändert weder Launchstatus noch Legal-/Medien-/Datenpolicy-Freigaben. Vor Stage 2 gibt es keine sendefähigen Kontaktfelder oder Mock-Submits. Die Homepage zeigt den Vorschauhinweis anhand derselben Anfragefreigabe wie das Formular.

## 3. Stufe 1 — Domain-Arbeitsstand

Vor Mutation:

- exakten Git-Commit und sauberen Worktree lesen;
- authentifizierten INWX-Provider-Readback für Domainstatus, vollständige DNS-Zone/Inventur, Nameserver und DNSSEC durchführen; öffentliche DNS-Stichproben allein sind kein Vollständigkeitsnachweis;
- `npm ci` und `npm run verify` grün;
- Domain-Build mit `PUBLIC_SITE_URL=https://memoraevents.de` erzeugen;
- `dist/_redirects` auf das Fehlen aktiver Redirectregeln prüfen;
- keine Secrets oder produktiven Backend-Platzhalter im Artefakt;
- **vollständigen autoritativen INWX-DNS-Zonenstand** vor jeder Nameservermutation inventarisieren/exportieren: alle Ownernamen/Subdomains, Recordtypen, Werte, Prioritäten und TTLs; mindestens `A`, `AAAA`, `CNAME`, `MX`, `TXT` (einschließlich SPF/DKIM/DMARC/Verifikationen), `SRV` und `CAA`; aktuelle `NS`/`SOA` separat dokumentieren;
- DNSSEC/DS-Status beim Registrar separat read-backen. Bei aktivem DNSSEC darf der Nameserverwechsel nicht erfolgen, solange ein alter/inkompatibler DS die neue Delegation validierungsfehlerhaft machen würde; die zum Umschaltzeitpunkt gültige INWX-/Cloudflare-Migrationsprozedur wird live gelesen und revisionsgebunden protokolliert;
- im kundeneigenen Cloudflare-Kontext Account/Zone, Tarif und tatsächlich verlangte Nameserver/Custom-Domain-Konfiguration lesen;
- **vor dem Nameserverwechsel** sämtliche weiterhin benötigten nicht-provider-spezifischen RRsets aus dem INWX-Snapshot in Cloudflare anlegen/importieren. Mail-/Verifikationsrecords (`MX`, zugehörige `A`/`AAAA`, `TXT`, `SRV`) bleiben DNS-only; nur bewusst gewählte Webrecords dürfen proxied werden;
- den normalisierten INWX-Snapshot und die Cloudflare-Zone recordweise vergleichen. Abgesehen von bewusst dokumentierten providerbedingten `NS`/`SOA`-/Proxy-Unterschieden darf kein benötigter Record fehlen oder unerklärt abweichen. `CAA` muss mit der vorgesehenen TLS-Zertifikatsausstellung vereinbar sein; bei Unklarheit bleibt der Cutover blockiert;
- vollständigen Zonen-Snapshot, DNSSEC-Ausgangszustand und vorherige Nameserver als Rollbackevidenz außerhalb von Secrets protokollieren. Die bekannten Apex-`A`- und `www`-Records allein sind ausdrücklich **kein** vollständiger DNS-Sicherungsnachweis.

### Maschinenlesbares Vollzonen-/DNSSEC-Gate

Die Provider-Sicherung wird vor dem Nameserverwechsel nicht nur textuell, sondern mit `scripts/dns-zone-cutover.mjs` fail-closed geprüft. Das Werkzeug erwartet zwei **vollständige, lokal bereitgestellte JSON-Snapshots**; es ruft keinen Provider auf und nimmt selbst keine DNS-Mutation vor. Ein `complete: true` ist dabei eine vom Provider-Export zu belegende Eingangsbehauptung und ersetzt nicht den Nachweis, dass der Export tatsächlich vollständig war.

Quellsnapshot INWX:

```json
{
  "schemaVersion": 1,
  "provider": "inwx",
  "zone": "memoraevents.de",
  "complete": true,
  "capturedAt": "<ISO-8601 mit Zeitzone>",
  "dnssec": { "dsRecords": [] },
  "records": [{ "name": "@", "type": "A", "ttl": 3600, "values": ["..."] }]
}
```

Zielsnapshot Cloudflare:

```json
{
  "schemaVersion": 1,
  "provider": "cloudflare",
  "zone": "memoraevents.de",
  "complete": true,
  "capturedAt": "<ISO-8601 mit Zeitzone>",
  "dnssec": { "migrationReady": false },
  "proxiedWebOwners": ["@", "www"],
  "allowedWebValueChanges": [],
  "allowedTargetAdditions": [],
  "records": [{ "name": "@", "type": "A", "ttl": 300, "values": ["..."], "proxied": true }]
}
```

Für beide Snapshots sind `NS` und `SOA` am Zonenapex als Authority-Evidenz Pflicht; nur diese Apex-RRsets werden anschließend als providerverwaltete Unterschiede vom Inhaltsvergleich ausgenommen. Delegierte oder sonstige subdomainbezogene `NS`/`SOA` bleiben regulärer Vergleichsinhalt. Absolute Recordnamen außerhalb der deklarierten Zone werden abgewiesen. `capturedAt` muss ISO-8601 mit expliziter Zeitzone sein. Ein Snapshot darf für eine Cutover-Entscheidung höchstens sechs Stunden alt sein, und Quell-/Zielsnapshot dürfen höchstens eine Stunde auseinanderliegen. Für Cloudflare müssen `A`/`AAAA`/`CNAME` explizit `proxied: true|false` tragen. Jeder tatsächlich proxied Web-Owner muss zusätzlich in `proxiedWebOwners` ausdrücklich freigegeben sein; damit können etwa `imap`, `autodiscover` oder Verifikations-CNAMEs nicht allein deshalb proxied passieren, weil sie kein direktes `MX`-/`SRV`-Ziel sind. Ungenutzte Proxy-Freigaben blockieren. Von `MX` oder `SRV` referenzierte Ziele müssen unabhängig davon DNS-only bleiben. Alle übrigen RRsets werden owner-/typgebunden verglichen. TTL-Abweichungen sind sichtbar, aber allein nicht blockierend. Bewusste Webzieländerungen sind nur für `A`/`AAAA`/`CNAME` über `allowedWebValueChanges` mit begründetem Eintrag zulässig; Mail-/SRV-Ziele können darüber nicht freigegeben werden, und ungenutzte Freigaben blockieren. Providerbedingt erst nach der Delegation notwendige zusätzliche Mail-/Verifikations-RRsets dürfen ausschließlich als explizite `allowedTargetAdditions` aufgenommen werden; zulässig sind nur DNS-only `TXT` oder nicht-proxied `CNAME`, jeweils mit Begründung. Die Freigabe muss exakt einen nur in Cloudflare vorhandenen RRset binden; fehlende, bereits in INWX vorhandene, proxied oder typfremde Freigaben blockieren. Existieren im INWX-Snapshot DS-Records, bleibt das Gate rot, bis `dnssec.migrationReady=true` revisionsgebunden belegt ist.

Prüfung:

```sh
node scripts/dns-zone-cutover.mjs <inwx-snapshot.json> <cloudflare-snapshot.json>
```

Nur Exit-Code `0` **und** `passed: true` gelten als PASS. Der Report bindet beide normalisierten Vollsnapshots über SHA-256, nennt Recordschlüssel und Fehlerklassen, gibt aber absichtlich keine RRset-Werte, TXT-Verifikationstokens, Freigabegründe oder sonstigen DNS-Inhalt wieder. Auch Datei-/JSON-Parsefehler werden nur generisch gemeldet, damit malformed Snapshots keine Tokenfragmente über Parserdiagnosen in Logs tragen. Die vollständigen Snapshots können solche Werte enthalten und werden deshalb nicht ins Repository committed, sondern ausschließlich in einem freigegebenen Evidenz-/Rollbackpfad außerhalb von Git gehalten.

### Vollzogener Stage-1-Cutover — 2026-10-01

Der oben beschriebene Ablauf ist für `memoraevents.de` vollständig durchlaufen:

- Vollzonen-/DNSSEC-Gate PASS;
- INWX-Delegation auf `quentin.ns.cloudflare.com` / `tia.ns.cloudflare.com`;
- Cloudflare seit `2026-10-01T04:42:50.559740Z` `active`;
- Worker-Custom-Domain aktiv;
- Worker-Version `077c864f-3e7c-433f-94c5-a7597a90de70`;
- Apex `302 -> /demo/`, Demo/Rahmen HTTP 200;
- Live-`/demo/` SHA-256 `27fe8a420e4829880607caa2d665f2a703ff6041997ec401622a1064f58e0ddd`, identisch zum geprüften Artefakt;
- Security Header und `noindex,nofollow` grün;
- `www`-Redirect `302`, Pfad/Query erhalten.

Der lokale Heim-PC-Resolver kann während TTL-Nachlauf noch alte INWX-Antworten cachen; maßgeblich sind autoritative Cloudflare-DNS-Antworten und öffentliche Resolver.

Dann:

1. statische Site revisionsgebunden nach Cloudflare deployen;
2. Deployment auf dem Cloudflare-Standardhost read-backen;
3. Cloudflare-Zonenbestand gegen den vollständigen INWX-Snapshot vergleichen und den Vergleich als `PASS` binden; DNSSEC/DS-Preflight muss ebenfalls `PASS` sein;
4. die von Cloudflare tatsächlich ausgegebenen Nameserver revisionsgebunden lesen;
5. **erst bei bestandenem Vollzonen- und DNSSEC-Gate** bei INWX auf diese externen Cloudflare-Nameserver umstellen;
6. Cloudflare-`Active` abwarten und erst dann `memoraevents.de` als Custom Domain an das geprüfte Deployment binden;
7. DNS-Propagation, vollständige öffentliche Record-Stichprobe (insbesondere Web + Mail/Verifikation) und TLS abwarten/read-backen;
8. `https://memoraevents.de/` muss direkt HTTP 200 liefern, ohne Weiterleitung nach `/demo/`;
9. `/demo/` und `/demo/rahmen/` müssen HTTP 200 liefern und die erwarteten Assets laden;
10. `www` erhält eine explizite Redirect-/Canonical-Strategie;
11. Desktop/Mobil-Browserreadback durchführen.

Bei irgendeinem unklaren externen Write-Ausgang: keine Wiederholung ohne Provider-Readback.

## 4. Stufe 2 — Anfrage/Admin-Produktion

Erst nach Entblockung von T008/T010/T011:

| Art | Name | Zweck |
|---|---|---|
| D1-Binding | `DB` | autoritative Anfragen und Benachrichtigungs-Outbox |
| Rate-Limit-Binding | `PUBLIC_ROUTE_LIMITER` | grobes Limit des öffentlichen Endpunkts |
| Rate-Limit-Binding | `PUBLIC_ACTOR_LIMITER` | gehashte normalisierte Empfänger-E-Mail, produktübergreifend |
| Email-Binding | `NOTIFY_OWNER` | Betreiberbenachrichtigung, ausschließlich verifizierte Zieladresse |
| Email-Binding | `NOTIFY_CUSTOMER` | reine Kunden-Eingangsbestätigung, nur verifizierte Absenderadresse |
| Cron | `*/5 * * * *` | bis zu 20 noch nicht beanspruchte Outbox-Einträge übernehmen |
| Secret | `TURNSTILE_SECRET_KEY` | serverseitiger Turnstile-Secret-Key |
| Variable | `SPIKE_MODE` | exakt `production` |
| Variable | `ACCESS_TEAM_DOMAIN` | kundeneigene Access-Team-Domain |
| Variable | `ACCESS_AUD` | Audience der Access-Anwendung |
| Variable | `NOTIFY_TO` | verifizierte Betreiber-Zieladresse |
| Variable | `NOTIFY_FROM` | verifizierte Absenderadresse |
| Variable | `PUBLIC_SITE_ORIGIN` | exakt `https://memoraevents.de` |

`ACCESS_JWKS_JSON` und `SMOKE_LIMITER` bleiben ausschließlich lokale Testkonfiguration. Die Vorlage `spikes/inquiry-worker/wrangler.production.example.jsonc` darf mit Platzhaltern nie produktiv deployt werden. Die tatsächliche kundengebundene Laufzeitkonfiguration heißt exakt `spikes/inquiry-worker/wrangler.production.jsonc`, ist in `.gitignore` ausgeschlossen und darf weder Secrets noch `REPLACE_WITH_*`-/`example.invalid`-/`local-only`-Werte enthalten.

Die private Produktionskonfiguration verwendet die strikte JSON-Teilmenge von JSONC (keine Kommentare oder nachgestellten Kommata). Der Sender muss im Kundenkonto verifiziert und für beide Bindings explizit erlaubt sein, das Betreiber-Binding ausschließlich auf `NOTIFY_TO` begrenzt bleiben. Der Kundenversand erfordert für beliebige Empfänger einen geeigneten Workers-Paid-Tarif oder einen separat autorisierten, getesteten Anbieterwechsel. Keine Tarifänderung ohne Freigabe.

Die Produktionskonfiguration wird einmalig aus der Beispielvorlage erzeugt und vollständig mit den im Kundenkonto read-backbaren Ressourcenwerten befüllt. Vor jedem produktiven Worker-Dry-Run gilt fail-closed:

```sh
rg -n 'REPLACE_WITH|example\.invalid|local-only' spikes/inquiry-worker/wrangler.production.jsonc
npm run dry-run:worker:production
```

Der `rg`-Schritt muss **ohne Treffer** enden. `npm run dry-run:worker:production` bindet ausdrücklich `--config spikes/inquiry-worker/wrangler.production.jsonc`; der normale lokale `npm run dry-run:worker` gegen `spikes/inquiry-worker/wrangler.jsonc` ist **kein** Produktionsnachweis. Secrets werden weiterhin ausschließlich über den Plattform-Secretstore gesetzt und deshalb nicht durch den JSONC-Dry-Run transportiert.

Reihenfolge Stufe 2:

1. D1-/Worker-/Access-/Turnstile-/Email-Ressourcen im Kundenkonto inventarisieren und Kosten/Limits bestätigen.
2. `spikes/inquiry-worker/wrangler.production.jsonc` aus der Beispielvorlage erzeugen bzw. die vorhandene lokale Datei gegen den Kunden-Readback abgleichen; alle Platzhalter müssen ersetzt sein. Noch **vor jedem D1-Write** den gebundenen `DB`-Eintrag gegen die tatsächlich gewünschte Remote-D1 im Kundenkonto lesen.
3. Exakt `npm run dry-run:worker:production` ausführen und den Output auf die erwarteten produktiven Bindings prüfen. Der Dry-Run muss denselben `DB`-Binding-Namen und dieselbe produktive Konfiguration zeigen, die in den folgenden D1-Befehlen verwendet werden.
4. Erst jetzt D1 sichern und migrieren. Bei einer bereits bestehenden D1 zunächst `wrangler d1 export DB --remote --config spikes/inquiry-worker/wrangler.production.jsonc --output <approved-backup-path>` ausführen. Danach `wrangler d1 migrations list DB --remote --config spikes/inquiry-worker/wrangler.production.jsonc` lesen und offene Migrationen kontrolliert mit `wrangler d1 migrations apply DB --remote --config spikes/inquiry-worker/wrangler.production.jsonc` anwenden. Bei einer frisch angelegten leeren D1 entfällt nur der Export, nicht der configgebundene Migrations-Readback.
5. Secrets ausschließlich im Plattform-Secretstore und **configgebunden an den Inquiry-Worker** setzen. Für Turnstile exakt `wrangler secret put TURNSTILE_SECRET_KEY --config spikes/inquiry-worker/wrangler.production.jsonc` verwenden; ein configloser Secret-Befehl aus dem Repository-Root ist verboten, weil er sonst den statischen Site-Worker aus `wrangler.jsonc` treffen kann. Danach den Secret-Binding-Status des Inquiry-Workers read-backen, ohne den Secretwert offenzulegen.
6. Erst danach exakt dieselbe Konfiguration revisionsgebunden deployen: `wrangler deploy --strict --config spikes/inquiry-worker/wrangler.production.jsonc`.
7. Health, CORS, Access, D1 und Outbox read-backen.
8. **Vor jedem Stage-2-Site-Build** den direkten Root-Einstieg und die CTA-Navigation zu `/anfrage/` revisionsgebunden prüfen. Die frühere Stage-1-Regel `/ /demo/ 302` darf nicht wieder aktiv werden; die Anfrage bleibt bis zur vollständigen Freigabe gesperrt. Ein bloßes Setzen von API-URL und Turnstile-Key reicht ausdrücklich nicht.
9. Vor dem Commit, der `launchStatus=production` setzt, die Release-Inputs für den vertrauenswürdigen `main`-Push binden: Repository-Variable `PRODUCTION_INQUIRY_API_URL`, Repository-Variable `PRODUCTION_TURNSTILE_SITE_KEY` und Actions-Secret `PRODUCTION_WORKER_CONFIG_JSON` mit dem revisionsgebunden geprüften Inhalt von `spikes/inquiry-worker/wrangler.production.jsonc`. Diese Werte werden nicht in Pull-Request-Jobs injiziert. Fehlen sie auf `main`, scheitert der Production-Build fail-closed und Pages deployt nicht.
10. Erst nach diesem Routing-Readback `npm run check:production-readiness` ausführen und die Site mit API-URL und Turnstile-Site-Key bauen – ausschließlich über `npm run build`. Sobald `launchStatus=production` gesetzt ist, führt `npm run build` denselben Readiness-Check automatisch vor Astro aus und bricht bei jedem fehlenden Beleg fail-closed ab. Der ausgelieferte Primärpfad muss jetzt ein freigegebenes `data-inquiry-form`, Turnstile und die verbindliche Datenschutz-Einwilligung enthalten; die Stage-1-Markierung `data-demo-inquiry-disabled` darf auf dem Primärpfad nicht mehr die Anfrage ersetzen. Der GitHub-Pages-Build bleibt davon bewusst getrennt: Er ist der Kanal `github-pages-preview`, nutzt seine Preview-Origin und ist kein Produktionsdeploy. Nur der kanonische Build-Origin `https://memoraevents.de/` darf nach Freigabe indexierbar und anfragefähig werden. Vor dem Production-Statuswechsel die tatsächlichen Workers-Builds-Trigger authentifiziert prüfen: `main` nutzt `npm run build` und die echten Release-Inputs (inkl. privater Worker-Konfiguration); Preview-Branches nutzen `npm run build:verification` ohne produktive Origin-/Inquiry-Werte und ausschließlich den Preview-Deploy-Befehl. Cloudflare unterstützt pro Trigger eigene Buildbefehle und Buildvariablen ([Builds API](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/), Stand 06.12.2026). So bleibt die strikte Production-Build-Sperre unangetastet, statt sie für Preview-Builds aufzuweichen. Fehlender Account-Readback bleibt ein Launchblocker; die tatsächliche Trigger-Konfiguration ist nicht behauptet.
11. Die Site ausschließlich über `npm run deploy` deployen und danach den vollständigen Browser-Smoke ausführen. Dieser Befehl erzwingt nochmals den strikten Production-Readiness-Check und einen frischen gegateten Build, bevor Wrangler deployen darf; ein direkter `wrangler deploy` aus dem Repository-Root ist kein freigegebener Produktionspfad.

## 5. Verifikation

Kanonischer lokaler Volltest:

```sh
npm ci
npm run verify
```

Für den Stage-1-Domain-Build zusätzlich:

```sh
PUBLIC_SITE_URL=https://memoraevents.de npm run build
```

Stage 1:

- Build erfolgreich;
- `_redirects` enthält keine aktiven Regeln; `/` liefert die Homepage direkt;
- `/` bleibt im Entwurfsstatus `noindex`; `/demo/` bleibt unabhängig vom Launch dauerhaft `noindex`;
- statischer Arbeitsstand behauptet kein funktionsfähiges produktives Anfrageformular;
- keine Secrets in `dist/` oder Buildlogs.

Stage 2 aktiviert ausschließlich den bereits vorbereiteten direkten Root-/Anfragepfad nach vollständiger Freigabe. Der Build ist zu verwerfen, wenn `dist/_redirects` die alte Stage-1-Root-Weiterleitung enthält oder der primäre Anfragepfad nicht aktiv ist.

## 6. Produktions-Readback

Stufe 1:

- DNS/Nameserver entsprechen dem dokumentierten Ziel;
- HTTPS-Zertifikat gültig;
- `/` → HTTP 200 direkt, keine Demo-Weiterleitung;
- `/demo/` und `/demo/rahmen/` → HTTP 200;
- Logo, Eventbild, Styles, Frame-Assets und Navigation laden;
- Mobile/Desktop-Basis funktioniert;
- `noindex` bleibt bis zur Launchfreigabe erhalten.

Stufe 2 zusätzlich:

- `/` liefert die Homepage direkt und führt über die CTAs zur tatsächlich aktiven `/anfrage/`;
- der primäre öffentliche Anfragepfad enthält ein aktives Formular mit API-Ziel, Turnstile und Datenschutz-Einwilligung und kann eine kontrollierte Testanfrage übermitteln;
- `GET /health` des Anfrage-Workers liefert `ok: true` und `mode: production`;
- `__spike`-Routen sind nicht erreichbar;
- fremder Origin wird abgewiesen;
- Admin ohne gültigen Access-JWT wird abgewiesen;
- kontrollierte Testanfrage erzeugt genau die erwartete D1-/Outbox-Wirkung, keine Reservierung, genau zwei separate Outbox-Einträge, Betreiber- und Kunden-Eingangsbestätigung jeweils im realen kontrollierten Empfängerpostfach; ein Provider-Message-ID ist kein Zustellnachweis;
- Datenschutz-/Löschregel wird eingehalten.

## 7. Rollback

Vor DNS- und Deployment-Mutationen immer den vorherigen Zustand protokollieren.

- Sitefehler: auf vorherige Cloudflare-Version zurückrollen und Readback wiederholen.
- Domainfehler: INWX-DNS/Nameserver auf den protokollierten vorherigen Zustand zurücksetzen; TTL und Zertifikat erneut lesen.
- Workerfehler in Stufe 2: vorherige Worker-Version aktivieren; Health, Access und D1 read-only prüfen.
- D1-Migrationen haben kein automatisches Down-Skript; künftige destruktive Migrationen brauchen vorab einen eigenen Restore-/Forward-Fix-Plan.

## 8. Eigentum, Repo-Sichtbarkeit und Übergabe

- Registrar, Domain, Cloudflare-Account/Zone, Billing und produktive Ressourcen bleiben kundenkontrolliert.
- Persönliche Entwicklerkonten dürfen kein dauerhafter Single Point of Failure sein.
- Das GitHub-Repo liegt bereits unter Kundenhoheit.
- Das Source-Repo soll langfristig so privat wie sinnvoll sein; eine Sichtbarkeitsänderung darf aber nicht unbemerkt den `main`-Schutz entfernen.
- Keine kostenpflichtige GitHub-Aufwertung ohne ausdrückliche Freigabe.
- Private Eventfotos, Kundendaten, Secrets und nicht öffentliche Source-Master bleiben unabhängig von der Repo-Sichtbarkeit außerhalb von Git.
- GitHub Pages wird nach erfolgreichem Domain-Cutover aus der Primärrolle entfernt.

## 9. Kosten

Free-Tiers und Preise sind keine dauerhafte Zusage. Vor Aktivierung neuer Plattformressourcen werden die aktuellen Dashboard-/Vertragswerte im Kundenkonto gelesen. Kostenpflichtige Zusatznutzung wird nur nach ausdrücklicher Freigabe aktiviert.
