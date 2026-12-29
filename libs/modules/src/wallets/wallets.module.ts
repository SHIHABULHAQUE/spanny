import { Module } from '@nestjs/common';
import { WalletsService } from './wallets.service';

/**
 * Wallets module — Ledger, holds, top-ups, credits, provider settlement & payouts.
 * Owns its tables; other modules use WalletsService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [WalletsService],
  exports: [WalletsService],
})
export class WalletsModule {}
