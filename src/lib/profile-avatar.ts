// Pure helpers for the on-device profile photo. No react-native or Expo imports,
// so they run under Vitest in plain Node.

/** One file per account, so switching users on a phone never shows another photo. */
export function profileAvatarFileName(userId: string | null | undefined): string | null {
  const id = userId?.trim();
  // Ids are UUIDs; anything that could escape the document directory is rejected.
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  return `profile-avatar-${id}.jpg`;
}
