import { Module } from '@nestjs/common';
import { CoreModule } from '@spanny/core';
import { DomainModule } from '@spanny/modules';
import { BookingsProcessor } from './processors/bookings.processor';
import { DispatchProcessor } from './processors/dispatch.processor';
import { InvoicesProcessor } from './processors/invoices.processor';
import { NotificationsProcessor } from './processors/notifications.processor';
import { PaymentsProcessor } from './processors/payments.processor';
import { PayoutsProcessor } from './processors/payouts.processor';
import { VerificationsProcessor } from './processors/verifications.processor';
import { SchedulesService } from './schedules.service';

/** No HTTP: BullMQ consumers only. Reuses the same domain services as the api. */
@Module({
  imports: [CoreModule, DomainModule],
  providers: [
    BookingsProcessor,
    DispatchProcessor,
    PaymentsProcessor,
    InvoicesProcessor,
    NotificationsProcessor,
    PayoutsProcessor,
    VerificationsProcessor,
    SchedulesService,
  ],
})
export class WorkerModule {}
