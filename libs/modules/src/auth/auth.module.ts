import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { ProvidersModule } from '../providers/providers.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionsService } from './sessions.service';

/**
 * Auth module — mobile + OTP login, JWT access + rotating refresh, sessions.
 * Routes: /v1/auth/* (see AuthController). Users are created through
 * CustomersService / ProvidersService, never by writing their tables here.
 */
@Module({
  imports: [CustomersModule, ProvidersModule],
  controllers: [AuthController],
  providers: [AuthService, SessionsService],
  exports: [AuthService, SessionsService],
})
export class AuthModule {}
