import { Alert } from 'react-native';
import type { DeleteConfirmation } from '@/lib/appliance-deletion';

/*
 * Native prompts for deleting an appliance, moved unchanged out of the Home
 * screen when the Saved appliances grid moved to the Appliances tab. Wire them
 * to `startApplianceDeletion` wherever the delete action is re-homed.
 */

/** Resolves true only on an explicit confirm tap; dismissing counts as cancel. */
export function confirmDeletion({ title, message, confirmLabel }: DeleteConfirmation): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export function showDeletionFailure(message: string, retry: () => void): void {
  Alert.alert('Couldn’t delete appliance', message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Try again', onPress: retry },
  ]);
}
