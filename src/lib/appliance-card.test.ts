import { describe, expect, it } from 'vitest';
import { getApplianceCardText, getApplianceIconKind } from '@/lib/appliance-card';
import type { Appliance } from '@/types/home';

const base: Appliance = {
  id: 'a1',
  brand: 'Samsung',
  modelNumber: null,
  nickname: null,
  createdAt: '2026-11-20T09:00:00.000Z',
  updatedAt: '2026-11-20T09:00:00.000Z',
};

describe('getApplianceIconKind', () => {
  it('recognises the four supported appliances from the words the user typed', () => {
    expect(getApplianceIconKind({ ...base, nickname: 'Laundry washer' })).toBe('washer');
    expect(getApplianceIconKind({ ...base, nickname: 'Washing machine' })).toBe('washer');
    expect(getApplianceIconKind({ ...base, nickname: 'Kitchen kettle' })).toBe('kettle');
    expect(getApplianceIconKind({ ...base, nickname: 'Fridge' })).toBe('fridge');
    expect(getApplianceIconKind({ ...base, nickname: 'Chest freezer' })).toBe('fridge');
  });

  it('does not read a dishwasher as a washer', () => {
    expect(getApplianceIconKind({ ...base, nickname: 'Dishwasher' })).toBe('dishwasher');
    expect(getApplianceIconKind({ ...base, nickname: 'Dish washer' })).toBe('dishwasher');
  });

  it('recognises air conditioners, microwaves and TVs', () => {
    expect(getApplianceIconKind({ ...base, nickname: 'Bedroom AC' })).toBe('ac');
    expect(getApplianceIconKind({ ...base, nickname: 'Split air conditioner' })).toBe('ac');
    expect(getApplianceIconKind({ ...base, nickname: 'Microwave' })).toBe('micro');
    expect(getApplianceIconKind({ ...base, nickname: 'Living room TV' })).toBe('tv');
    expect(getApplianceIconKind({ ...base, nickname: 'Samsung television' })).toBe('tv');
  });

  it('falls back to the plug when nothing matches', () => {
    expect(getApplianceIconKind(base)).toBe('plug');
    expect(getApplianceIconKind({ ...base, brand: 'Bosch', modelNumber: 'SMS46' })).toBe('plug');
  });
});

describe('getApplianceCardText', () => {
  it('uses the nickname as the title and brand · model as the detail', () => {
    const text = getApplianceCardText({ ...base, nickname: 'Washer', modelNumber: 'WW90T4040' });
    expect(text.title).toBe('Washer');
    expect(text.detail).toBe('Samsung · WW90T4040');
    expect(text.added).toMatch(/^Added /);
  });

  it('shows only the brand when a nicknamed appliance has no model', () => {
    expect(getApplianceCardText({ ...base, nickname: 'Washer' }).detail).toBe('Samsung');
  });

  it('falls back to the brand and the model line without a nickname', () => {
    expect(getApplianceCardText({ ...base, modelNumber: 'WW90' })).toMatchObject({ title: 'Samsung', detail: 'Model WW90' });
    expect(getApplianceCardText(base).detail).toBe('Model not added');
  });

  it('omits the added label for an unusable date', () => {
    expect(getApplianceCardText({ ...base, createdAt: 'nope' }).added).toBe('');
  });
});
