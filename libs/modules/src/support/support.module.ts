import { Module } from '@nestjs/common';
import { SupportService } from './support.service';

/**
 * Support module — FAQs, legal docs, support contacts.
 * Owns its tables; other modules use SupportService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [SupportService],
  exports: [SupportService],
})
export class SupportModule {}
