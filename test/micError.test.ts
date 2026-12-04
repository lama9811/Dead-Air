// Unit tests for the pure mic error mapping (task 13.2). R2.5–R2.10.
import { describe, it, expect } from 'vitest';
import { micErrorKind, MicError, type MicEnvironment, type MicErrorKind } from '../src/audio/ggwave';

const OK: MicEnvironment = { hasGetUserMedia: true, secureContext: true };
const NO_GUM: MicEnvironment = { hasGetUserMedia: false, secureContext: true };
const INSECURE: MicEnvironment = { hasGetUserMedia: true, secureContext: false };
const NEITHER: MicEnvironment = { hasGetUserMedia: false, secureContext: false };

const KNOWN_NAMES = ['NotAllowedError', 'NotFoundError', 'NotReadableError'];
const OTHER_NAMES: (string | undefined)[] = [
  undefined,
  '',
  'Error',
  'TypeError',
  'AbortError',
  'OverconstrainedError',
  'SecurityError',
  'PermissionDeniedError', // old Chrome name; not in the spec's list
  'notallowederror', // names are case-sensitive
  'SomethingNew',
];

describe('micErrorKind', () => {
  it('maps NotAllowedError to denied', () => {
    expect(micErrorKind('NotAllowedError', OK)).toBe('denied');
  });

  it('maps NotFoundError to not-found', () => {
    expect(micErrorKind('NotFoundError', OK)).toBe('not-found');
  });

  it('maps NotReadableError to not-readable', () => {
    expect(micErrorKind('NotReadableError', OK)).toBe('not-readable');
  });

  it('maps missing getUserMedia to unsupported, whatever the error name', () => {
    for (const name of [...KNOWN_NAMES, ...OTHER_NAMES]) {
      expect(micErrorKind(name, NO_GUM)).toBe('unsupported');
    }
  });

  it('maps an insecure context to unsupported, whatever the error name', () => {
    for (const name of [...KNOWN_NAMES, ...OTHER_NAMES]) {
      expect(micErrorKind(name, INSECURE)).toBe('unsupported');
      expect(micErrorKind(name, NEITHER)).toBe('unsupported');
    }
  });

  it('maps unknown names, including undefined, to unknown', () => {
    for (const name of OTHER_NAMES) {
      expect(micErrorKind(name, OK)).toBe('unknown');
    }
  });

  it('maps only NotAllowedError to denied', () => {
    const envs = [OK, NO_GUM, INSECURE, NEITHER];
    const names = [...KNOWN_NAMES, ...OTHER_NAMES, 'DevicesNotFoundError', 'TrackStartError'];
    for (const env of envs) {
      for (const name of names) {
        const kind: MicErrorKind = micErrorKind(name, env);
        const shouldBeDenied = name === 'NotAllowedError' && env === OK;
        expect(kind === 'denied', `${String(name)} with ${JSON.stringify(env)}`).toBe(shouldBeDenied);
      }
    }
  });
});

describe('MicError', () => {
  it('keeps the kind and the browser message unchanged', () => {
    const e = new MicError('not-readable', 'Could not start audio source');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('MicError');
    expect(e.kind).toBe('not-readable');
    expect(e.browserMessage).toBe('Could not start audio source');
    expect(e.message).toBe('Could not start audio source');
  });
});
