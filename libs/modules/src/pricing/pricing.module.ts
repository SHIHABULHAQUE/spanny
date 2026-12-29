import { Module } from '@nestjs/common';
import { PricingService } from './pricing.service';

/**
 * Pricing module — Price book, towing fare calculator, GST split.
 * Owns its tables; other modules use PricingService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
