import { Module } from '@nestjs/common';
import { ReviewsService } from './reviews.service';

/**
 * Reviews module — Dual rating, rating reminder, aggregates.
 * Owns its tables; other modules use ReviewsService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
