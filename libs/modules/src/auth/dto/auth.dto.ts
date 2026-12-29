import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const APPS = ['customer', 'provider'] as const;
export type App = (typeof APPS)[number];

const PHONE_RE = /^[6-9]\d{9}$/;
const OTP_RE = /^\d{4}$/;

// ── Requests ─────────────────────────────────────────────────────────

export class SendOtpDto {
  @ApiProperty({ example: '9876543210', description: '10-digit Indian mobile number, no +91' })
  @Matches(PHONE_RE, { message: 'phone must be a valid 10-digit mobile number' })
  phone: string;

  @ApiProperty({ enum: APPS, example: 'customer', description: 'Which app is logging in' })
  @IsIn(APPS)
  app: App;
}

export class VerifyOtpDto extends SendOtpDto {
  @ApiProperty({ example: '1111', description: '4-digit OTP (fixed to 1111 in development)' })
  @Matches(OTP_RE, { message: 'otp must be 4 digits' })
  otp: string;

  @ApiPropertyOptional({
    default: true,
    description: 'true → refresh token lasts 90 days, false → 1 day',
  })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;

  @ApiPropertyOptional({ example: 'Pixel 8', description: 'Shown in "logged-in devices"' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deviceName?: string;
}

export class RefreshTokenDto {
  @ApiProperty({ description: 'The refreshToken from the last login or refresh' })
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  refreshToken: string;
}

// ── Responses (for Swagger docs) ─────────────────────────────────────

export class SendOtpResponse {
  @ApiProperty({ example: 'OTP sent' }) message: string;
  @ApiProperty({ example: 300, description: 'OTP is valid for this many seconds' })
  expiresInSec: number;
  @ApiProperty({ example: 120, description: 'Show a resend timer for this many seconds' })
  resendAfterSec: number;
}

export class AuthTokensResponse {
  @ApiProperty({ example: 'Bearer' }) tokenType: 'Bearer';
  @ApiProperty({ description: 'Send as header: Authorization: Bearer <accessToken>' })
  accessToken: string;
  @ApiProperty({ example: 900, description: 'Access token lifetime in seconds (15 min)' })
  accessTokenExpiresInSec: number;
  @ApiProperty({
    description: 'Store securely; use it to get a new accessToken. Rotates on every refresh.',
  })
  refreshToken: string;
  @ApiProperty({ example: '2027-03-29T10:00:00.000Z' }) refreshTokenExpiresAt: Date;
}

export class UserResponse {
  @ApiProperty({ example: '7b0c6f9e-3f5e-4a59-9a3b-1a2b3c4d5e6f' }) id: string;
  @ApiProperty({ enum: APPS }) app: App;
  @ApiProperty({ example: '9876543210' }) phone: string;
  @ApiProperty({ example: null, nullable: true, type: String }) name: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'customer only' })
  email?: string | null;
  @ApiPropertyOptional({ example: 'en', description: 'customer only' }) language?: string;
  @ApiPropertyOptional({ example: 'SP7KQ2MX', description: 'customer only' })
  referralCode?: string;
  @ApiProperty({
    example: 'ACTIVE',
    description:
      'customer: ACTIVE | BLOCKED; provider: ONBOARDING | PENDING_REVIEW | APPROVED | REJECTED | SUSPENDED',
  })
  status: string;
  @ApiProperty() createdAt: Date;
}

export class LoginResponse extends AuthTokensResponse {
  @ApiProperty({ description: 'true on first login → show the profile / onboarding screens' })
  isNewUser: boolean;
  @ApiProperty({ type: UserResponse }) user: UserResponse;
}

export class MessageResponse {
  @ApiProperty({ example: 'Logged out' }) message: string;
}

export class ErrorResponse {
  @ApiProperty({ example: 400 }) statusCode: number;
  @ApiProperty({ example: 'BAD_REQUEST' }) error: string;
  @ApiProperty({ example: 'Incorrect OTP' }) message: string | string[];
  @ApiPropertyOptional({
    example: 'OTP_INVALID',
    description:
      'Machine-readable reason: OTP_COOLDOWN, OTP_SEND_LIMIT, OTP_EXPIRED, OTP_INVALID, ' +
      'OTP_ATTEMPTS_EXCEEDED, ACCOUNT_BLOCKED, SESSION_INVALID, SESSION_REVOKED',
  })
  code?: string;
  @ApiPropertyOptional({ example: 4, description: 'with OTP_INVALID' }) attemptsLeft?: number;
  @ApiPropertyOptional({ example: 87, description: 'with OTP_COOLDOWN / OTP_SEND_LIMIT' })
  retryAfterSec?: number;
  @ApiProperty({ example: '/v1/auth/otp/verify' }) path: string;
  @ApiProperty() timestamp: string;
}
