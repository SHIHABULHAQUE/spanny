import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CustomersModule } from './customers/customers.module';
import { AddressesModule } from './addresses/addresses.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { CatalogModule } from './catalog/catalog.module';
import { PricingModule } from './pricing/pricing.module';
import { ProvidersModule } from './providers/providers.module';
import { AvailabilityModule } from './availability/availability.module';
import { BookingsModule } from './bookings/bookings.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { TrackingModule } from './tracking/tracking.module';
import { PaymentsModule } from './payments/payments.module';
import { WalletsModule } from './wallets/wallets.module';
import { InvoicesModule } from './invoices/invoices.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ReferralsModule } from './referrals/referrals.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SupportModule } from './support/support.module';
import { AdminModule } from './admin/admin.module';

const DOMAIN_MODULES = [
  AuthModule,
  CustomersModule,
  AddressesModule,
  VehiclesModule,
  CatalogModule,
  PricingModule,
  ProvidersModule,
  AvailabilityModule,
  BookingsModule,
  DispatchModule,
  TrackingModule,
  PaymentsModule,
  WalletsModule,
  InvoicesModule,
  ReviewsModule,
  ReferralsModule,
  NotificationsModule,
  SupportModule,
  AdminModule,
];

/** All business modules. Imported by both api and worker. */
@Module({
  imports: DOMAIN_MODULES,
  exports: DOMAIN_MODULES,
})
export class DomainModule {}
