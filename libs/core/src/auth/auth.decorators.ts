import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Audience, AuthUser } from './auth.types';

export const IS_PUBLIC = 'isPublic';
export const AUDIENCE = 'audience';
export const ROLES = 'roles';

/** Skip the JWT guard (OTP send/verify, /v1/public/*, webhooks). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Restrict a controller to one app's tokens. */
export const ForAudience = (aud: Audience) => SetMetadata(AUDIENCE, aud);
/** Admin RBAC roles. */
export const Roles = (...roles: string[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
