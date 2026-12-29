/** Principal types, matching the API prefixes /v1/c, /v1/p, /v1/admin. */
export type Audience = 'customer' | 'provider' | 'admin';

export interface JwtPayload {
  sub: string; // customer / provider / admin id
  aud: Audience;
  sid: string; // sessions.id — revoked sessions are rejected
  roles?: string[]; // admin RBAC
}

export interface AuthUser {
  id: string;
  audience: Audience;
  sessionId: string;
  roles: string[];
}
