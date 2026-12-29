import { Module } from '@nestjs/common';
import { TrackingService } from './tracking.service';

/**
 * Tracking module — WS gateway, location fan-out, ETA.
 * Owns its tables; other modules use TrackingService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [TrackingService],
  exports: [TrackingService],
})
export class TrackingModule {}
