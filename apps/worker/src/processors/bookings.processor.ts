import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Queues } from '@spanny/core';
import { Job } from 'bullmq';

/** Consumer for the `bookings` queue. Accept/payment timeouts, slot hold expiry, car wash reminders. */
@Processor(Queues.BOOKINGS)
export class BookingsProcessor extends WorkerHost {
  private readonly logger = new Logger(BookingsProcessor.name);

  async process(job: Job): Promise<void> {
    switch (job.name) {
      // case Jobs.XXX: return this.someService.handle(job.data);
      default:
        this.logger.warn(`No handler for job ${job.name} (${job.id})`);
    }
  }
}
