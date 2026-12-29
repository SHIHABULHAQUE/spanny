import { Module } from '@nestjs/common';
import { AuthCoreModule, CoreModule } from '@spanny/core';
import { DomainModule } from '@spanny/modules';
import { HealthController } from './health/health.controller';
import { RealtimeGateway } from './realtime/realtime.gateway';

@Module({
  imports: [CoreModule, AuthCoreModule, DomainModule],
  controllers: [HealthController],
  providers: [RealtimeGateway],
})
export class AppModule {}
