import { Inject, Injectable, Optional } from '@nestjs/common';
import * as argon2 from 'argon2';

// Precomputed valid Argon2id hash used when an account does not exist so
// login timing stays consistent and does not leak registered email addresses.
const DUMMY_ARGON2ID_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$YWFhYWFhYWFhYWFhYWFhYQ$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export const PASSWORD_HASHER_OPTIONS = Symbol('PASSWORD_HASHER_OPTIONS');

export interface PasswordHasherOptions {
  memoryCost?: number;
  timeCost?: number;
  parallelism?: number;
}

@Injectable()
export class PasswordHasher {
  private readonly memoryCost: number;
  private readonly timeCost: number;
  private readonly parallelism: number;

  constructor(
    @Optional()
    @Inject(PASSWORD_HASHER_OPTIONS)
    options: PasswordHasherOptions = {},
  ) {
    this.memoryCost = options.memoryCost ?? 65_536; // 64 MiB
    this.timeCost = options.timeCost ?? 3;
    this.parallelism = options.parallelism ?? 1;
  }

  async hash(plainPassword: string): Promise<string> {
    if (!plainPassword || Buffer.byteLength(plainPassword, 'utf8') > 4096) {
      throw new Error('Password must be between 1 and 4096 bytes');
    }

    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: this.memoryCost,
      timeCost: this.timeCost,
      parallelism: this.parallelism,
    });
  }

  async verify(
    plainPassword: string,
    storedHash: string | null | undefined,
  ): Promise<boolean> {
    if (!plainPassword || Buffer.byteLength(plainPassword, 'utf8') > 4096) {
      return false;
    }

    const hashToCheck = storedHash || DUMMY_ARGON2ID_HASH;
    try {
      const matched = await argon2.verify(hashToCheck, plainPassword);
      return Boolean(storedHash) && matched;
    } catch {
      return false;
    }
  }

  needsRehash(storedHash: string): boolean {
    try {
      return argon2.needsRehash(storedHash, {
        memoryCost: this.memoryCost,
        timeCost: this.timeCost,
        parallelism: this.parallelism,
      });
    } catch {
      return true;
    }
  }
}
