import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthEmailService } from './auth-email.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [AuthService, AuthEmailService],
  exports: [AuthService, AuthEmailService],
})
export class AuthModule {}
