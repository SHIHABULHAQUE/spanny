import { Module } from '@nestjs/common';
import { ReferralsService } from './referrals.service';

/**
 * Referrals module — Coupon binding, 1st-completion reward.
 * Owns its tables; other modules use ReferralsService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [ReferralsService],
  exports: [ReferralsService],
})
export class ReferralsModule {}
