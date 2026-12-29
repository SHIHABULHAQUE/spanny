import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AppConfigService } from '../config/app-config.service';

/**
 * JwtService for both processes (api signs/verifies, worker may sign).
 * RS256 when keys are configured (staging/prod), HS256 with OTP_PEPPER as a
 * dev-only fallback so the app boots locally.
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => {
        const privateKey = config.get('JWT_ACCESS_PRIVATE_KEY');
        const publicKey = config.get('JWT_ACCESS_PUBLIC_KEY');
        const expiresIn = config.get('JWT_ACCESS_TTL') as `${number}m`;
        if (privateKey && publicKey) {
          return {
            privateKey,
            publicKey,
            signOptions: { algorithm: 'RS256', expiresIn },
            verifyOptions: { algorithms: ['RS256'] },
          };
        }
        if (config.isProd) throw new Error('JWT RS256 keys are required in production');
        return { secret: config.get('OTP_PEPPER'), signOptions: { expiresIn } };
      },
    }),
  ],
  exports: [JwtModule],
})
export class JwtConfigModule {}
