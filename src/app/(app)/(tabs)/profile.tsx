import { useCallback, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { Entrance } from '@/components/home/motion';
import { AccountDetailsCard } from '@/components/profile/AccountDetailsCard';
import { ActivityStrip } from '@/components/profile/ActivityStrip';
import { ProfileHeader } from '@/components/profile/ProfileHeader';
import { ProfilePhotoSheet } from '@/components/profile/ProfilePhotoSheet';
import { SecurityActions } from '@/components/profile/SecurityActions';
import { SignOutSheet } from '@/components/profile/SignOutSheet';
import { profileBlueMotion } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useProfileAvatar } from '@/context/ProfileAvatarContext';
import { useProfileStats } from '@/hooks/useProfileStats';
import { useTabDockSpace } from '@/hooks/useTabDockSpace';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { uri, choosePhoto, removePhoto, error: photoError } = useProfileAvatar();
  const stats = useProfileStats();
  const dockSpace = useTabDockSpace();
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
  const motion = profileBlueMotion.entrance;

  return (
    <View className="flex-1 bg-auth-background">
      <FocusedStatusBar />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: dockSpace }}
      >
        <ProfileHeader username={username} error={photoError} onEditPhoto={() => setSheet('photo')} />
        <View className="-mt-[40px] gap-[24px] rounded-t-[32px] bg-auth-background p-[24px]">
          <Entrance spec={motion.activity}>
            <Text
              accessibilityRole="header"
              className="mb-[12px] font-manrope-bold text-[17px] leading-[23px] tracking-[-0.17px] text-auth-text"
            >
              Your activity
            </Text>
            <ActivityStrip
              stats={stats}
              onAppliances={() => router.navigate('/appliances')}
              onDiagnoses={() => router.navigate('/diagnoses')}
            />
          </Entrance>
          <Entrance spec={motion.account}>
            <AccountDetailsCard username={username} email={user?.email ?? 'Unavailable'} />
          </Entrance>
          <Entrance spec={motion.security}>
            <SecurityActions
              onChangePassword={() => router.push('/change-password')}
              onSignOut={() => setSheet('signOut')}
            />
          </Entrance>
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
