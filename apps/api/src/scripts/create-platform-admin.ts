import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { PasswordHasher } from '../common/security/password-hasher.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { UserStatus } from '../generated/prisma/enums.js';

async function main(): Promise<void> {
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD;
  const name = process.env.PLATFORM_ADMIN_NAME?.trim() || 'Platform Top Admin';

  if (!email || !password || password.length < 8) {
    throw new Error(
      'Set PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD (min 8 chars) before running.',
    );
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });

  try {
    const prisma = app.get(PrismaService);
    const hasher = app.get(PasswordHasher);
    const passwordHash = await hasher.hash(password);

    const user = await prisma.user.upsert({
      where: { email },
      create: {
        email,
        name,
        passwordHash,
        isPlatformAdmin: true,
        status: UserStatus.ACTIVE,
      },
      update: {
        name,
        passwordHash,
        isPlatformAdmin: true,
        status: UserStatus.ACTIVE,
      },
      select: {
        id: true,
        email: true,
        name: true,
        isPlatformAdmin: true,
        status: true,
      },
    });

    console.log('PLATFORM_ADMIN_READY:', JSON.stringify(user));
  } finally {
    await app.close();
  }
}

void main();
