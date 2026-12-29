import { Module } from '@nestjs/common';
import { BookingsService } from './bookings.service';

/**
 * Bookings module — Create (idempotent), state machine, cancel, reschedule, recovery ("Continue Booking").
 * Owns its tables; other modules use BookingsService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
