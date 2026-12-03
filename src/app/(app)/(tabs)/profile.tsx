import { useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AccountDetailsCard } from '@/components/profile/AccountDetailsCard';
import { ActivityStrip } from '@/components/profile/ActivityStrip';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { ProfilePhotoSheet } from '@/components/profile/ProfilePhotoSheet';
import { SecurityActions } from '@/components/profile/SecurityActions';
import { SignOutSheet } from '@/components/profile/SignOutSheet';
import { useAuth } from '@/context/AuthContext';
import { useProfileAvatar } from '@/context/ProfileAvatarContext';
import { useProfileStats } from '@/hooks/useProfileStats';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { uri, choosePhoto, removePhoto, error: photoError } = useProfileAvatar();
  const stats = useProfileStats();
  const [sheet, setSheet] = useState<'photo' | 'signOut' | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);

  const closeSheet = useCallback(() => setSheet(null), []);
  const handleChoosePhoto = useCallback(() => void choosePhoto(), [choosePhoto]);
  const handleSignOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      // Reading the stored session failed; let the user try again.
      signingOutRef.current = false;
      setSigningOut(false);
    }
  }, [signOut]);

  const username = user?.username ?? 'Unavailable';

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerClassName="pb-4" showsVerticalScrollIndicator={false}>
        <View className="w-full max-w-[480px] self-center">
          <ProfileHeader username={username} error={photoError} onEditPhoto={() => setSheet('photo')} />
          <View className="gap-4 px-6">
            <ActivityStrip
              stats={stats}
              onAppliances={() => router.navigate('/appliances')}
              onDiagnoses={() => router.navigate('/diagnoses')}
            />
            <AccountDetailsCard username={username} email={user?.email ?? 'Unavailable'} />
            <SecurityActions
              onChangePassword={() => router.push('/change-password')}
              onSignOut={() => setSheet('signOut')}
            />
          </View>
        </View>
      </ScrollView>

      <ProfilePhotoSheet
        visible={sheet === 'photo'}
        hasPhoto={uri !== null}
        onChoose={handleChoosePhoto}
        onRemove={removePhoto}
        onClose={closeSheet}
      />
      <SignOutSheet
        visible={sheet === 'signOut'}
        signingOut={signingOut}
        onConfirm={() => void handleSignOut()}
        onClose={closeSheet}
      />
    </View>
  );
}
