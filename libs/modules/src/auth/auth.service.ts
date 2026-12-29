import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AppConfigService,
  AuthUser,
  PrismaService,
  REDIS,
  RedisKeys,
  RedisTtl,
} from '@spanny/core';
import Redis from 'ioredis';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { CustomersService } from '../customers/customers.service';
import { ProvidersService } from '../providers/providers.service';
import {
  App,
  LoginResponse,
  SendOtpDto,
  SendOtpResponse,
  UserResponse,
  VerifyOtpDto,
} from './dto/auth.dto';
import { ClientMeta, SessionsService } from './sessions.service';

const OTP_TTL_SEC = 5 * 60;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS = 3; // per otpSendsWindowSec (30 min)

const BLOCKED_STATUSES = new Set(['BLOCKED', 'SUSPENDED', 'DELETED']);

/**
 * Mobile + OTP login for the customer and provider apps (ARCHITECTURE.md §4.1).
 * While OTP_FIXED_CODE is set (dev), every OTP is that code and no SMS is sent.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly sessions: SessionsService,
    private readonly customers: CustomersService,
    private readonly providers: ProvidersService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async sendOtp({ phone, app }: SendOtpDto, ip?: string): Promise<SendOtpResponse> {
    const coolKey = RedisKeys.otpCooldown(app, phone);
    const sendsKey = RedisKeys.otpSends(app, phone);

    const free = await this.redis.set(coolKey, '1', 'EX', RedisTtl.otpCooldownSec, 'NX');
    if (!free) {
      const retryAfterSec = Math.max(await this.redis.ttl(coolKey), 1);
      throw new HttpException(
        {
          message: `Please wait ${retryAfterSec}s before requesting a new OTP`,
          code: 'OTP_COOLDOWN',
          retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const sends = await this.redis.incr(sendsKey);
    if (sends === 1) await this.redis.expire(sendsKey, RedisTtl.otpSendsWindowSec);
    if (sends > OTP_MAX_SENDS) {
      const retryAfterSec = Math.max(await this.redis.ttl(sendsKey), 1);
      throw new HttpException(
        {
          message: `Too many OTP requests. Try again in ${Math.ceil(retryAfterSec / 60)} min`,
          code: 'OTP_SEND_LIMIT',
          retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const fixed = this.config.get('OTP_FIXED_CODE');
    const code = fixed ?? randomInt(0, 10_000).toString().padStart(4, '0');

    // Only the newest OTP is valid: close any earlier pending ones.
    await this.prisma.otp_requests.updateMany({
      where: { app, phone, consumed_at: null },
      data: { consumed_at: new Date() },
    });
    await this.prisma.otp_requests.create({
      data: {
        app,
        phone,
        code_hash: this.hashOtp(app, phone, code),
        expires_at: new Date(Date.now() + OTP_TTL_SEC * 1000),
        ip,
      },
    });

    if (fixed) {
      this.logger.log(`[dev] OTP for ${app} ${maskPhone(phone)} is the fixed code; no SMS sent`);
    } else {
      await this.sendSms(phone, code);
    }

    return {
      message: 'OTP sent',
      expiresInSec: OTP_TTL_SEC,
      resendAfterSec: RedisTtl.otpCooldownSec,
    };
  }

  async verifyOtp(dto: VerifyOtpDto, meta: ClientMeta): Promise<LoginResponse> {
    const { app, phone, otp } = dto;
    const request = await this.prisma.otp_requests.findFirst({
      where: { app, phone, consumed_at: null },
      orderBy: { created_at: 'desc' },
    });
    if (!request || request.expires_at <= new Date()) {
      throw new BadRequestException({
        message: 'OTP expired. Please request a new one.',
        code: 'OTP_EXPIRED',
      });
    }

    // Count the attempt first (atomically), so parallel guesses can't exceed the limit.
    const counted = await this.prisma.otp_requests.updateMany({
      where: { id: request.id, attempts: { lt: OTP_MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count === 0) throw attemptsExceeded();

    if (!this.otpMatches(request.code_hash, app, phone, otp)) {
      const attemptsLeft = OTP_MAX_ATTEMPTS - (request.attempts + 1);
      if (attemptsLeft <= 0) throw attemptsExceeded();
      throw new BadRequestException({
        message: 'Incorrect OTP',
        code: 'OTP_INVALID',
        attemptsLeft,
      });
    }

    const consumed = await this.prisma.otp_requests.updateMany({
      where: { id: request.id, consumed_at: null },
      data: { consumed_at: new Date() },
    });
    if (consumed.count === 0) {
      throw new BadRequestException({ message: 'OTP already used', code: 'OTP_EXPIRED' });
    }

    const { user, isNew } = await this.findOrCreateUser(app, phone);
    if (BLOCKED_STATUSES.has(user.status)) {
      throw new ForbiddenException({
        message: 'This account is blocked. Please contact support.',
        code: 'ACCOUNT_BLOCKED',
      });
    }

    await this.redis.del(RedisKeys.otpCooldown(app, phone), RedisKeys.otpSends(app, phone));
    const tokens = await this.sessions.create(app, user.id, dto.rememberMe ?? true, meta);
    return { ...tokens, isNewUser: isNew, user };
  }

  async me(authUser: AuthUser): Promise<UserResponse> {
    if (authUser.audience === 'customer') {
      const c = await this.customers.findById(authUser.id);
      if (c) return { app: 'customer', ...this.customers.toProfile(c) };
    } else if (authUser.audience === 'provider') {
      const p = await this.providers.findById(authUser.id);
      if (p) return { app: 'provider', ...this.providers.toProfile(p) };
    }
    throw new NotFoundException('User not found');
  }

  private async findOrCreateUser(
    app: App,
    phone: string,
  ): Promise<{ user: UserResponse; isNew: boolean }> {
    if (app === 'customer') {
      const { customer, isNew } = await this.customers.findOrCreateByPhone(phone);
      return { user: { app, ...this.customers.toProfile(customer) }, isNew };
    }
    const { provider, isNew } = await this.providers.findOrCreateByPhone(phone);
    return { user: { app, ...this.providers.toProfile(provider) }, isNew };
  }

  private hashOtp(app: App, phone: string, code: string): string {
    return createHmac('sha256', this.config.get('OTP_PEPPER'))
      .update(`${app}:${phone}:${code}`)
      .digest('hex');
  }

  private otpMatches(storedHash: string, app: App, phone: string, code: string): boolean {
    const a = Buffer.from(storedHash, 'hex');
    const b = Buffer.from(this.hashOtp(app, phone, code), 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** TODO(SMS): call the DLT-registered SMS provider (SMS_PROVIDER_API_KEY) here. */
  private async sendSms(phone: string, _code: string): Promise<void> {
    this.logger.warn(
      `SMS provider not integrated yet; OTP for ${maskPhone(phone)} was not delivered`,
    );
  }
}

function attemptsExceeded() {
  return new HttpException(
    {
      message: 'Too many wrong attempts. Please request a new OTP.',
      code: 'OTP_ATTEMPTS_EXCEEDED',
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

function maskPhone(phone: string): string {
  return `${phone.slice(0, 2)}******${phone.slice(-2)}`;
}
