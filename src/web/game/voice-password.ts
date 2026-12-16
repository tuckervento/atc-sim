// The voice password the player typed on the setup screen, remembered in localStorage so a reload
// (which skips the screen, 3A.4) can still reach the voice server. The password is the player's
// own; it never goes in the URL. localStorage can throw (private windows, blocked storage), and
// then the player types it again each visit.

const KEY = 'atc.voicePassword';

/** The stored password, or null when there is none or storage can't be read. */
export function loadPassword(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Stores `password.trim()`; '' (or only spaces) clears. A storage that throws is skipped. */
export function savePassword(password: string): void {
  const trimmed = password.trim();
  if (trimmed === '') {
    clearPassword();
    return;
  }
  try {
    localStorage.setItem(KEY, trimmed);
  } catch {
    // Not stored: asked again next visit.
  }
}

export function clearPassword(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing stored that we could remove.
  }
}
