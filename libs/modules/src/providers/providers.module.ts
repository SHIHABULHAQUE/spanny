import { Module } from '@nestjs/common';
import { ProvidersService } from './providers.service';

/**
 * Providers module — Onboarding wizard, provider_services, brands, trucks, packages, KYC, bank, application review.
 * Owns its tables; other modules use ProvidersService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [ProvidersService],
  exports: [ProvidersService],
})
export class ProvidersModule {}
