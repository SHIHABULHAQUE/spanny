import { Module } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';

/**
 * Vehicles module — Catalog (read-only), garage, 25-cap, soft delete, RTO verify job.
 * Owns its tables; other modules use VehiclesService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [VehiclesService],
  exports: [VehiclesService],
})
export class VehiclesModule {}
