import { describe, expect, it } from 'vitest';
import { formatActivityDate, getAppliancePictureKind } from '@/lib/appliance-summary';

const appliance = { brand: 'Samsung', modelNumber: 'WW90T534DAV', nickname: null };

describe('getAppliancePictureKind', () => {
  it('prefers what the backend read in the chats', () => {
    const base = { brand: 'Samsung', modelNumber: null, nickname: null };
    expect(getAppliancePictureKind({ ...base, applianceKind: 'fridge' }, ['Drum will not spin'])).toBe('fridge');
    expect(getAppliancePictureKind({ ...base, applianceKind: 'oven' }, [])).toBe('oven');
    expect(getAppliancePictureKind({ ...base, applianceKind: 'dryer' }, [])).toBe('dryer');
    expect(getAppliancePictureKind(base, ['Oven stays cold'])).toBe('oven');
    expect(getAppliancePictureKind({ ...base, applianceKind: 'toaster' }, [])).toBe('plug');
    expect(getAppliancePictureKind({ ...base, applianceKind: null }, ['Drum will not spin'])).toBe('washer');
  });

  it('reads the appliance and issue words like the current icon does', () => {
    expect(getAppliancePictureKind({ ...appliance, nickname: 'Kettle' }, ['It will not heat'])).toBe('kettle');
  });

  it('recognises a washer from the recent issue text', () => {
    expect(getAppliancePictureKind(appliance, [null, 'Drum will not spin'])).toBe('washer');
  });

  it('shows the plug when nothing is recognised', () => {
    expect(getAppliancePictureKind(appliance, ['It will not start', null])).toBe('plug');
  });
});

describe('formatActivityDate', () => {
  const now = new Date(2026, 11, 16, 15, 0);

  it('says Today for the current local day', () => {
    expect(formatActivityDate(new Date(2026, 11, 16, 0, 5).toISOString(), now)).toBe('Today');
  });

  it('shows month and day for earlier days', () => {
    expect(formatActivityDate(new Date(2026, 10, 14, 12).toISOString(), now)).toMatch(/14/);
  });

  it('never invents a date', () => {
    expect(formatActivityDate(undefined, now)).toBe('—');
    expect(formatActivityDate('nope', now)).toBe('—');
  });
});
