import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service';

/**
 * Payments module — Razorpay orders, split pay, webhooks, duplicates, orphans, refunds.
 * Owns its tables; other modules use PaymentsService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
