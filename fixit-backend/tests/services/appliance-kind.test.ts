import { describe, expect, it } from 'vitest';
import { inferApplianceKind, type KindSession } from '../../src/services/appliance-kind.js';

const session = (user: string[], assistant: string[] = [], symptom: string | null = null): KindSession => ({
  symptom,
  messages: [
    ...user.map((content) => ({ role: 'USER' as const, content })),
    ...assistant.map((content) => ({ role: 'ASSISTANT' as const, content })),
  ],
});

describe('inferApplianceKind', () => {
  it.each([
    ['My washing machine is causing a problem', 'washer'],
    ['The dishwasher will not drain', 'dishwasher'],
    ['Our tumble dryer is not heating', 'dryer'],
    ['Freezer is icing up', 'fridge'],
    ['My AC is not cooling', 'ac'],
    ['The microwave oven sparks', 'microwave'],
    ['Oven stays cold', 'oven'],
    ['Kettle keeps switching off', 'kettle'],
    ['The TV has no picture', 'tv'],
  ])('reads %s', (text, kind) => {
    expect(inferApplianceKind([session([text])])).toBe(kind);
  });

  it('uses the assistant only when the user named nothing', () => {
    expect(inferApplianceKind([session(['It will not spin'], ['Check the washing machine door.'])])).toBe('washer');
    expect(inferApplianceKind([session(['My fridge is warm'], ['Unlike an oven, it…'])])).toBe('fridge');
  });

  it('takes the newest session that names a machine', () => {
    expect(inferApplianceKind([session(['It is broken']), session(['My oven']), session(['My kettle'])])).toBe('oven');
  });

  it('reads the saved symptom and prefers the first machine named', () => {
    expect(inferApplianceKind([session([], [], 'washing machine next to the fridge shakes')])).toBe('washer');
  });

  it.each(['It makes a noise', 'Check the AC power cord', 'The fan and drum are loud', ''])(
    'does not guess from %s',
    (text) => {
      expect(inferApplianceKind([session([text], [text])])).toBeNull();
    },
  );
});
