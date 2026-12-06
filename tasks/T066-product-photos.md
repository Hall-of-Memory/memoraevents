---
id: T066
status: done
priority: P1
dependencies: [T065]
---
# Kunden-Gerätefotos integrieren

Kunde liefert zwei Fotos der eigenen Fotobox/Fotospiegel und einen Screenshot einer Magazinbox mit Familie von einer Verlobung. Gerätefotos unverändert als lokale Assets auf Angebotskarten und Produktdetailseiten einbinden; vollständige Bilder ohne Retusche, Lazy-Loading auf Landingpage, Abmessungen/Alt-Texte und BASE_URL erhalten. Beide Geräte sind auf beiden Aufnahmen sichtbar; Alt-Texte benennen links/rechts eindeutig. Keine Preise, Pakete oder Funktionen ändern. Magazinbox-Screenshot mit erkennbarer Familie zunächst nicht veröffentlichen: Kundenantwort „ist aus einer verlobung“ klärt den Anlass, jedoch noch nicht die öffentliche Nutzungsfreigabe. Originaldatei nicht committen.

Plan: Fotos integrieren, npm ci / npm run verify, responsive Browserprüfung, PR; Merge und Deployment nach erfolgreicher CI im bereits freigegebenen Website-Scope. DNS/Mail/Secrets unverändert.

## Evidenz 08.10.2026

npm ci und Build bestanden. Kanonischer lokaler Verify: 21 PASS / 2 FAIL / 0 BLOCKED; Inquiry-Spike scheitert weiterhin an der lokalen Netzwerkumgebung, beim ersten visuellen Lauf war Chromium noch nicht eingerichtet. Custom-Browser-Readback bei 390, 834 und 1440 px: alle Fotos geladen, Start-/Produktseiten ohne Overflow. Separater visueller Volltest folgt; CI ist verbindliches Merge-Gate. Screenshots review/product-photos-desktop.jpg und review/product-photos-mobile.jpg. Gerätefotos byteidentisch zu den Uploads; kein privates Familienbild in der Historie.

Separater visueller Volltest bestanden: drei Viewports, sechs Screenshots, sechs kontrollierte Fehlerfälle und Rahmenvariante 10. Finaler kanonischer Lauf mit Chromium eingerichtet gestartet.

## Historischer Abschluss und bewusste Ablösung — 03.11.2026

- Die Kunden-Gerätefotos wurden ursprünglich mit PR #79 integriert (Merge `d20b2263ec3eb213d766276e90592df64f609494`). Die damalige Foto-Darstellung wurde anschließend auf ausdrücklichen Kundenwunsch durch animierte Originalzeichnungen ersetzt: T067 / PR #80.
- Diese spätere Entscheidung macht die damalige Fotointegration nicht zu einer noch offenen technischen Restarbeit. T066 ist für den seinerzeit beauftragten, gelieferten Slice **done / später durch T067 superseded**.
- Die private Aufnahme einer Familie in der Magazinbox und sonstige echte Event-/Werbefotos bleiben ohne Nutzungsfreigabe unveröffentlicht; aktuelle Medien- und Bildrechtsfreigaben liegen ausschließlich in T010 bzw. `production-approvals.json`. Alte Produktfoto-Platzhalter nicht eigenmächtig reaktivieren.

06.12.2026: Aram korrigiert die frühere Zuordnung des zweiten Fotos zur Magazinbox. Aktueller Korrektur- und Freigabestand wird in T010 geführt. Das echte Fotospiegelfoto fehlt; frühere Zuordnungsangaben sind historisch, nicht gültig.

06.12.2026 (aktualisiert): Echtes Originalfoto des Fotospiegels liegt vor und wird nach ausdrücklichem Auftrag eingebunden. Maßgeblicher aktueller Bildstand und Hashes in T010; Magazinbox bleibt späteres Angebot.
