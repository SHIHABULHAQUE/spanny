import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service';

/**
 * Catalog module — Services, sub-services, scope items, zones, serviceability, disruption flags.
 * Owns its tables; other modules use CatalogService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
