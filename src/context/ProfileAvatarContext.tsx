import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/context/AuthContext';
import { profileAvatarFileName } from '@/lib/profile-avatar';

interface ProfileAvatarContextValue {
  /** Local file URI of the signed-in user's photo, or null to show initials. */
  uri: string | null;
  /** Bumps on every change: the file path stays the same, so images key on this. */
  version: number;
  /** Opens the library and stores the picked photo. Cancelling changes nothing. */
  choosePhoto: () => Promise<void>;
  removePhoto: () => void;
  error: string | null;
}

const ProfileAvatarContext = createContext<ProfileAvatarContextValue | null>(null);

function avatarFile(userId: string | undefined): File | null {
  const name = profileAvatarFileName(userId);
  return name ? new File(Paths.document, name) : null;
}

function storedAvatarUri(userId: string | undefined): string | null {
  try {
    const file = avatarFile(userId);
    return file?.exists ? file.uri : null;
  } catch {
    // No file system on this platform: fall back to initials.
    return null;
  }
}

/** The profile photo lives only on this device; nothing is uploaded. */
export function ProfileAvatarProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const userId = user?.id;
  const [version, setVersion] = useState(0);
  const [failure, setFailure] = useState<{ userId: string | undefined; message: string } | null>(null);
  const pickingRef = useRef(false);

  const uri = useMemo(() => {
    void version; // Re-read the file system after a change.
    return storedAvatarUri(userId);
  }, [userId, version]);

  const choosePhoto = useCallback(async () => {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setFailure(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      const picked = result.canceled ? null : result.assets[0]?.uri;
      const target = avatarFile(userId);
      if (!picked || !target) return;
      await new File(picked).copy(target, { overwrite: true });
      setVersion((value) => value + 1);
    } catch {
      setFailure({ userId, message: 'That photo could not be saved. Please try another one.' });
    } finally {
      pickingRef.current = false;
    }
  }, [userId]);

  const removePhoto = useCallback(() => {
    setFailure(null);
    try {
      const file = avatarFile(userId);
      if (file?.exists) file.delete();
      setVersion((value) => value + 1);
    } catch {
      setFailure({ userId, message: 'The photo could not be removed. Please try again.' });
    }
  }, [userId]);

  // An error from one account must not show for the next one.
  const error = failure && failure.userId === userId ? failure.message : null;

  const value = useMemo(
    () => ({ uri, version, choosePhoto, removePhoto, error }),
    [uri, version, choosePhoto, removePhoto, error],
  );

  return <ProfileAvatarContext.Provider value={value}>{children}</ProfileAvatarContext.Provider>;
}

export function useProfileAvatar(): ProfileAvatarContextValue {
  const context = useContext(ProfileAvatarContext);
  if (!context) throw new Error('useProfileAvatar must be used within ProfileAvatarProvider');
  return context;
}
