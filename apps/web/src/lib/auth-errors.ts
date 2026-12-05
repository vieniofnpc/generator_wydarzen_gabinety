// =============================================================================
// Polish messages for Supabase Auth errors
// =============================================================================

const MESSAGES_BY_CODE: Record<string, string> = {
  invalid_credentials: 'Nieprawidłowy adres email lub hasło.',
  email_not_confirmed:
    'Potwierdź adres email. Kliknij link w wiadomości wysłanej po rejestracji.',
  user_not_found: 'Nie znaleziono konta z tym adresem email.',
  user_banned: 'To konto zostało zablokowane. Skontaktuj się z nami.',
  over_request_rate_limit: 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.',
  over_email_send_rate_limit:
    'Wysłano zbyt wiele wiadomości email. Odczekaj chwilę i spróbuj ponownie.',
  weak_password: 'Hasło jest zbyt słabe. Użyj co najmniej 8 znaków.',
  same_password: 'Nowe hasło musi być inne niż obecne.',
  signup_disabled: 'Rejestracja jest obecnie wyłączona.',
  validation_failed: 'Nieprawidłowe dane. Sprawdź formularz i spróbuj ponownie.',
  session_expired: 'Sesja wygasła. Zaloguj się ponownie.',
  session_not_found: 'Sesja wygasła. Zaloguj się ponownie.',
};

const MESSAGES_BY_TEXT: Array<[RegExp, string]> = [
  [/invalid login credentials/i, MESSAGES_BY_CODE.invalid_credentials],
  [/email not confirmed/i, MESSAGES_BY_CODE.email_not_confirmed],
  [/rate limit|too many requests/i, MESSAGES_BY_CODE.over_request_rate_limit],
  [/failed to fetch|network|load failed/i, 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.'],
];

const FALLBACK = 'Nie udało się zalogować. Spróbuj ponownie.';

/**
 * Returns a Polish message for a Supabase Auth error (by code, then by text).
 */
export function translateAuthError(error: { code?: string; message?: string }): string {
  if (error.code && MESSAGES_BY_CODE[error.code]) {
    return MESSAGES_BY_CODE[error.code];
  }
  const message = error.message ?? '';
  for (const [pattern, translation] of MESSAGES_BY_TEXT) {
    if (pattern.test(message)) return translation;
  }
  return FALLBACK;
}
