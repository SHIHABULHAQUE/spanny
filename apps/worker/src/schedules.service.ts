import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Jobs, Queues } from '@spanny/core';
import { Queue } from 'bullmq';

/** Repeating jobs. upsertJobScheduler is idempotent, so every worker task can call it on boot. */
@Injectable()
export class SchedulesService implements OnApplicationBootstrap {
  constructor(@InjectQueue(Queues.PAYMENTS) private readonly payments: Queue) {}

  async onApplicationBootstrap() {
    // §4.3.5: fetch Razorpay status for PROCESSING payments older than 5 min.
    await this.payments.upsertJobScheduler(
      'payment-reconcile',
      { every: 10 * 60 * 1000 },
      { name: Jobs.PAYMENT_RECONCILE },
    );
  }
}
