import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation.js';

const VALID_BASE_ENV = {
  DATABASE_URL:
    'postgresql://restro_user:secret@localhost:5433/restro_management',
  JWT_ACCESS_SECRET: 'a_very_long_test_access_secret_at_least_32_chars',
  JWT_REFRESH_SECRET: 'a_very_long_test_refresh_secret_at_least_32_chars',
};

describe('validateEnv', () => {
  it('accepts valid required configuration and applies defaults', () => {
    const validated = validateEnv(VALID_BASE_ENV);

    expect(validated).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      APP_NAME: 'restro-api',
      REDIS_URL: 'redis://localhost:6379',
    });
  });

  it('throws when DATABASE_URL is missing', () => {
    expect(() =>
      validateEnv({
        JWT_ACCESS_SECRET: VALID_BASE_ENV.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: VALID_BASE_ENV.JWT_REFRESH_SECRET,
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('throws when JWT secrets are shorter than 32 characters', () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        JWT_ACCESS_SECRET: 'too_short',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('throws when PORT is invalid', () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        PORT: 99999,
      }),
    ).toThrow(/PORT/);
  });

  it('rejects identical or placeholder JWT secrets in production', () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        NODE_ENV: 'production',
        JWT_REFRESH_SECRET: VALID_BASE_ENV.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/must differ in production/);

    expect(() =>
      validateEnv({
        ...VALID_BASE_ENV,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'replace_with_a_long_random_secret_123456',
      }),
    ).toThrow(/placeholder credentials/);
  });
});
