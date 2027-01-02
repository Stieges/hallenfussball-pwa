/**
 * E2E Tests für Authentifizierungs-Flows
 *
 * Testet:
 * - Login (Magic Link / Passwort)
 * - Registrierung
 * - Gast-Modus
 * - User-Profil ("Meine Turniere")
 * - Logout: echt nur mit Konto, geprüft in tests/e2e/cloud/auth.cloud.spec.ts
 * - Einladungen annehmen
 *
 * @see docs/concepts/ANMELDUNG-KONZEPT.md
 * @see tests/e2e/flows/auth-resilience.spec.ts (für Netzwerk-Edge-Cases)
 */

import { test, expect } from '../helpers/test-fixtures';
import { type Page } from '@playwright/test';
import { t } from '../helpers/i18n';
import { neuLaden } from '../helpers/neuLaden';

// =============================================================================
// TEST SETUP HELPERS
// =============================================================================

/**
 * Navigate to login screen
 * On mobile: Click user icon → bottom sheet → "Anmelden"
 * On desktop: Click "Anmelden" button directly
 */
async function navigateToLogin(page: Page): Promise<void> {
  await page.goto('/#/');
  await page.waitForLoadState('networkidle');

  const loginEmail = page.locator('[data-testid="login-email-input"]');

  const mobileAuthButton = page.locator('[data-testid="auth-mobile-button"]');
  const desktopLoginButton = page.locator('[data-testid="auth-login-button"]');

  // Erst warten, bis die Startseite einen der drei Einstiege zeigt. `isVisible()` wartet nie (ein `timeout` wird ignoriert,
  // es antwortet sofort): ohne dieses Warten sah ein noch nicht gezeichneter Knopf aus wie „nicht vorhanden“ und der
  // Weg zum Anmelden wurde still übersprungen.
  await expect(loginEmail.or(mobileAuthButton).or(desktopLoginButton).first()).toBeVisible({ timeout: 10000 });

  // Check if already on login screen
  if (await loginEmail.isVisible()) {
    return;
  }

  // Mobile flow: Click user icon to open bottom sheet
  if (await mobileAuthButton.isVisible()) {
    // Use force:true because offline badge may overlap in CI (no Supabase configured)
    await mobileAuthButton.click({ force: true });

    // Wait for bottom sheet and click "Anmelden"
    const bottomSheetLogin = page.locator('[data-testid="bottomsheet-login"]');
    await expect(bottomSheetLogin).toBeVisible({ timeout: 3000 });
    await bottomSheetLogin.click();

    await expect(loginEmail).toBeVisible({ timeout: 5000 });
    return;
  }

  // Desktop flow: Click "Anmelden" button directly
  if (await desktopLoginButton.isVisible()) {
    // Use force:true because offline badge may overlap in CI (no Supabase configured)
    await desktopLoginButton.click({ force: true });
    await expect(loginEmail).toBeVisible({ timeout: 5000 });
  }
}

/**
 * Navigate to register screen
 */
async function navigateToRegister(page: Page): Promise<void> {
  await navigateToLogin(page);

  // Click "Registrieren" link
  const registerLink = page.locator('[data-testid="login-register-link"]').or(
    page.getByText(/Registrieren|Noch kein Account/i)
  );
  await registerLink.click();

  // Wait for register form
  const registerName = page.locator('[data-testid="register-name-input"]');
  await expect(registerName).toBeVisible({ timeout: 5000 });
}

/** Assistent von Schritt 1 bis Fertigstellen, mit den Vorgaben und vier erzeugten Teams. */
async function legeTurnierAn(page: Page, name: string): Promise<string> {
  const weiter = async (schritt: number): Promise<void> => {
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/tournament/new\\?step=${String(schritt)}`));
  };
  await page.locator('input[placeholder*="Hallencup"]').first().fill(name);
  await page.locator('input[placeholder*="Sporthalle"]').first().fill('Sporthalle Nord');
  await page.locator('input[type="date"]').first().fill('2030-01-05');
  await page.locator('input[type="time"]').first().fill('09:00');
  await weiter(2);
  await page.locator('[data-testid="wizard-type-classic"]').click();
  await weiter(3);
  await weiter(4);
  await weiter(5);
  await page.locator('[data-testid="wizard-generate-teams"]').click();
  await weiter(6);
  await page.locator('[data-testid="wizard-show-preview"]').click();
  await page.locator('[data-testid="preview-publish"]').click();
  await expect(page).toHaveURL(/\/tournament\/(?!new)[^/?]+/);
  return /\/tournament\/([^/?]+)/.exec(page.url())?.[1] ?? '';
}

// =============================================================================
// TEST SUITE: AUTHENTICATION FLOWS
// =============================================================================

test.describe('Authentication Flows', () => {
  // ───────────────────────────────────────────────────────────────────────────
  // LOGIN SCREEN
  // ───────────────────────────────────────────────────────────────────────────

  test.describe('Login Screen', () => {
    test('zeigt Login-Screen mit allen Elementen', async ({ page }) => {
      await navigateToLogin(page);

      // THEN - Login form elements visible
      await expect(page.locator('[data-testid="login-email-input"]')).toBeVisible();

      // Submit button - use specific testid first
      const submitButton = page.locator('[data-testid="login-submit-button"]');
      await expect(submitButton).toBeVisible();

      // Guest button
      const guestButton = page.locator('[data-testid="login-guest-button"]');
      await expect(guestButton).toBeVisible();

      // Register link
      const registerLink = page.locator('[data-testid="login-register-link"]');
      await expect(registerLink).toBeVisible();
    });

    // Befund: die Anmeldeseite bietet den E-Mail-Link an, obwohl ohne Mailversand keine Mail ankommt (C-SMTP)
    test.fail('@AN-015:teil C-SMTP: die Anmeldeseite bietet keine Anmeldung per E-Mail-Link an', async ({ page }) => {
      await navigateToLogin(page);
      await expect(page.locator('[data-testid="login-guest-button"]')).toBeVisible();

      await expect(page.getByRole('button', { name: t('auth:login.toggleMagicLink') })).toHaveCount(0);
    });

    test('Validierung: E-Mail-Format', async ({ page }) => {
      await navigateToLogin(page);

      // WHEN - Invalid email
      const emailInput = page.locator('[data-testid="login-email-input"]');
      await emailInput.fill('invalid-email');

      const submitButton = page.locator('[data-testid="login-submit-button"]');
      await submitButton.click();

      // THEN - Either:
      // 1. Error message appears from our validation
      // 2. HTML5 validation shows browser native error (input becomes invalid)
      // 3. Button gets disabled
      const errorMessage = page.locator('[data-testid="login-error-message"]');
      const hasError = await errorMessage.isVisible().catch(() => false);

      // Check if HTML5 validation marked the input as invalid
      const isInputInvalid = await emailInput.evaluate((el: HTMLInputElement) => !el.validity.valid);

      const isButtonStillEnabled = await submitButton.isEnabled({ timeout: 1000 });

      // At least one validation mechanism should trigger
      expect(hasError || isInputInvalid || !isButtonStillEnabled).toBe(true);
    });

    test('Navigation zu Registrierung', async ({ page }) => {
      await navigateToLogin(page);

      // WHEN - Click register link
      const registerLink = page.locator('[data-testid="login-register-link"]');
      await registerLink.click();

      // THEN - Register form visible
      await expect(page.locator('[data-testid="register-name-input"]')).toBeVisible({
        timeout: 5000,
      });
    });

  });

  // ───────────────────────────────────────────────────────────────────────────
  // REGISTRATION
  // ───────────────────────────────────────────────────────────────────────────

  test.describe('Registration', () => {
    test('zeigt Registrierungs-Formular', async ({ page }) => {
      await navigateToRegister(page);

      // THEN - Register form elements
      await expect(page.locator('[data-testid="register-name-input"]')).toBeVisible();
      await expect(page.locator('[data-testid="register-email-input"]')).toBeVisible();
      await expect(page.locator('[data-testid="register-submit-button"]')).toBeVisible();

      // Back to login link
      const loginLink = page.locator('[data-testid="register-login-link"]');
      await expect(loginLink).toBeVisible();
    });

    test('Validierung: Name zu kurz', async ({ page }) => {
      await navigateToRegister(page);

      // WHEN - Name too short
      const nameInput = page.locator('[data-testid="register-name-input"]');
      await nameInput.fill('A'); // Less than 2 chars

      const submitButton = page.locator('[data-testid="register-submit-button"]');
      await submitButton.click();

      // THEN - Error message
      const errorMessage = page.locator('[data-testid="register-error-message"]').or(
        page.getByText(/name.*(zu kurz|mindestens)/i)
      );

      await expect(errorMessage.first()).toBeVisible({ timeout: 5000 });
    });

    test('Validierung: E-Mail ungültig', async ({ page }) => {
      await navigateToRegister(page);

      // WHEN - Invalid email
      const nameInput = page.locator('[data-testid="register-name-input"]');
      await nameInput.fill('Test User');

      const emailInput = page.locator('[data-testid="register-email-input"]');
      await emailInput.fill('not-an-email');

      const submitButton = page.locator('[data-testid="register-submit-button"]');
      await submitButton.click();

      // Wait for async validation to complete
      await page.waitForTimeout(500);

      // THEN - Error message (either general error, field-specific error, or HTML5 validation)
      // Custom validation message: "Bitte gib eine gültige E-Mail-Adresse ein"
      const errorMessage = page.locator('[data-testid="register-error-message"]')
        .or(page.locator('[data-testid="register-email-error"]'))
        .or(page.getByText(/gültige e-mail|ungültige e-mail|invalid email/i));

      const hasCustomError = await errorMessage.isVisible().catch(() => false);

      // Check HTML5 validity (browser may block submit with type="email")
      const isInputInvalid = await emailInput.evaluate((el: HTMLInputElement) => !el.validity.valid);

      expect(hasCustomError || isInputInvalid).toBe(true);
    });

    test('Navigation zurück zu Login', async ({ page }) => {
      await navigateToRegister(page);

      // WHEN - Click login link
      const loginLink = page.locator('[data-testid="register-login-link"]');
      await loginLink.click();

      // THEN - Login form visible
      await expect(page.locator('[data-testid="login-email-input"]')).toBeVisible({
        timeout: 5000,
      });
    });

    // Befund: die App bietet „Registrieren“ an (C-REG); der Server-Teil steht in cloud/geraete-rollen.cloud.spec.ts.
    // Zwei Fälle, damit das Beheben der einen Hälfte nicht hinter der anderen verschwindet.
    test.fail('@AN-005:teil C-REG: die Anmeldeseite bietet kein Registrieren an', async ({ page }) => {
      await navigateToLogin(page);
      await expect(page.locator('[data-testid="login-guest-button"]')).toBeVisible();

      await expect(page.locator('[data-testid="login-register-link"]')).toHaveCount(0);
    });

    test.fail('@AN-005:teil C-REG: die Anmeldeseite sagt, wer Konten für Turnierleitungen anlegt', async ({ page }) => {
      await navigateToLogin(page);
      await expect(page.locator('[data-testid="login-guest-button"]')).toBeVisible();

      await expect(page.getByText('Konten für Turnierleitungen legt im Moment der Betreiber an')).toBeVisible();
    });

  });

  // ───────────────────────────────────────────────────────────────────────────
  // GUEST MODE
  // ───────────────────────────────────────────────────────────────────────────

  test.describe('Guest Mode', () => {
    test('Als Gast fortfahren', async ({ page }) => {
      await navigateToLogin(page);

      // WHEN - Click guest button
      const guestButton = page.locator('[data-testid="login-guest-button"]');
      await guestButton.click();

      // THEN - Redirected to dashboard
      await expect(page).toHaveURL(/.*\/(dashboard|tournaments|$)/, { timeout: 5000 });

      // Guest banner should be visible
      const guestBanner = page.locator('[data-testid="guest-banner"]').or(
        page.getByText(/als gast|guest mode|ohne account/i)
      );

      if (await guestBanner.count() > 0) {
        await expect(guestBanner.first()).toBeVisible({ timeout: 3000 });
      }
    });

    test('@HE-113:teil Gast ohne Konto legt ein Turnier an, es steht nach dem Neuladen auf der Startseite', async ({ page }) => {
      await navigateToLogin(page);
      await page.locator('[data-testid="login-guest-button"]').click();

      await page.getByRole('button', { name: t('dashboard:buttons.newTournament') }).click();
      await expect(page).toHaveURL(/\/tournament\/new/);
      const id = await legeTurnierAn(page, 'Gast Probelauf');

      await page.goto('/#/');
      await neuLaden(page);
      // veröffentlicht, nicht nur als Entwurf gespeichert: der Filter „Bereit“ zeigt keine Entwürfe
      await page.getByTestId('filter-chip-upcoming').click();
      await expect(page.getByTestId('filter-chip-upcoming')).toHaveAttribute('data-active', 'true');
      await expect(page.getByText('Gast Probelauf').first()).toBeVisible();
      // samt Spielplan
      await page.goto(`/#/tournament/${id}/schedule`);
      await expect(page.locator('[data-match-card]').filter({ visible: true }).first()).toBeVisible();
    });

    test('Gast hat keinen Zugriff auf User-Profil', async ({ page }) => {
      await navigateToLogin(page);

      // Continue as guest
      const guestButton = page.locator('[data-testid="login-guest-button"]');
      await guestButton.click();

      await page.waitForURL(/\/(dashboard|tournaments|$)/, { timeout: 5000 });

      // Try to access profile (using hash route format)
      await page.goto('/#/profile');
      await page.waitForTimeout(500); // Wait for redirect to process

      // Should either redirect to login, show login heading, or show "registriere dich" message from AuthGuard
      const isOnLogin = page.locator('h1', { hasText: /anmelden/i });
      const hasAccessDenied = page.getByText(/registriere dich|nicht verfügbar|zugriff verweigert|anmelden/i);

      await expect(isOnLogin.or(hasAccessDenied).first()).toBeVisible({ timeout: 5000 });
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // USER PROFILE (MEINE TURNIERE)
  // ───────────────────────────────────────────────────────────────────────────

  test.describe('User Profile', () => {
    // FIXME: Test requires Supabase auth mocking - auth state cannot be seeded via IndexedDB
    // The app uses Supabase for auth, so seedIndexedDB('auth:currentUser') won't authenticate user
    test.fixme('Profil zeigt "Meine Turniere"', async ({ page, seedIndexedDB }) => {
      // Seed test data with user tournaments
      const testUser = {
        id: 'test-user-123',
        email: 'test@example.com',
        name: 'Test User',
        globalRole: 'user' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const testTournament = {
        id: 'test-tournament-profile',
        title: 'My Test Tournament',
        status: 'published',
        date: new Date().toISOString().split('T')[0],
        teams: [],
        matches: [],
        ownerId: testUser.id,
      };

      await seedIndexedDB({
        'auth:currentUser': testUser,
        'tournaments': [testTournament], // Fixed: was tournaments
      });

      await page.goto('/#/profile'); // Fixed: HashRouter format
      await page.waitForLoadState('networkidle');

      // Should show tournament list
      const tournamentCard = page.getByText('My Test Tournament').or(
        page.locator('[data-testid^="tournament-card-"]')
      );

      await expect(tournamentCard.first()).toBeVisible({ timeout: 5000 });
    });

  });

  // ───────────────────────────────────────────────────────────────────────────
  // INVITE ACCEPTANCE (Optional - depends on implementation status)
  // ───────────────────────────────────────────────────────────────────────────

  test.describe('Invite Acceptance', () => {
    // Skip: Invite feature not implemented yet
    test.skip('Einladungs-Link zeigt Turnier-Info', async ({ page }) => {
      // Mock invite URL
      const mockToken = 'test-invite-token-123';
      await page.goto(`/#/invite?token=${mockToken}`);
      await page.waitForLoadState('networkidle');

      // Should show invite accept screen
      const inviteScreen = page.locator('[data-testid="invite-accept-screen"]').or(
        page.getByText(/eingeladen|invitation|turnier/i)
      );

      if (await inviteScreen.isVisible().catch(() => false)) {
        await expect(inviteScreen).toBeVisible();
      } else {
        // Might show "invalid token" message if mock token doesn't exist
        const invalidMessage = page.getByText(/ungültig|abgelaufen|invalid/i);
        await expect(invalidMessage).toBeVisible({ timeout: 3000 });
      }
    });

    // Skip: Invite feature not implemented yet
    test.skip('Ungültiger Token zeigt Fehler', async ({ page }) => {
      const invalidToken = 'definitely-not-a-valid-token-xyz';
      await page.goto(`/#/invite?token=${invalidToken}`);
      await page.waitForLoadState('networkidle');

      // Should show error message
      const errorMessage = page.locator('[data-testid="invite-error"]').or(
        page.getByText(/ungültig|abgelaufen|nicht.*(gefunden|gültig)/i)
      );

      await expect(errorMessage).toBeVisible({ timeout: 5000 });
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // ACCESSIBILITY & MOBILE
  // ───────────────────────────────────────────────────────────────────────────

  test.describe('Accessibility', () => {
    test('Inputs haben Labels/Placeholders', async ({ page }) => {
      await navigateToLogin(page);

      const emailInput = page.locator('[data-testid="login-email-input"]');

      // Either has label or placeholder
      const hasLabel = (await page.locator('label[for]').count()) > 0;
      const hasPlaceholder = (await emailInput.getAttribute('placeholder')) !== null;

      expect(hasLabel || hasPlaceholder).toBe(true);
    });

    test('Form kann mit Tastatur bedient werden', async ({ page }) => {
      await navigateToLogin(page);

      const emailInput = page.locator('[data-testid="login-email-input"]');
      const submitButton = page.locator('[data-testid="login-submit-button"]');

      // Tab to email field
      await emailInput.focus();
      await expect(emailInput).toBeFocused();

      // Type email
      await page.keyboard.type('test@example.com');

      // Tab to submit button
      await page.keyboard.press('Tab');

      // Submit button or password field should be focused
      const submitFocused = await submitButton.evaluate((el) => el === document.activeElement);
      const passwordFocused = await page.locator('[data-testid="login-password-input"]')
        .evaluate((el) => el === document.activeElement)
        .catch(() => false);

      expect(submitFocused || passwordFocused).toBe(true);
    });

    test('Mobile: Input font-size ≥16px (iOS Auto-Zoom Prevention)', async ({ page }) => {
      const viewport = page.viewportSize();

      if (viewport && viewport.width < 768) {
        await navigateToLogin(page);

        const emailInput = page.locator('[data-testid="login-email-input"]');
        const fontSize = await emailInput.evaluate((el) =>
          parseFloat(window.getComputedStyle(el).fontSize)
        );

        expect(fontSize).toBeGreaterThanOrEqual(16);
      }
    });

    test('Mobile: Bottom Sheet öffnet auf User-Icon Tap', async ({ page }) => {
      const viewport = page.viewportSize();

      if (viewport && viewport.width < 768) {
        await page.goto('/#/');
        await page.waitForLoadState('networkidle');

        const mobileAuthButton = page.locator('[data-testid="auth-mobile-button"]');

        // Am Handy gehört der Knopf zur Startseite: warten statt sofort zu fragen (`isVisible()` ignoriert ein `timeout`)
        await expect(mobileAuthButton).toBeVisible({ timeout: 5000 });
        // Touch target should be ≥44px
        const box = await mobileAuthButton.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

        // Use force:true because offline badge may overlap in CI (no Supabase configured)
        await mobileAuthButton.click({ force: true });

        // Bottom sheet should appear
        const bottomSheet = page.locator('[data-testid="auth-bottom-sheet"]').or(
          page.locator('[role="dialog"]')
        );

        await expect(bottomSheet.first()).toBeVisible({ timeout: 3000 });
      }
    });
  });
});
