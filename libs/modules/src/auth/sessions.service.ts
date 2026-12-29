import { Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { app_audience, sessions } from '@prisma/client';
import { JwtPayload, PrismaService, REDIS, RedisKeys, RedisTtl } from '@spanny/core';
import Redis from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import { AuthTokensResponse } from './dto/auth.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const REMEMBER_ME_TTL_MS = 90 * DAY_MS;
const SHORT_SESSION_TTL_MS = 1 * DAY_MS;

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
  deviceName?: string;
}

const sessionInvalid = () =>
  new UnauthorizedException({
    message: 'Session expired. Please log in again.',
    code: 'SESSION_INVALID',
  });

/**
 * One row per logged-in device. Access token = 15-min JWT carrying the session id (sid).
 * Refresh token = random opaque string, stored only as a SHA-256 hash, rotated on every use.
 * Presenting an already-rotated refresh token (reuse → likely stolen) revokes the session.
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async create(
    app: app_audience,
    userId: string,
    rememberMe: boolean,
    meta: ClientMeta,
  ): Promise<AuthTokensResponse> {
    const refreshToken = randomBytes(32).toString('base64url');
    const session = await this.prisma.sessions.create({
      data: {
        app,
        user_id: userId,
        refresh_token_hash: sha256(refreshToken),
        remember_me: rememberMe,
        device_name: meta.deviceName,
        user_agent: meta.userAgent?.slice(0, 300),
        ip: meta.ip,
        expires_at: new Date(Date.now() + (rememberMe ? REMEMBER_ME_TTL_MS : SHORT_SESSION_TTL_MS)),
      },
    });
    return this.issue(session, refreshToken);
  }

  async refresh(refreshToken: string, meta: ClientMeta): Promise<AuthTokensResponse> {
    const hash = sha256(refreshToken);
    const session = await this.prisma.sessions.findUnique({ where: { refresh_token_hash: hash } });

    if (!session) {
      const reused = await this.prisma.sessions.findFirst({
        where: { prev_refresh_token_hash: hash, revoked_at: null },
      });
      if (reused) {
        this.logger.warn(`Refresh token reuse on session ${reused.id}; revoking`);
        await this.revoke(reused.id, 'TOKEN_REUSE');
      }
      throw sessionInvalid();
    }
    if (session.revoked_at || session.expires_at <= new Date()) throw sessionInvalid();

    const next = randomBytes(32).toString('base64url');
    // Conditional update = atomic rotation: two concurrent refreshes cannot both win.
    const { count } = await this.prisma.sessions.updateMany({
      where: { id: session.id, refresh_token_hash: hash, revoked_at: null },
      data: {
        refresh_token_hash: sha256(next),
        prev_refresh_token_hash: hash,
        last_used_at: new Date(),
        ip: meta.ip,
        user_agent: meta.userAgent?.slice(0, 300),
      },
    });
    if (count === 0) throw sessionInvalid();
    return this.issue(session, next);
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.prisma.sessions.updateMany({
      where: { id: sessionId, revoked_at: null },
      data: { revoked_at: new Date(), revoked_reason: reason },
    });
    // Access tokens are stateless, so flag the sid until any token for it has expired.
    await this.redis.set(
      RedisKeys.revokedSession(sessionId),
      '1',
      'EX',
      RedisTtl.revokedSessionSec,
    );
  }

  private async issue(session: sessions, refreshToken: string): Promise<AuthTokensResponse> {
    const payload: JwtPayload = { sub: session.user_id, aud: session.app, sid: session.id };
    const accessToken = await this.jwt.signAsync(payload);
    const { exp } = this.jwt.decode<{ exp: number }>(accessToken);
    return {
      tokenType: 'Bearer',
      accessToken,
      accessTokenExpiresInSec: exp - Math.floor(Date.now() / 1000),
      refreshToken,
      refreshTokenExpiresAt: session.expires_at,
    };
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
