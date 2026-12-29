import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

/**
 * Notifications module — FCM sender, templates (EN/HI/ML), inbox.
 * Owns its tables; other modules use NotificationsService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
