import { describe, expect, it } from 'vitest';
import { profileAvatarFileName } from '@/lib/profile-avatar';

describe('profileAvatarFileName', () => {
  it('keys the file by user id', () => {
    expect(profileAvatarFileName('3f2a-11')).toBe('profile-avatar-3f2a-11.jpg');
    expect(profileAvatarFileName('other')).not.toBe(profileAvatarFileName('3f2a-11'));
  });

  it('returns null without a usable id', () => {
    expect(profileAvatarFileName(null)).toBeNull();
    expect(profileAvatarFileName(undefined)).toBeNull();
    expect(profileAvatarFileName('  ')).toBeNull();
    expect(profileAvatarFileName('../secret')).toBeNull();
  });
});
