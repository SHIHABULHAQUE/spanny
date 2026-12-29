import { Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service';

/**
 * Availability module — Online toggle, live location (Redis GEO), car wash slots & holds.
 * Owns its tables; other modules use AvailabilityService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
