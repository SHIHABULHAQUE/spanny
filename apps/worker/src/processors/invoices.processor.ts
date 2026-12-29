import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Queues } from '@spanny/core';
import { Job } from 'bullmq';

/** Consumer for the `invoices` queue. GST invoice numbering and PDF render to S3. */
@Processor(Queues.INVOICES)
export class InvoicesProcessor extends WorkerHost {
  private readonly logger = new Logger(InvoicesProcessor.name);

  async process(job: Job): Promise<void> {
    switch (job.name) {
      // case Jobs.XXX: return this.someService.handle(job.data);
      default:
        this.logger.warn(`No handler for job ${job.name} (${job.id})`);
    }
  }
}
