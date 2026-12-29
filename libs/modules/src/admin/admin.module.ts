import { Module } from '@nestjs/common';
import { AdminService } from './admin.service';

/**
 * Admin module — Admin auth (email+pw+TOTP), RBAC, config, manual wallet credit, audit.
 * Owns its tables; other modules use AdminService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
