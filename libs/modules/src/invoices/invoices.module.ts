import { Module } from '@nestjs/common';
import { InvoicesService } from './invoices.service';

/**
 * Invoices module — GST invoice numbers, PDF render.
 * Owns its tables; other modules use InvoicesService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [InvoicesService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
