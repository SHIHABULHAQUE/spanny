# Spanny — System Architecture (v1)

Roadside assistance + car wash marketplace. Two Flutter apps (Customer, Provider), a Next.js admin panel, one NestJS backend.

| Layer | Choice |
|---|---|
| Mobile | Flutter — `spanny_customer`, `spanny_provider` (shared `spanny_core` package) |
| Admin | Next.js (App Router), server-side calls to `/admin/*` API |
| Backend | NestJS (TypeScript) — **modular monolith**, deployed as 2 processes: `api` and `worker` |
| DB | PostgreSQL 16 + PostGIS on Amazon RDS (Multi-AZ) |
| Cache / live location / queues | Redis 7 on ElastiCache (GEO, pub/sub, locks, BullMQ) |
| Real-time | WebSockets via Socket.IO (`@nestjs/websockets`) + Redis adapter |
| Push | Firebase Cloud Messaging |
| Payments | Razorpay (Orders, Payments, Refunds) + RazorpayX (provider payouts, bank verification) |
| Hosting | AWS ap-south-1 (Mumbai), Cloudflare in front (DNS, WAF, TLS, DDoS, rate limits) |

The schema is in [schema.sql](schema.sql). It covers 56 tables, and I loaded it into Postgres to check it.

---

## 1. Why a modular monolith (not microservices)

At launch you have one team, one database, and flows that are tightly transactional: booking, then payment, then wallet, then invoice. Splitting these into microservices would mean distributed transactions on day 1. A NestJS modular monolith gives you:
- one deployable, one DB transaction for "payment captured → booking confirmed → wallet debited → notify",
- strict module boundaries (each module owns its tables and exposes a service), so `dispatch` or `payments` can be split out later if load demands it.

The **same codebase** runs as two processes:
- **`api`**: REST (customer, provider, admin) and the WebSocket gateway. It scales horizontally behind the ALB.
- **`worker`**: BullMQ consumers for timers (20-min/15-min expiry, dispatch retries, reminders), webhooks post-processing, RTO/KYC calls, invoices, FCM, payouts.

---

## 2. High-level diagram

```mermaid
flowchart LR
  subgraph Clients
    CA[Flutter Customer App]
    PA[Flutter Provider App]
    AD[Next.js Admin]
  end

  CF[Cloudflare<br/>DNS · WAF · TLS · Rate limit]
  CA & PA -->|HTTPS + WSS| CF
  AD -->|HTTPS| CF

  subgraph AWS ap-south-1
    ALB[Application Load Balancer]
    subgraph ECS Fargate - private subnets
      API[NestJS api<br/>REST + Socket.IO]
      WRK[NestJS worker<br/>BullMQ jobs]
      ADM[Next.js admin<br/>container]
    end
    RDS[(RDS PostgreSQL 16<br/>+ PostGIS, Multi-AZ)]
    RED[(ElastiCache Redis<br/>GEO · pub/sub · BullMQ · locks)]
    S3[(S3<br/>photos · KYC · invoices)]
    SM[Secrets Manager / KMS]
    CW[CloudWatch · X-Ray]
  end

  CF --> ALB --> API
  ALB --> ADM --> API
  API <--> RDS
  API <--> RED
  WRK <--> RDS
  WRK <--> RED
  API -. presigned URLs .-> S3
  WRK --> S3

  RZP[Razorpay / RazorpayX]
  FCM[Firebase FCM]
  SMS[SMS gateway<br/>MSG91 / Gupshup — DLT]
  MAPS[Google Maps Platform]
  VAHAN[RTO/VAHAN API vendor]
  KYC[DigiLocker / KYC vendor]

  API --> RZP
  RZP -->|webhooks| CF
  WRK --> FCM
  WRK --> SMS
  API --> MAPS
  WRK --> VAHAN
  WRK --> KYC
  WRK --> RZP
```

---

## 3. NestJS module map

```
apps/
  api/            main.ts → HTTP + WS
  worker/         main.ts → BullMQ processors only
libs/
  core/           config, prisma/typeorm, redis, logger, guards, idempotency interceptor, money utils
  modules/
    auth/         OTP (login, change-mobile, email), JWT access + rotating refresh, sessions, consent
    customers/    profile, language, notification toggle, arrival OTP
    addresses/
    vehicles/     catalog (read-only), garage, 25-cap, soft delete, RTO verify job
    catalog/      services, sub-services, scope items, zones, serviceability, disruption flags
    pricing/      price book, towing fare calculator, GST split
    providers/    onboarding wizard, provider_services, brands, trucks, packages, KYC, bank, application review
    availability/ online toggle, live location (Redis GEO), car wash slots & holds
    bookings/     create (idempotent), state machine, cancel, reschedule, recovery ("Continue Booking")
    dispatch/     candidate search, offers, first-accept-wins, radius retries
    tracking/     WS gateway, location fan-out, ETA
    payments/     Razorpay orders, split pay, webhooks, duplicates, orphans, refunds
    wallets/      ledger, holds, top-ups, credits, provider settlement & payouts
    invoices/     GST invoice numbers, PDF render
    reviews/      dual rating, rating reminder, aggregates
    referrals/    coupon binding, 1st-completion reward
    notifications/ FCM sender, templates (EN/HI/ML), inbox
    support/      FAQs, legal docs, support contacts
    admin/        admin auth (email+pw+TOTP), RBAC, config, manual wallet credit, audit
```

**ORM:** Prisma or TypeORM both work. I'd pick **Prisma** for typed models plus `prisma migrate`, and use `$queryRaw` for PostGIS queries and `SELECT … FOR UPDATE`. Keep [schema.sql](schema.sql) as the source of truth and run `prisma db pull` to generate the Prisma schema from it.

### API surface (prefixes)
| Prefix | Auth | Used by |
|---|---|---|
| `/v1/c/*` | customer JWT | Customer app |
| `/v1/p/*` | provider JWT | Provider app |
| `/v1/admin/*` | admin JWT + RBAC + Cloudflare Access | Admin panel |
| `/v1/public/*` | none | config, FAQs, legal, catalog |
| `/webhooks/razorpay` | HMAC signature | Razorpay |

---

## 4. Core flows

### 4.1 Login (customer & provider)
1. `POST /auth/otp/send {phone, app, referralCode?}`: validate `^[6-9]\d{9}$` and the coupon (customer), rate-limit in Redis (`otp:cool:{phone}` 120 s TTL, `otp:sends:{phone}` ≤ 3), store `otp_requests` with **hashed** code, and send the SMS (DLT template).
2. `POST /auth/otp/verify`: check expiry (5 min) and attempts (≤ 5). Upsert the customer. A new customer gets a `referral_code`, a random `arrival_otp`, a `wallets` row and a `referrals` row (if the coupon is valid), and the T&C consent is recorded.
3. Issue a **15-min access JWT** and an **opaque refresh token** (hash stored in `sessions`, TTL 90 d or 1 d for Remember Me). Refresh rotates the token, so a reused one revokes the session.
4. If the current T&C version isn't in `user_consents`, the app shows the re-accept screen. If there are unrated completed bookings, it shows the rating reminder.

### 4.2 Roadside booking (Flat Tyre / Mechanical / Towing) — accept-before-pay

```mermaid
stateDiagram-v2
  [*] --> SEARCHING: POST /bookings (idempotency key)
  SEARCHING --> AWAITING_PAYMENT: provider accepts (first wins)
  SEARCHING --> EXPIRED: 20 min / 3 retries exhausted
  SEARCHING --> CANCELLED: customer backs out (no fee, unpaid)
  AWAITING_PAYMENT --> CONFIRMED: payment SUCCESS (webhook)
  AWAITING_PAYMENT --> EXPIRED: 15 min unpaid
  CONFIRMED --> EN_ROUTE: provider starts trip
  EN_ROUTE --> IN_SERVICE: provider enters customer's fixed OTP → invoice
  IN_SERVICE --> COMPLETED: customer confirms resolved
  CONFIRMED --> CANCELLED: customer (fee %) / provider (full refund + admin comp)
  EN_ROUTE --> CANCELLED
  COMPLETED --> [*]
```

**Create (`POST /v1/c/bookings`)**, all in one DB transaction:
- Header `Idempotency-Key` (UUID from the app per Book tap). If `ux_bookings_idempotency` hits, return the existing booking.
- Validate the service isn't disrupted, and that the point is inside an active `service_zones` polygon (`ST_Covers`) with the PIN code. For Towing, check pick-up ≠ drop-off and that the route is in `towing_routes` within `max_distance_km`, then call the Google Routes API for distance.
- Lock the vehicle (`SELECT … FOR UPDATE`) and snapshot it. Compute the price from `service_prices` / `towing_fare_rules` and write `booking_price_components`.
- The DB partial unique index `ux_one_active_roadside` rejects a second Flat Tyre/Mechanical booking.
- Set `accept_expires_at = now()+20m` and enqueue BullMQ jobs `booking.acceptTimeout` (delay 20 m) and `dispatch.round` (now).

**Dispatch (`worker` → `dispatch.round`)**
```
candidates =
   Redis GEOSEARCH geo:online:{service} FROMLONLAT lng lat BYRADIUS r km ASC     -- online providers, live position
 ∪ Postgres ST_DWithin(providers.base_location, point, r) AND NOT online       -- "broadcast even offline" → FCM only
 filter: provider_services APPROVED & is_active, wheel_type supported,
         sub-service capability (mechanical), brand (if filter), truck type (towing),
         not busy (Redis SET busy:providers), not already offered
```
- AUTO: insert `booking_offers` for all candidates, emit WS `job:offer` to online ones, and send an FCM high-priority data message to everyone. Schedule the next round with radii `zone_services.dispatch_radii_km` (e.g. 3 → 6 → 10 km), up to 3 retries inside 20 min.
- MANUAL: the customer picks a provider from the filtered list (distance, rating, availability, brands), and a single offer goes out. On reject, the customer is notified and can pick another provider or switch to AUTO.

**First accept wins (`POST /v1/p/offers/:id/accept`)**. Postgres is the arbiter:
```sql
UPDATE bookings SET status='AWAITING_PAYMENT', provider_id=$p, accepted_at=now(), version=version+1
 WHERE id=$b AND status='SEARCHING' RETURNING id;
```
If 0 rows come back, reply `409 already taken`. Otherwise mark the other offers `LOST`, emit `job:offer:closed` to them, emit `booking:accepted` to the customer, add the provider to `busy:providers`, and enqueue `booking.paymentTimeout` (15 min from when the payment page is opened).

### 4.3 Payment: Wallet Cash + Razorpay split
1. `POST /v1/c/bookings/:id/checkout {useWallet: true}` runs in one transaction:
   - Lock the wallet row and move `min(balance,total)` from `balance` to `held` (`BOOKING_HOLD` ledger row).
   - If `gateway_paise > 0`, create a Razorpay Order (`receipt = payment.id`, `notes.bookingId`) and return `order_id` to Flutter (`razorpay_flutter`).
   - If the wallet covers the whole total, confirm immediately.
2. The app opens Razorpay Checkout, and the UI shows *Processing*.
3. **Source of truth is the webhook** `payment.captured` (and `order.paid`). The client callback only triggers a status poll. In the webhook handler:
   - Verify the `X-Razorpay-Signature` HMAC and dedupe by `x-razorpay-event-id` in `payment_webhook_events`.
   - In one transaction: payment becomes `SUCCESS`, `held` becomes `BOOKING_DEBIT`, the booking becomes `CONFIRMED`, a `booking_events` row is written, and the notification is enqueued.
4. Failure cases:
   - **Declined**: the payment is `FAILED` and the user can retry within 15 min (new payment row, same booking).
   - **Timeout / 15-min expiry**: the payment is `TIMEOUT`, `HOLD_RELEASE` returns the wallet hold, and the booking is `EXPIRED`.
   - **Duplicate capture**: `ux_one_success_per_booking` rejects a second `SUCCESS` for the booking, so the handler marks it a duplicate and auto-refunds it (`refunds.reason = DUPLICATE_PAYMENT`, destination ORIGINAL).
   - **Orphan** (captured, but the booking is already EXPIRED/CANCELLED or the transaction failed): the booking is `FAILED` and the user picks a refund to WALLET or ORIGINAL. It shows in the Failed tab with the refund status.
5. A reconciliation cron every 10 min fetches Razorpay payments for `PROCESSING` rows older than 5 min. Webhooks can be late, so this catches missed ones.

### 4.4 Live tracking and recovery
- The provider app sends `loc:update {lat,lng,heading,speed}` every **4 s while on a job** and every **30 s while online and idle** (batch when backgrounded).
- The server handles each update like this:
  - `GEOADD geo:online:{service} lng lat providerId` for every approved service, plus `HSET loc:p:{id}` with a 60 s TTL (a stale key means offline).
  - If the provider is on a job, emit to Socket.IO room `booking:{id}` and sample to `booking_location_trail` every ~30 s.
- ETA comes from the Google Routes API every ~30 s per active booking (cached in Redis), with a haversine estimate in between.
- **Recovery:** `GET /v1/c/bookings/active` and `GET /v1/p/jobs/active` return the full state on app open, which drives the "Continue Booking" screen. All timers live in BullMQ and Postgres, so closing the app or losing internet never stops dispatch or transit.
- Socket.IO auth uses the JWT in the handshake. Rooms are `customer:{id}`, `provider:{id}` and `booking:{id}`. The Redis adapter makes events work across many `api` tasks. Clients auto-reconnect and re-fetch the active state.

### 4.5 Arrival OTP, invoice, completion
- The provider enters the customer's **fixed 4-digit** `customers.arrival_otp`: `POST /v1/p/jobs/:id/verify-otp`. Lock out after 5 wrong tries per booking (Redis counter) and alert ops.
- Success moves the booking to `IN_SERVICE` and enqueues `invoice.generate`, which creates the FY-wise number, the CGST+SGST (intra-state) or IGST lines, and a PDF in S3. Download is a presigned URL.
- The customer confirms "Issue resolved", and the booking becomes `COMPLETED`. Then, in one transaction:
  - Credit the provider wallet `PROVIDER_EARNING` (base fee into the `pending` bucket, settled to `balance` after T+N by cron).
  - Handle the optional in-app extra: Razorpay payment, `PROVIDER_EXTRA` at 100%, and customer `EXTRA_CASHBACK`.
  - **Referral:** if this is the customer's first COMPLETED booking and `referrals.status = PENDING`, credit the referrer `REFERRAL_REWARD` with idempotency key `referral:{referredId}`.
  - Remove the provider from `busy:providers`.

### 4.6 Car wash
- The vehicle list is filtered to `wheel_type IN (2W,4W)`. Pick a mode (Door Step / Pick-up & Wash use an address; In-Store uses the shop address), then a provider and package, then a slot.
- **Slot hold** (`POST /v1/c/carwash/holds`):
  ```sql
  UPDATE carwash_slots SET held_count = held_count + 1
   WHERE id=$slot AND NOT is_blocked AND booked_count + held_count < capacity RETURNING id;
  ```
  The `slot_capacity` CHECK guarantees no overbooking even under races. The booking is `SLOT_HELD`, `slot_hold_expires_at = +15m`, and a BullMQ `slot.holdExpire` job releases the hold if it isn't paid.
- On payment success the hold is converted (`held_count-1, booked_count+1`), the booking becomes `CONFIRMED` (shown as **Upcoming**), the invoice is generated **immediately**, and a `carwash.reminder` job is scheduled for slot −2 h.
- **Reschedule:** allowed only if `reschedule_count = 0` and `slot_starts_at - now() >= 2h`. In one transaction, hold the new slot, release the old one, and insert a `carwash_reschedules` row.

### 4.7 Cancellation & refunds
- Cancellation is allowed in any phase:
  - **Unpaid** (`SEARCHING`, `AWAITING_PAYMENT`, `SLOT_HELD`): no fee, just release holds.
  - **Paid**: `fee = round(paid × cancellation_fee_percent / 100)`. The preview endpoint shows Paid / Fee / Net, and the customer chooses WALLET or ORIGINAL.
- Saving the cancellation writes `booking_cancellations`, then:
  - **WALLET** refund: a `REFUND_CREDIT` ledger row is added and the refund is `COMPLETED` right away.
  - **ORIGINAL** refund: the Razorpay refund API is called (the wallet part always goes back to the wallet), the refund stays `IN_PROGRESS`, and the `refund.processed` webhook moves it to `COMPLETED` and sends a notification.
- **Provider cancels:** the customer gets a full refund. The customer is notified and can request again as a new booking. Admin can add `ADMIN_COMPENSATION` from the panel, which writes an audit log row.

### 4.8 Provider onboarding (provider screens 1–13)
- Steps 1–12 are a resumable wizard (`providers.onboarding_step`).
- Each step `PATCH`es its own table: profile, email OTP, `provider_services`, `provider_sub_services`, `provider_brands`, `provider_tow_trucks`, `carwash_packages`, `provider_kyc`, `provider_bank_accounts`.
- Submit writes a `provider_applications` snapshot (`SP-1001`) with status `SUBMITTED`, which goes to the admin review queue. Approve or reject moves `provider_services.approval` and `providers.status` and sends an FCM `APPLICATION_STATUS`.
- **KYC:** use DigiLocker through a KYC vendor (Surepass, IDfy or Signzy). Store only the masked Aadhaar and the vendor reference, never the full number.
- **Bank:** RazorpayX Contact → Fund Account → **Fund Account Validation** (penny drop) sets `status=VERIFIED`. The account number is stored KMS-encrypted plus the last 4 digits.
- **Withdraw:** in one transaction, debit `balance` (`PROVIDER_WITHDRAWAL`) and create `provider_payouts` (`QUEUED`). The worker calls RazorpayX Payout (IMPS/NEFT) and the webhook updates it to `PROCESSED`. On `REVERSED`/`FAILED`, a `PROVIDER_WITHDRAWAL_REVERSAL` credit goes back.

---

## 5. Redis key design

| Key | Type | TTL | Purpose |
|---|---|---|---|
| `geo:online:{service}` | GEO | — | Online & approved providers per service (remove on offline/stale) |
| `loc:p:{providerId}` | HASH | 60 s | last lat/lng/heading/ts; expiry = considered offline |
| `busy:providers` | SET | — | providers currently on a job |
| `booking:{id}:eta` | STRING | 30 s | cached ETA/distance |
| `otp:cool:{app}:{phone}` | STRING | 120 s | resend cooldown |
| `otp:sends:{app}:{phone}` | COUNTER | 30 min | resend cap (3) |
| `arrival:fails:{bookingId}` | COUNTER | 1 h | wrong arrival OTP attempts |
| `rl:{ip}` / `rl:{userId}` | COUNTER | 60 s | app-level rate limits (Cloudflare does edge limits) |
| `cfg:app` | HASH | 5 min | cached `app_config` |
| `catalog:*` | STRING | 1 h | cached brands/models/services/FAQs |
| `bull:*` | BullMQ | — | delayed jobs: accept/payment/slot timeouts, dispatch rounds, reminders |
| Socket.IO adapter channels | pub/sub | — | cross-instance WS fan-out |

Redis is **never** the source of truth for money or booking state. Postgres is. Redis holds ephemeral and derived data only.

---

## 6. WebSocket events

| Direction | Event | Payload |
|---|---|---|
| P → S | `loc:update` | `{lat,lng,heading,speed,ts}` |
| P → S | `presence:online` / `presence:offline` | — |
| S → P | `job:offer` | booking summary, distance, ETA, `expiresAt` (Incoming Request screen timer) |
| S → P | `job:offer:closed` | `{bookingId, reason: TAKEN \| CANCELLED \| EXPIRED}` |
| S → P | `job:cancelled` / `job:paid` | `{bookingId}` |
| S → C | `booking:status` | `{bookingId, status, provider?, eta?}` |
| S → C | `booking:location` | `{lat,lng,heading,eta,distance}` |
| S → C | `booking:dispatch` | `{round, radiusKm, offered}` (searching UI) |

Every WS event that matters has an FCM fallback, because the app may be backgrounded.

---

## 7. AWS deployment (Mumbai, ap-south-1)

```
Cloudflare (proxied DNS, Full-Strict TLS, WAF managed rules, Bot Fight, rate limits on /auth/otp/*,
            WebSockets ON, Cloudflare Access in front of admin.spanny.in)
   │
   ▼  (origin locked: ALB SG allows only Cloudflare IP ranges + Authenticated Origin Pulls)
ALB (HTTPS 443, ACM cert, idle timeout 300 s for WS, sticky not required thanks to Redis adapter)
   ├─ api.spanny.in      → ECS service "api"    (Fargate, 2–N tasks, autoscale on CPU + ALB req count)
   ├─ admin.spanny.in    → ECS service "admin"  (Next.js standalone build)
   └─ /webhooks/*        → "api"
ECS service "worker" (Fargate, 2 tasks, no ALB)
RDS PostgreSQL 16 Multi-AZ (db.t4g.medium → r6g as you grow), PostGIS, automated backups 14 d, PITR,
   RDS Proxy (connection pooling for Fargate), 1 read replica later for admin reports
ElastiCache Redis 7 (cluster-mode disabled, 1 primary + 1 replica, Multi-AZ, TLS + AUTH)
S3 buckets: spanny-media (booking photos, presigned PUT), spanny-private (KYC, SSE-KMS, no public),
            spanny-invoices
Secrets Manager (DB, Razorpay keys, FCM service account, SMS keys) · KMS (bank/KYC field encryption)
VPC: 3 AZ; public subnets = ALB + NAT; private = ECS, RDS, Redis
ECR for images · CloudWatch logs/alarms · X-Ray or OpenTelemetry → Grafana Cloud · Sentry (apps + API)
```

**Environments:** `dev`, `staging` and `prod`, each in its own AWS account (AWS Organizations). Build them with **Terraform** (or AWS CDK).

**CI/CD (GitHub Actions):**
- `api`: lint + test, build Docker, push to ECR, run migrations as a one-off ECS task, then a rolling deploy.
- Flutter: Codemagic or GitHub Actions to Play Console / TestFlight, with flavors `dev/staging/prod`.

**Cost-sane start:** 2 × api (0.5 vCPU/1 GB), 1–2 × worker, RDS `db.t4g.medium` Multi-AZ, Redis `cache.t4g.small`. Expect roughly US$250–400 per month before traffic.

---

## 8. Security & compliance checklist
- Only the arrival OTP is stored as readable text, because the app must display it. Login OTPs are HMAC-hashed with a pepper.
- JWT uses RS256 with keys in Secrets Manager. Refresh tokens are opaque, hashed and rotated. Logout revokes the session and clears the FCM token.
- Razorpay webhooks: verify the signature, dedupe by event id, and process inside a transaction.
- Money is always `BIGINT` paise. The ledger is append-only (a DB trigger blocks UPDATE/DELETE). Wallet updates use `SELECT … FOR UPDATE` on the wallet row.
- Encryption: bank account numbers and KYC docs use KMS envelope encryption. Store masked Aadhaar only.
- **DPDP Act 2023:** consent records, purpose limitation and a data-access request process. There is no account deletion by spec, so document the retention policy instead.
- SMS needs **TRAI DLT** registration (entity + templates) before go-live. GST invoices need a GSTIN, FY-wise serial numbers and SAC codes.
- Admin: Cloudflare Access (SSO) + TOTP + RBAC, and every mutating admin action writes `audit_logs`.
- Uploads go straight to S3 via presigned URLs with content-type and size limits. Optionally run a malware scan.

---

## 9. Flutter app structure (both apps)
```
packages/spanny_core/     api client (dio + interceptors: auth refresh, idempotency key),
                          models (freezed/json_serializable), socket client (socket_io_client),
                          FCM handler, i18n (EN/HI/ML via flutter_localizations + arb), theme
apps/customer/            features: auth, home, vehicles, addresses, booking (roadside/towing/carwash),
                          tracking (google_maps_flutter), payment (razorpay_flutter), wallet, history,
                          refer, settings, help
apps/provider/            features: onboarding wizard, dashboard (online toggle), services, incoming request,
                          job (navigation, OTP verify), wallet & payouts, help
State: Riverpod (or Bloc) · Local cache: Hive/Isar for active booking + draft onboarding
Background location (provider): flutter_background_geolocation or geolocator + foreground service (Android)
```

---

## 10. Build order (suggested sprints)
1. **Foundation**: repo, Terraform envs, NestJS skeleton, schema migration, auth (OTP/JWT/sessions), CI.
2. **Catalog & profile**: vehicles (catalog, RTO job), addresses, zones/serviceability, admin config.
3. **Provider onboarding**: wizard, KYC vendor, bank (RazorpayX), admin review queue.
4. **Roadside core**: booking create, dispatch (manual and auto), WS gateway, live location, timers.
5. **Payments**: Razorpay orders, webhooks, wallet holds/ledger, duplicates/orphans, reconciliation.
6. **Completion**: arrival OTP, invoices + GST PDF, ratings, referrals, extra charge.
7. **Towing**: route validation, fare calculator, truck types.
8. **Car wash**: packages, slots/holds, reschedule, reminders.
9. **Cancellation/refunds, provider payouts, notifications (EN/HI/ML), history filters.**
10. **Hardening**: load test dispatch (k6), chaos test webhooks, security review, DLT/GST go-live checklist.

---

## 11. Open items to confirm (from the BA doc, plus a few new ones)
- The 5 TBDs: cancellation %, reason list, referral reward, Pay Later providers, session durations. They are all in `app_config`, so changing them needs no deploy.
- **New:** provider commission model (platform fee only, or plus % of base), provider settlement delay (T+1? T+7?), and what "provider Add Money" is used for (commission dues?).
- **New:** towing pricing in AUTO mode uses the zone `per_km` rate, while MANUAL uses the chosen provider's ₹/km. Confirm with the business.
- **New:** in-app extra charge cashback % for the customer.
