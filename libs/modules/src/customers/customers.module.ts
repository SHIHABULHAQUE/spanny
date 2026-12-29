import { Module } from '@nestjs/common';
import { CustomersService } from './customers.service';

/**
 * Customers module — Profile, language, notification toggle, arrival OTP.
 * Owns its tables; other modules use CustomersService, never its tables directly.
 * Add controllers here under /v1/c when building the profile APIs.
 */
@Module({
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
