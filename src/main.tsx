import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';

// i18n must be initialized before any React component renders
import './i18n';

// Font: Inter Variable (self-hosted via @fontsource for offline capability)
import '@fontsource-variable/inter';
// Font: Bebas Neue (Anzeigeschrift, selbst ausgeliefert statt von Google Fonts, @RE-003; Lizenz OFL-1.1)
import '@fontsource/bebas-neue/400.css';

// @OB-095: meldet seinen popstate-Lauscher an, bevor der Router seinen anmeldet.
import './hooks/zurueckOhneWechselverlust';
import App from './App';
import './styles/tailwind.css';
import './styles/global.css';
import { initInertPolyfill } from './utils/polyfills/inert';
import { initSentry, captureBootContext } from './lib/sentry';
import { noteHelperStartEntry } from './features/helpers/helperStartDeps';
import { shortLiveTarget } from './core/routing/shortLiveRedirect';

/**
 * Global handler for unhandled promise rejections
 *
 * AbortError is expected in React StrictMode when Supabase auth initializes:
 * - StrictMode mounts/unmounts/remounts components
 * - First mount starts Supabase lock acquisition
 * - Unmount aborts the lock (AbortError)
 * - Second mount succeeds normally
 *
 * We suppress this specific error to keep the console clean.
 */
window.addEventListener('unhandledrejection', (event) => {
  if (event.reason instanceof Error && event.reason.name === 'AbortError') {
    // Suppress AbortError - expected in StrictMode with Supabase
    event.preventDefault();
  }
});

/**
 * OAuth/Auth Redirect Fix for HashRouter
 *
 * Problem: Supabase auth redirects to /auth/callback with tokens in different formats:
 * - PKCE flow: /auth/callback?code=xxx (query params)
 * - Implicit flow: /auth/callback#access_token=xxx&type=recovery (hash fragment)
 *
 * But HashRouter only routes based on hash paths (/#/path).
 * So the AuthCallback component never mounts.
 *
 * Solution: Detect auth callback at /auth/callback and redirect to /#/auth/callback
 * Converting hash fragment tokens to query params (since URLs can only have ONE hash).
 * This runs BEFORE React/HashRouter initializes.
 */
(function handleAuthRedirect() {
  const { pathname, search, hash } = window.location;

  // Only intercept if we're at /auth/callback or /auth/confirm WITHOUT a hash route
  // Hash might contain tokens (implicit flow) like #access_token=xxx
  // Or be empty (PKCE flow uses query params)
  const authPaths = ['/auth/callback', '/auth/confirm'];
  if (authPaths.includes(pathname) && !hash.startsWith('#/')) {
    // Build new URL with HashRouter path
    let newUrl = `${window.location.origin}/#${pathname}`;

    // Collect all params - from both query string AND hash fragment
    // URLs can only have ONE hash, so we convert hash fragment tokens to query params
    const allParams: string[] = [];

    // Add existing query params (PKCE flow: ?code=xxx)
    if (search) {
      allParams.push(search.substring(1)); // Remove leading ?
    }

    // Convert hash fragment tokens to query params (implicit flow: #access_token=xxx)
    // Hash fragment format: #access_token=xxx&refresh_token=yyy&type=recovery
    if (hash && !hash.startsWith('#/')) {
      allParams.push(hash.substring(1)); // Remove leading #
    }

    // Append all params as query string
    if (allParams.length > 0) {
      newUrl += '?' + allParams.join('&');
    }

    window.location.replace(newUrl);
    return; // Stop execution, page will reload
  }
})();

/**
 * Kurze Zuschauer-Adresse `host/live/CODE` (@ZM-208): vor dem Router auf die Hash-Adresse umleiten, nur diese eine Route.
 * Wird umgeleitet, startet diese Seite nichts mehr (kein Sentry, kein Rendern): sonst blitzte kurz die Startseite der Verwaltung auf.
 */
const redirectsToShortLive = ((): boolean => {
  const target = shortLiveTarget(window.location.pathname, window.location.search, window.location.hash);
  if (target === null) { return false; }
  window.location.replace(`${window.location.origin}${target}`);
  return true;
})();

if (!redirectsToShortLive) {
  // Initialize inert polyfill for Safari <15.5 compatibility
  // Must run before React renders to ensure dialogs work correctly
  initInertPolyfill().catch((error) => {
    console.error('Failed to initialize inert polyfill:', error);
  });

  // Initialize Sentry error tracking (only in production; switchable in settings, @RE-002)
  // Must be called early to catch all errors
  initSentry();

  // Telemetry snapshot of the client state at boot (build hash, SW state, cache
  // keys, navigator.onLine). Lets us correlate auth/cache bugs with specific
  // deploys and surface the stale-precache class of issues. Async, fire-and-forget.
  void captureBootContext();

  // Start-Weiche für Helfer-Geräte: nur entscheiden, wenn die Startseite die erste Adresse ist (@HE-096, @HE-110)
  noteHelperStartEntry(window.location.hash);

  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root element not found');
  }

  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </React.StrictMode>
  );
}
