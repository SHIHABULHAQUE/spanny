/** All Redis keys in one place (ARCHITECTURE.md §5). Redis is never the source of truth. */
export const RedisKeys = {
  geoOnline: (service: string) => `geo:online:${service}`,
  providerLoc: (providerId: string) => `loc:p:${providerId}`,
  busyProviders: () => 'busy:providers',
  bookingEta: (bookingId: string) => `booking:${bookingId}:eta`,
  otpCooldown: (app: string, phone: string) => `otp:cool:${app}:${phone}`,
  otpSends: (app: string, phone: string) => `otp:sends:${app}:${phone}`,
  revokedSession: (sessionId: string) => `sess:revoked:${sessionId}`,
  arrivalFails: (bookingId: string) => `arrival:fails:${bookingId}`,
  rateLimit: (subject: string) => `rl:${subject}`,
  appConfig: () => 'cfg:app',
  catalog: (name: string) => `catalog:${name}`,
} as const;

export const RedisTtl = {
  providerLocSec: 60,
  bookingEtaSec: 30,
  otpCooldownSec: 120,
  otpSendsWindowSec: 30 * 60,
  /** Must outlive the longest access token, so a logged-out token is rejected until it expires. */
  revokedSessionSec: 24 * 60 * 60,
  arrivalFailsSec: 60 * 60,
  appConfigSec: 5 * 60,
  catalogSec: 60 * 60,
} as const;
