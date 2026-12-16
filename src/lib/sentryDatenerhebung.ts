/**
 * Was das Sentry-SDK von sich aus erhebt (@RE-002). Seit @sentry/react 11 ersetzt `dataCollection` die Option `sendDefaultPii`;
 * unbelegte Kategorien sind dort standardmäßig AN (Nutzer-IP, Cookies, Kopfzeilen, Anfragekörper). Deshalb steht hier jede
 * Kategorie ausdrücklich da. `satisfies ExhaustiveDataCollection` lässt den Bau scheitern, wenn ein Update eine neue Kategorie
 * bringt: dann wird bewusst entschieden, bevor sie Daten sendet.
 */
import type { ExhaustiveDataCollection } from '@sentry/react';

export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: true,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: true,
  frameContextLines: 7,
} satisfies ExhaustiveDataCollection;
