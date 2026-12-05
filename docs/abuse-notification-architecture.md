# Missbrauchsschutz und Benachrichtigung — V1-Architektur

Stand: 2026-12-05

## Rate Limiting
Der öffentliche Anfragepfad kombiniert Größen-/Schema-Prüfung und Turnstile mit einem groben ortslokalen Route-Limiter (`120/min`) und einem zweiten Limiter (`5/min`) auf einen SHA-256-Digest aus normalisierter E-Mail, produktübergreifend. Die Klartextadresse wird nicht als Rate-Limit-Schlüssel weitergegeben. Absichtlich kein IP-basierter Primärschlüssel: geteilte IPs können sonst legitime Nutzer gemeinsam treffen. Die Workers Rate Limiting API ist ortslokal und permissiv/eventually-consistent; sie ist Missbrauchsschutz, kein exaktes Abrechnungssystem.

Der lokale Spike besitzt zusätzlich `SMOKE_LIMITER` (`2/10s`), nur um den 429-Pfad reproduzierbar zu testen.

## Benachrichtigung
Die Anfrage und zwei `inquiry_notifications`-Outbox-Datensätze werden zuerst in D1 geschrieben. Danach wird die Betreiberbenachrichtigung asynchron versandt. Sie enthält nur Anfrage-ID, Angebot und Wunschdatum; Kontaktdaten und Nachricht bleiben im geschützten Admin. Die Kundenmail bestätigt nur den Eingang, enthält keine Nutzereingaben und verwendet ein eigenes senderbeschränktes Binding. Der Admin sieht beide Statuswerte `pending/sending/sent/failed`; `sent` bedeutet Providerannahme, nicht nachgewiesenen Postfacheingang. Ein nativer Cron übernimmt alle fünf Minuten bis zu 20 noch nicht beanspruchte `pending`-Zeilen. Nur definitiv fehlgeschlagene Zustellungen sind nach Betreiberprüfung über den authentifizierten Retry erneut beanspruchbar. Unklare Sendewirkung (`sending`) wird niemals automatisch zurückgesetzt; Provider-Readback ist vor einer manuellen Wiederherstellung erforderlich. Details stehen in `docs/privacy-data-flow.md`.

Der Spike nutzt Cloudflare Email Service über ein `send_email`-Binding. Lokal simuliert Wrangler den Versand; es geht keine echte Nachricht nach außen.

## Kostenentscheidung
Ursprünglich reichte für V1 eine Betreiberbenachrichtigung an eine verifizierte Destination Address. Cloudflare dokumentiert diesen Versand auf allen Plänen als kostenlos und außerhalb der normalen Sendequoten. Eine automatische Bestätigung an beliebige Interessenten ist getrennt zu betrachten: Beim Cloudflare Email Service verlangt dieser Pfad derzeit Workers Paid. Seit der Betreiberentscheidung vom 05.12.2026 gehört die Kundenbestätigung ausdrücklich zur Launch-V1. Die Implementierung ist lokal testbar; Tarif, Absenderdomain und echter Empfang bleiben vor Aktivierung nachzuweisen. Keine kostenpflichtige Änderung ohne Freigabe.

## Warum noch keine Queue
Cloudflare Queues ist inzwischen auch auf Workers Free verfügbar und bietet garantierte Zustellung/Retry. Für das erwartete kleine Anfragevolumen wäre eine zusätzliche Queue-Ressource momentan dennoch mehr Infrastruktur als nötig. D1-Outbox + `waitUntil` + nativer Pending-Cron + sichtbarer Status + manueller Retry ist die kleinere V1. Bei geschäftskritischer oder höherer Last ist Queues der bevorzugte Eskalationspfad.

## Produktions-Gate
Vor Aktivierung fehlen Betreiber-Zieladresse, Absenderdomain/-adresse, echte Turnstile-Keys/Hostname-Regeln, produktive D1-/Worker-/Access-Ressourcen sowie Aufbewahrungs-/Löschregeln. Keine dieser Ressourcen wird durch den Spike angelegt.
