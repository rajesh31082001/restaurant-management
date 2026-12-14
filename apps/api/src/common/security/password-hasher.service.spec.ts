import { describe, expect, it } from 'vitest';
import { PasswordHasher } from './password-hasher.service.js';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher({
    memoryCost: 1024,
    timeCost: 1,
    parallelism: 1,
  });

  it('hashes passwords with Argon2id and verifies matching password', async () => {
    const hash = await hasher.hash('SuperSecret#2026');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('SuperSecret#2026');
    await expect(hasher.verify('SuperSecret#2026', hash)).resolves.toBe(true);
    await expect(hasher.verify('WrongPassword', hash)).resolves.toBe(false);
  });

  it('returns false safely when storedHash is null or undefined', async () => {
    await expect(hasher.verify('any-password', null)).resolves.toBe(false);
    await expect(hasher.verify('any-password', undefined)).resolves.toBe(false);
  });

  it('rejects empty or oversized passwords', async () => {
    await expect(hasher.hash('')).rejects.toThrow();
    await expect(hasher.hash('a'.repeat(4097))).rejects.toThrow();
  });
});
