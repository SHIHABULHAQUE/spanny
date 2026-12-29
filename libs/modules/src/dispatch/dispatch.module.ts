import { Module } from '@nestjs/common';
import { DispatchService } from './dispatch.service';

/**
 * Dispatch module — Candidate search, offers, first-accept-wins, radius retries.
 * Owns its tables; other modules use DispatchService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [DispatchService],
  exports: [DispatchService],
})
export class DispatchModule {}
