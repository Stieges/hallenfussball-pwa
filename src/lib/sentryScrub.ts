/**
 * Adressen für Sentry unkenntlich machen (A-17b, Review #335 M-2). Die App nutzt `HashRouter`: Jede Adresse im Ereignis und in
 * den Navigations-Breadcrumbs enthält den Hash, also auch `/join/<Helfer-Code>` und `?token=`. Der Code ist kein Zugang (S-1),
 * öffnet aber den Weg zu einer Anfrage; ein Einladungs-Token öffnet mehr. Beides wird auf `***` gekürzt, alles andere bleibt.
 */
import type { Breadcrumb, Event as SentryEvent } from '@sentry/react';

const JOIN_CODE = /(\/join\/)[^/?#\s&]+/gi;
const TOKEN_PARAM = /([?&#](?:access_token|refresh_token|provider_token|token_hash|token|code)=)[^&#\s]*/gi;

/** `/join/ABCDEFGH23` → `/join/***`, `token=abc` → `token=***`; jede andere Adresse bleibt unverändert. */
export function scrubUrl(value: string): string {
  return value.replace(JOIN_CODE, '$1***').replace(TOKEN_PARAM, '$1***');
}

function scrubData(data: Record<string, unknown> | undefined): void {
  if (!data) {
    return;
  }
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      data[key] = scrubUrl(value);
    }
  }
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  if (breadcrumb.message) {
    breadcrumb.message = scrubUrl(breadcrumb.message);
  }
  scrubData(breadcrumb.data);
  return breadcrumb;
}

export function scrubEventUrls<T extends SentryEvent>(event: T): T {
  if (event.request?.url) {
    event.request.url = scrubUrl(event.request.url);
  }
  if (event.transaction) {
    event.transaction = scrubUrl(event.transaction);
  }
  event.breadcrumbs?.forEach((breadcrumb) => scrubBreadcrumb(breadcrumb));
  return event;
}

/**
 * Nutzerdaten im Bericht auf die zufällige Kennung kürzen (@RE-002): keine IP-Adresse, keine E-Mail, kein Name, kein Ort.
 * Ohne Kennung entfällt das ganze Nutzerobjekt.
 */
export function scrubEventUser(event: SentryEvent): void {
  const id = event.user?.id;
  if (id === undefined) {
    delete event.user;
    return;
  }
  event.user = { id };
}

/** Streamed-Span (Sentry 11): Name und Zeichenketten-Attribute (z. B. `url.full`) kürzen. Ersetzt die Kürzung per `beforeSendTransaction`. */
export function scrubSpan<T extends { name: string; attributes: Record<string, unknown> }>(span: T): T {
  span.name = scrubUrl(span.name);
  for (const [key, value] of Object.entries(span.attributes)) {
    if (typeof value === 'string') {
      span.attributes[key] = scrubUrl(value);
    } else if (typeof value === 'object' && value !== null && 'value' in value && typeof value.value === 'string') {
      span.attributes[key] = { ...value, value: scrubUrl(value.value) };
    }
  }
  return span;
}
