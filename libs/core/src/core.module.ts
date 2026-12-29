import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { JwtConfigModule } from './auth/jwt-config.module';
import { AppConfigModule } from './config/app-config.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';
import { RedisModule } from './redis/redis.module';

/** Infrastructure shared by api and worker: config, logging, Postgres, Redis, BullMQ. */
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        transport: process.env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
        redact: ['req.headers.authorization', 'req.headers.cookie'],
        autoLogging: { ignore: (req) => req.url === '/health' },
      },
    }),
    PrismaModule,
    RedisModule,
    QueueModule,
    JwtConfigModule,
  ],
})
export class CoreModule {}
