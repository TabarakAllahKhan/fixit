import { describe, expect, it } from 'vitest';
import {
  extractExplicitUserModelNumbers,
  extractUserModelNumbers,
  extractUserModelScopes,
  hasTrustedModel,
  parsePersistedTrustedApplianceIdentity,
  resolveTrustedApplianceIdentity,
  toPersistedTrustedApplianceIdentity,
} from '../../src/services/ai/appliance-identity.js';

const appliance = {
  brand: 'TrustedBrand',
  modelNumber: null,
};

function resolve(overrides: Partial<Parameters<typeof resolveTrustedApplianceIdentity>[0]> = {}) {
  return resolveTrustedApplianceIdentity({
    appliance,
    userMessages: [],
    currentUserContent: '',
    ...overrides,
  });
}

describe('trusted appliance identity extraction', () => {
  it('extracts model-shaped USER tokens without promoting short error codes', () => {
    expect(extractUserModelNumbers('My model is WW80T3040WW and error FE shows')).toEqual([
      'WW80T3040WW',
    ]);
    expect(extractUserModelNumbers('Error E1 on my washer')).toEqual([]);
    expect(extractUserModelNumbers('top-load washer')).toEqual([]);
  });

  it('recognizes explicit model statements as user corrections', () => {
    expect(extractExplicitUserModelNumbers('Please use model WW80T3040WW')).toEqual([
      'WW80T3040WW',
    ]);
    expect(extractExplicitUserModelNumbers('The model number is TB-100')).toEqual(['TB-100']);
  });

  it('extracts configuration scope from USER text without any appliance category', () => {
    expect(extractUserModelScopes('It is a top-load washer')).toEqual(['TOP_LOAD']);
    expect(extractUserModelScopes('My front loader stops mid-cycle')).toEqual(['FRONT_LOAD']);
    expect(extractUserModelScopes('It has a French door and bottom freezer')).toEqual([
      'FRENCH_DOOR_BOTTOM_FREEZER',
    ]);
    expect(extractUserModelScopes('WW80T3040WW')).toEqual([]);
    expect(extractUserModelScopes('My Dyson V15 vacuum keeps pulsing')).toEqual([]);
    expect(extractUserModelScopes('Philips air fryer shows no heat')).toEqual([]);
  });

  it('returns every scope named in one message so the resolver can flag the conflict', () => {
    expect(extractUserModelScopes('Is it top-load or front-load? Not sure')).toEqual([
      'TOP_LOAD',
      'FRONT_LOAD',
    ]);
  });
});

describe('resolveTrustedApplianceIdentity', () => {
  it('always takes the brand from the supplied appliance record and has no category', () => {
    const identity = resolve({
      appliance: { brand: 'FreshRecord', modelNumber: null },
      persisted: { brand: 'OldValue' },
      currentUserContent: 'Model WW80T3040WW',
    });

    expect(identity.brand).toBe('FreshRecord');
    expect(identity).not.toHaveProperty('category');
    expect(toPersistedTrustedApplianceIdentity(identity)).not.toHaveProperty('category');
  });

  it('resolves any appliance from the trusted row and USER messages only', () => {
    const identity = resolve({
      appliance: { brand: 'AnyBrand', modelNumber: 'REGISTERED-2' },
      persisted: {
        version: 1,
        modelNumber: 'USER-OLD',
        modelSource: 'USER_MESSAGE',
        modelScope: 'TOP_LOAD',
        scopeSource: 'USER_MESSAGE',
      },
      userMessages: ['Model USER-OLD'],
      currentUserContent: 'It is a top-load washer showing FE',
    });

    expect(identity).toMatchObject({
      brand: 'AnyBrand',
      modelNumber: 'REGISTERED-2',
      modelSource: 'APPLIANCE',
      modelScope: 'TOP_LOAD',
      scopeSource: 'USER_MESSAGE',
      needsModelScope: false,
    });
    expect(hasTrustedModel(identity)).toBe(true);
  });

  it('parses an identity persisted before category removal', () => {
    // The persisted shape never carried a category, so pre-existing session
    // context keeps working without any JSON migration.
    const persisted = {
      version: 1,
      modelNumber: 'WW80T3040WW',
      modelSource: 'USER_MESSAGE',
      modelScope: 'FRONT_LOAD',
      scopeSource: 'USER_MESSAGE',
    };
    expect(parsePersistedTrustedApplianceIdentity(persisted)).toEqual(persisted);

    const identity = resolve({ persisted, currentUserContent: 'Still showing the code' });
    expect(identity).toMatchObject({
      modelNumber: 'WW80T3040WW',
      modelSource: 'USER_MESSAGE',
      modelScope: 'FRONT_LOAD',
      scopeSource: 'USER_MESSAGE',
    });
  });

  it('treats different scopes in one message as a conflict with a null scope', () => {
    const identity = resolve({ currentUserContent: 'It might be top-load or front-load' });

    expect(identity.modelScope).toBeNull();
    expect(identity.scopeSource).toBeNull();
    expect(identity.scopeConflict).toBe(true);
  });

  it('retains model and scope conflicts', () => {
    const identity = resolve({
      appliance: { brand: 'AnyBrand', modelNumber: null },
      persisted: {
        version: 1,
        modelNumber: null,
        modelSource: null,
        modelScope: null,
        scopeSource: null,
        scopeConflict: true,
      },
      userMessages: ['Model WW80T3040AA'],
      currentUserContent: 'No, the model is WW80T3040BB',
    });

    expect(identity.modelNumber).toBeNull();
    expect(identity.modelConflict).toBe(true);
    expect(identity.modelScope).toBeNull();
    expect(identity.scopeConflict).toBe(true);
    expect(hasTrustedModel(identity)).toBe(false);
  });

  it('gives a registered model absolute precedence over user and persisted claims', () => {
    const identity = resolve({
      appliance: { brand: 'TrustedBrand', modelNumber: 'REGISTERED-1' },
      persisted: {
        version: 1,
        modelNumber: 'OLD-PERSISTED',
        modelSource: 'USER_MESSAGE',
        modelScope: null,
        scopeSource: null,
      },
      userMessages: ['Model USER-1'],
      currentUserContent: 'Actually model USER-2, and it is front-load',
    });

    expect(identity).toMatchObject({
      modelNumber: 'REGISTERED-1',
      modelSource: 'APPLIANCE',
      modelConflict: false,
      modelScope: 'FRONT_LOAD',
      scopeSource: 'USER_MESSAGE',
    });
    expect(hasTrustedModel(identity)).toBe(true);
  });

  it('uses a changed registered model on the next resolution', () => {
    const first = resolve({
      appliance: { brand: 'TrustedBrand', modelNumber: 'OLD-MODEL' },
    });
    const second = resolve({
      appliance: { brand: 'TrustedBrand', modelNumber: 'NEW-MODEL' },
      persisted: toPersistedTrustedApplianceIdentity(first),
    });

    expect(second.modelNumber).toBe('NEW-MODEL');
    expect(second.modelSource).toBe('APPLIANCE');
  });

  it('does not promote a stale APPLIANCE-source model after the registered model is cleared', () => {
    const identity = resolve({
      appliance: { brand: 'TrustedBrand', modelNumber: null },
      persisted: {
        version: 1,
        modelNumber: 'OLD-REGISTERED',
        modelSource: 'APPLIANCE',
        modelScope: 'TOP_LOAD',
        scopeSource: 'USER_MESSAGE',
      },
      currentUserContent: 'Still not draining',
    });

    expect(identity.modelNumber).toBeNull();
    expect(identity.modelSource).toBeNull();
    expect(identity.needsModelNumber).toBe(true);
    expect(hasTrustedModel(identity)).toBe(false);
  });

  it('ignores legacy unversioned persisted identity fields', () => {
    expect(
      parsePersistedTrustedApplianceIdentity({
        confirmedModelNumber: 'LEGACY-1',
        modelNumberSource: 'USER_MESSAGE',
        modelScope: 'TOP_LOAD',
      }),
    ).toBeNull();

    const identity = resolve({
      persisted: {
        confirmedModelNumber: 'LEGACY-1',
        modelNumberSource: 'USER_MESSAGE',
        modelScope: 'TOP_LOAD',
      },
      currentUserContent: 'Not draining',
    });

    expect(identity.modelNumber).toBeNull();
    expect(identity.modelScope).toBeNull();
  });

  it('persists a user-confirmed model only with versioned USER_MESSAGE provenance', () => {
    const first = resolve({ currentUserContent: 'My washer model is USER-MODEL-1' });
    const persisted = toPersistedTrustedApplianceIdentity(first);

    expect(persisted).toEqual({
      version: 1,
      modelNumber: 'USER-MODEL-1',
      modelSource: 'USER_MESSAGE',
      modelScope: null,
      scopeSource: null,
    });

    const second = resolve({
      persisted,
      currentUserContent: 'What should I check next?',
    });
    expect(second).toMatchObject({
      modelNumber: 'USER-MODEL-1',
      modelSource: 'USER_MESSAGE',
      needsModelNumber: false,
    });
  });

  it('rejects conflicting USER model claims instead of selecting one', () => {
    const identity = resolve({
      userMessages: ['Model WW80T3040AA'],
      currentUserContent: 'No, the model is WW80T3040BB',
    });

    expect(identity.modelNumber).toBeNull();
    expect(identity.modelSource).toBeNull();
    expect(identity.modelConflict).toBe(true);
    expect(identity.needsModelNumber).toBe(true);
    expect(hasTrustedModel(identity)).toBe(false);
  });

  it('accepts an explicit USER correction after a persisted conflict', () => {
    const conflicted = resolve({
      userMessages: ['Model WW80T3040AA'],
      currentUserContent: 'No, the model is WW80T3040BB',
    });
    expect(conflicted.modelConflict).toBe(true);

    const corrected = resolve({
      persisted: toPersistedTrustedApplianceIdentity(conflicted),
      currentUserContent: 'The model is WW80T3040CC',
    });

    expect(corrected.modelNumber).toBe('WW80T3040CC');
    expect(corrected.modelSource).toBe('USER_MESSAGE');
    expect(corrected.modelConflict).toBe(false);
  });

  it('does not infer configuration scope from a model number alone', () => {
    const identity = resolve({ currentUserContent: 'WW80T3040WW shows FE' });

    expect(identity.modelNumber).toBe('WW80T3040WW');
    expect(identity.modelScope).toBeNull();
    expect(identity.scopeSource).toBeNull();
    expect(identity.needsModelScope).toBe(true);
  });

  it('persists USER-stated scope separately from the model', () => {
    const identity = resolve({
      currentUserContent: 'It is a top-load washer, model WW80T3040WW',
    });

    expect(identity.modelScope).toBe('TOP_LOAD');
    expect(identity.scopeSource).toBe('USER_MESSAGE');
    expect(toPersistedTrustedApplianceIdentity(identity)).toMatchObject({
      version: 1,
      modelSource: 'USER_MESSAGE',
      modelScope: 'TOP_LOAD',
      scopeSource: 'USER_MESSAGE',
    });
  });

  it('treats conflicting scope claims as unknown scope', () => {
    const identity = resolve({
      userMessages: ['It is a top-load washer'],
      currentUserContent: 'Actually it is front-load',
    });

    expect(identity.modelScope).toBeNull();
    expect(identity.scopeSource).toBeNull();
    expect(identity.scopeConflict).toBe(true);
    expect(identity.needsModelScope).toBe(true);
  });
});
