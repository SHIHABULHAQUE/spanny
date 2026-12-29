import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { RedisKeys } from '../redis/redis-keys';
import { REDIS } from '../redis/redis.constants';
import { AUDIENCE, IS_PUBLIC, ROLES } from './auth.decorators';
import { Audience, AuthUser, JwtPayload } from './auth.types';

/**
 * Global guard: every route needs a valid access JWT unless marked @Public().
 * Logged-out / revoked sessions are rejected via the `sess:revoked:{sid}` Redis flag.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (await this.redis.exists(RedisKeys.revokedSession(payload.sid))) {
      throw new UnauthorizedException({
        message: 'Session ended. Please log in again.',
        code: 'SESSION_REVOKED',
      });
    }

    const audience = this.reflector.getAllAndOverride<Audience>(AUDIENCE, targets);
    if (audience && payload.aud !== audience) throw new ForbiddenException();

    const roles = this.reflector.getAllAndOverride<string[]>(ROLES, targets);
    if (roles?.length && !roles.some((r) => payload.roles?.includes(r))) {
      throw new ForbiddenException();
    }

    req.user = {
      id: payload.sub,
      audience: payload.aud,
      sessionId: payload.sid,
      roles: payload.roles ?? [],
    } satisfies AuthUser;
    return true;
  }
}
