interface NotificationReference {
  event_date: string;
  id: string;
  offer_id: string;
}

export async function actorRateLimitKey(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return `inquiry:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function ownerNotificationText(row: NotificationReference): string {
  return [
    'Neue Anfrage über MEMORA EVENT', '', `Angebot: ${row.offer_id}`,
    `Veranstaltungsdatum: ${row.event_date}`, `Anfrage-ID: ${row.id}`, '',
    'Kontaktdaten und Nachricht sind ausschließlich im geschützten Adminbereich einsehbar.',
  ].join('\n');
}

// A transactional acknowledgement, not an offer, booking or echo of user input.
export function customerConfirmationText(): string {
  return [
    'Vielen Dank für deine Anfrage bei MEMORA EVENT.', '',
    'Wir haben deine unverbindliche Anfrage erhalten und melden uns persönlich bei dir.',
    'Dies ist keine Buchungs- oder Verfügbarkeitsbestätigung.', '',
    'Falls du keine Anfrage gestellt hast, kannst du diese Nachricht ignorieren.',
    'Dein MEMORA EVENT Team',
  ].join('\n');
}
