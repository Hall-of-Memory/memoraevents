---
id: T010
status: blocked_external
priority: P0
dependencies: []
---
# Kundeneingaben einarbeiten

## Kundenstand — 2026-08-13 / Public-Grenze 2026-08-22

- Der Kunde hat die Hall-of-Memory-Grafiken selbst beauftragt.
- Die ursprünglichen Designer-Originale und das Quellen-ZIP bleiben privat als Projekt-/Recovery-Evidenz erhalten und werden nicht in die neue öffentliche Git-Historie übernommen.
- Für die Website sind drei unveränderte Web-Exports hashgebunden:
  - `public/brand/hall-of-memory-logo-primary.svg` — `76f3055f5e16081ad58b555263b4a92dec5fc52a87abe238c8f8c6459f573c13`
  - `public/brand/hall-of-memory-logo-dark.jpg` — `4bf4bd0a524af72cc7a9375531e1a00f9d385d62318666fb662aef5f3f040c22`
  - `public/brand/hall-of-memory-logo-light.jpg` — `7bd29e4f79b830ea6c97a75118098abfc36a70d616bfba8093b8f01253211c3e`
- Designerdateien werden nicht verändert, nachgezeichnet, umgefärbt oder gefiltert.
- Logo-/Markenmaterial darf nicht als Event-/Produktfotografie eingesetzt werden.

## Bereits umgesetzt

- ursprüngliches Kundenquellenpaket privat und hashgebunden als Recovery-Evidenz erhalten
- öffentliche Weblogoassets byteidentisch an die bestätigten Designer-Exports gebunden
- öffentliche Repository-Grenze so geändert, dass `.ai`, `.pdf`, ZIP und sonstige Arbeitsquellen nicht für GitHub Pages/Codex veröffentlicht werden müssen
- Logo und Eventfotografie im Layout sauber getrennt
- konsolidierte Kundenanforderungen in `docs/customer-requirements.md` geführt

## Fehlt weiterhin

- Originalbilder / freigegebenes Galerie-, Produkt- und Eventmaterial
- gegebenenfalls freigegebenes kurzes Hero-Video
- angekündigte zusätzliche Referenz-Websites
- finale Texte
- echte Hall-of-Memory-WhatsApp-Businessnummer
- produktives Kontaktziel / Betreiberadresse für Anfragen

## Akzeptanz nach weiterer Zulieferung

- echte Produkt-/Eventbilder mit korrekten Formaten, Alt-Texten, responsiven Größen und Performance-Budgets integrieren
- Paketnamen, Leistungen, Preise und Texte nur aus bestätigten Kundendaten übernehmen
- echte WhatsApp-Businessnummer erst nach bestätigter Zulieferung aktivieren
- neue Referenzen nur als Inspiration analysieren; keine fremden Texte, Bilder oder eigenständigen Gestaltungselemente kopieren

## Entblockt durch

Lieferung beziehungsweise Bestätigung der noch fehlenden Originaldaten. T010 bleibt bis dahin `blocked_external`.

## Abgleich mit dem aktuell integrierten MEMORA-Angebot — 03.11.2026

**Überholte Fehlbestände korrigiert:** Die zwölf von Kunden ausdrücklich gewählten Fotobox-/Fotospiegelpakete sind bereits seit PR #82 (`8441a32bfb73380ba87898309e5d201fdf82ca36`) integriert und durch PR #113 im Kundenweg getestet. Die kanonische Domain `memoraevents.de` ist seit T061 aktiv. Das aktuelle MEMORA-Original-SVG `public/brand/memora-event-logo.svg` wurde mit PR #81 (`41bf800ad086466ea5bfe266928eca16a26e884d`) integriert; die obigen älteren Hall-of-Memory-Assets bleiben ausschließlich historische Quellbelege. Gerätefotos T066 wurden auf ausdrücklichen Kundenwunsch durch Illustrationen T067 ersetzt; kein Reaktivierungsauftrag.

**Tatsächlich verbleibende externe Inputs:** abschließende Freigabe der heute öffentlich sichtbaren Medien einschließlich Nutzungs-/Persönlichkeitsrechten (besonders Magazinbox-Familienfoto, weiterhin nicht ohne Rechte veröffentlichen); finale Produkttexte und Darstellung tatsächlich angebotener Leistungen; ausdrückliche Produktinhaltsfreigabe einschließlich der zwölf bereits umgesetzten Preisstufen; bestätigter öffentlicher Betreiberkontakt sowie tatsächliche Empfänger-/Absender-/Adminziele über T057. Falls weitere Eventbilder oder ein Hero-Video eingesetzt werden sollen, erst nach Lieferung und Freigabe. Eine angekündigte, nicht zwingende Referenzseite ist **kein Stage-2-Blocker**.

Die kanonische Antwortvorlage für Betreiberangaben, reale Dienstleister und Medien-/Produktfakten befindet sich gesammelt in `docs/business-legal-ground-truth.md`. `src/release/production-approvals.json` bleibt bis zur expliziten belegten Freigabe `false`; T010 bleibt `blocked_external`. Keine fiktiven Kontaktdaten, Preis-Extras oder Bildrechte einsetzen.

## Teilfreigabe Produktfotos — 05.12.2026

Der Nutzer hat im Projektchat die Veröffentlichung der zwei konkret bereitgestellten Produktfotos ausdrücklich freigegeben („die produktfotos kannst du veröffentlichen“); die zweite Aufnahme zuvor ausdrücklich dem Fotospiegel zugeordnet. Nur folgende optimierte WebP-Exporte (945 × 1182 px, ohne EXIF/IPTC/XMP) werden öffentlich integriert:

- `public/products/fotobox.webp` — `8a5173ac3cef8b26477b026d6ab2cfcb2c60a7117b3c1c721a3707a2e7e3ed52` (85.444 Bytes).
- `public/products/fotospiegel.webp` — `e15c4d10a3126681894f532b454892c1e44ce6b860c057d4accf609c020eddb3` (95.674 Bytes; kundenseitig zugeordnete Hochzeitskulisse, beschreibender Alt-Text ohne zusätzliche Gerätebehauptung).

Die Fotos erscheinen auf den zwei aktiven Produktkarten und den jeweiligen Detailseiten; vollständiges Bild, keine Retusche, Lazy-Loading auf der Landingpage. Andere Motive, private Quellen, Familienbilder und Eventmedien sind nicht von dieser Freigabe erfasst. Globale `publicMedia`-Freigabe bleibt deshalb unverändert false, ebenso Rechts-, Produktinhalts- und Anfragefreigaben. T010 bleibt für die übrigen Eingaben offen.

## Nach dem Launch
Die bestätigte Zuordnung des zweiten Fotos zum Fotospiegel bleibt unverändert; die öffentliche Bildunterschrift bezeichnet die festliche Kulisse ohne eine nicht sichtbare Gerätebehauptung. Aussagekräftigeres Foto des Fotospiegels in Benutzung und autorisierte Eventbilder vom 12.12.2026 als spätere Ergänzung. Weitere Bilder, Video und Kundenstimmen nicht als notwendige V1-Medien behandeln, sofern die tatsächlich verwendeten Medien rechtmäßig freigegeben sind. Historische öffentliche Preise/Pakete sind seit dem V1-Scope vom 05.12.2026 überholt.

## Korrektur der Produktzuordnung — 06.12.2026
Aram hat ausdrücklich korrigiert: Das bisher als Fotospiegel bezeichnete Foto zeigt die Magazinbox. Die vorhandene Publikationsfreigabe der zwei Fotos bleibt bestehen, die Zuordnung wird korrigiert: `public/products/magazinbox.webp` ist byteidentisch mit dem bisherigen falsch bezeichneten Asset. Fotospiegel verwendet bis zum Eingang eines echten Produktfotos die klar gekennzeichnete bestehende Illustration; Magazinbox bleibt ausschließlich Ausblick, nicht anfragbar. Keine erfundenen Produktfotos. Abnahme: korrekte Bildzuordnung auf Root, Demo und Produktseiten, keine alte falsch benannte Datei im Build, unveränderter Anfrageumfang. Echtes Fotospiegelfoto bleibt extern offen.
- Testnachweis: Node 22.23.4, `npm ci`; Verify zunächst 22/23 PASS, allein die alte Foto-Pflicht für beide Produkte im visuellen Test scheiterte (Task `ebd7c83317034ecc9fa07c67`). Visueller Vertrag korrigiert: echte Magazinbox/Fotobox laden, Fotospiegel-Illustration mit Kennzeichnung, korrekte Geometrie und unveränderte Kundenwege. Gezielter visueller Test PASS, 4 Breiten, 24 Screenshots (Task `865171ad180848bb99fca6a1`). CI entscheidet über den finalen vollständigen Verify.

## Echtes Fotospiegelfoto — 06.12.2026
Aram bestätigt im WhatsApp-Chat drei eindeutige Zuordnungen: Spiegel (neues Foto), Magazin (zweite ältere Aufnahme), Fotobox (ältere Aufnahme mit Ringlicht). Fotobox und Fotospiegel sind die beiden aktuellen Angebote; Magazinbox bleibt Ausblick, nicht anfragbar. Der Nutzer beauftragt ausdrücklich die Aktualisierung mit dem neuen Original. Quelle `WhatsApp Image 2026-12-06 at 14.48.03.jpeg` aus dem angegebenen Heim-PC-Ordner, SHA256 `565ba80fe62c3e877d9db3e24e3d401974b5587fa42f1d93fbec591d1a4b0db5`, 945×2048. Nur schwarze WhatsApp-Ränder entfernt (oben 394 px, unten 393 px), WebP ohne EXIF/IPTC/XMP, 945×1261, 83.904 Bytes, SHA256 `0fc44f50fcfc7ed0afff39d04cb0101e90308d18d2aa5464c3bcbae9af7c8236`. Original unverändert, keine künstliche Bildbearbeitung. `public/products/fotospiegel.webp` ist nun das echte Foto; `fotobox.webp` und `magazinbox.webp` bleiben byteidentisch. Die vorläufige Illustration und deren Hinweis entfallen. PR #163 hat die frühere Falschzuordnung bereits erfolgreich live korrigiert (Main ba1c82e, 40/40 Browserchecks). Neue Abnahme: drei korrekt zugeordnete Bilder, nur zwei anfragbare Produktoptionen. Globale Launchfreigaben bleiben unverändert.
- Node 22.23.4, `npm ci` ohne bekannte Vulnerabilities; kanonischer Verify 23/23 PASS einschließlich Quality, Demo, Visual-Regression und Release-Safety (Task `bd99508fded049529e253de9`).
