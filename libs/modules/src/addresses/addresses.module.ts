import { Module } from '@nestjs/common';
import { AddressesService } from './addresses.service';

/**
 * Addresses module — Customer saved addresses.
 * Owns its tables; other modules use AddressesService, never its tables directly.
 * Add controllers here under /v1/c, /v1/p or /v1/admin when building the APIs.
 */
@Module({
  providers: [AddressesService],
  exports: [AddressesService],
})
export class AddressesModule {}
