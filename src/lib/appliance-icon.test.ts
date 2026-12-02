import { describe, expect, it } from 'vitest';
import { FALLBACK_APPLIANCE_ICON, getApplianceIcon } from '@/lib/appliance-icon';

describe('getApplianceIcon', () => {
  it('matches common appliances from free text', () => {
    expect(getApplianceIcon('Samsung', 'washing machine')).toBe('washing-machine');
    expect(getApplianceIcon("Washer won't drain")).toBe('washing-machine');
    expect(getApplianceIcon('LG', null, 'fridge is warm')).toBe('fridge-outline');
    expect(getApplianceIcon('Refrigerator leaking')).toBe('fridge-outline');
    expect(getApplianceIcon('Daikin air conditioner')).toBe('air-conditioner');
    expect(getApplianceIcon('AC not cooling')).toBe('air-conditioner');
    expect(getApplianceIcon('Microwave sparks')).toBe('microwave');
    expect(getApplianceIcon('Oven will not heat')).toBe('stove');
    expect(getApplianceIcon('Kettle switches off')).toBe('kettle-outline');
  });

  it('prefers the more specific appliance (dryer, dishwasher) over washer words', () => {
    expect(getApplianceIcon('Tumble dryer')).toBe('tumble-dryer');
    expect(getApplianceIcon('Dishwasher not draining')).toBe('dishwasher');
  });

  it('does not match inside other words', () => {
    expect(getApplianceIcon('Haier')).toBe(FALLBACK_APPLIANCE_ICON);
    expect(getApplianceIcon('Pacman')).toBe(FALLBACK_APPLIANCE_ICON);
  });

  it('falls back to the neutral plug with no usable text', () => {
    expect(getApplianceIcon()).toBe(FALLBACK_APPLIANCE_ICON);
    expect(getApplianceIcon('', null, undefined, '   ')).toBe(FALLBACK_APPLIANCE_ICON);
  });
});
