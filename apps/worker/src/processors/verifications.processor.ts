import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Queues } from '@spanny/core';
import { Job } from 'bullmq';

/** Consumer for the `verifications` queue. RTO/VAHAN and KYC vendor calls. */
@Processor(Queues.VERIFICATIONS)
export class VerificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(VerificationsProcessor.name);

  async process(job: Job): Promise<void> {
    switch (job.name) {
      // case Jobs.XXX: return this.someService.handle(job.data);
      default:
        this.logger.warn(`No handler for job ${job.name} (${job.id})`);
    }
  }
}
