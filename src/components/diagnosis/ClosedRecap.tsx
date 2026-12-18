import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { ChatIcon } from '@/components/diagnosis/ChatIcon';
import { RecapStats } from '@/components/diagnosis/RecapStats';
import { authColors } from '@/constants/theme';
import type { RecapCounts } from '@/lib/diagnosis-chat-actions';

interface Props {
  fixed: boolean;
  counts: RecapCounts;
  /** "Just now", "2 hr ago". */
  when: string;
}

/** The recap at the end of a closed chat (mockup screen 6: `.recap` under a day chip). */
export function ClosedRecap({ fixed, counts, when }: Props) {
  const [run, setRun] = useState(0);

  return (
    <View className="gap-[16px]">
      <View className="self-center rounded-full border border-auth-border bg-auth-surface px-[10px] py-[4px]">
        <Text className="font-manrope-bold text-[11px] leading-[15px] text-auth-text-muted">
          {fixed ? `You marked it fixed · ${when}` : `Closed as not resolved · ${when}`}
        </Text>
      </View>
      <View className="gap-[6px]">
        <View className="flex-row items-center gap-[8px]">
          <AppIconImage size={28} radius={9} />
          <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-text">Fixit AI</Text>
        </View>
        <View
          className={`ml-[36px] w-[272px] rounded-[20px] border-[1.5px] bg-auth-surface px-[16px] pb-[12px] pt-[14px] ${
            fixed ? 'border-chat-done-border' : 'border-auth-warning-border'
          }`}
        >
          <View className="flex-row items-center gap-[8px]">
            <ChatIcon name="finish" size={18} color={fixed ? authColors.success : authColors.warning} />
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-text">Diagnosis finished</Text>
            <View
              className={`ml-auto h-[22px] justify-center rounded-full px-[8px] ${fixed ? 'bg-auth-success-soft' : 'bg-auth-warning-soft'}`}
            >
              <Text
                className={`font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.42px] ${fixed ? 'text-auth-success' : 'text-auth-warning'}`}
              >
                {fixed ? 'FIXED' : 'NOT FIXED'}
              </Text>
            </View>
          </View>
          <View className="mt-[10px]">
            <RecapStats fixed={fixed} counts={counts} runKey={run} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Replay the summary"
            onPress={() => setRun((value) => value + 1)}
            hitSlop={10}
            className="mt-[6px] h-[24px] items-center justify-center self-end rounded-[8px] bg-auth-brand-soft px-[8px]"
          >
            <Text className="font-manrope-bold text-[11px] leading-[14px] text-auth-brand">↻ Replay</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
