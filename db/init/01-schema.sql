-- Spanny schema (source of truth). After changing it, run:
--   npm run db:schema      (applies this file to DATABASE_URL)
--   npm run prisma:pull && npm run prisma:generate
--
-- Part 1: auth (customers, providers, OTP requests, sessions).
-- Later modules (wallets, referrals, consents, bookings, ...) append below.
-- Every statement is idempotent so the file can be re-applied safely.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ── Enums ─────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE app_audience AS ENUM ('customer', 'provider');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE customer_status AS ENUM ('ACTIVE', 'BLOCKED', 'DELETED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE provider_status AS ENUM (
    'ONBOARDING', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED', 'DELETED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── updated_at trigger ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ── Customers ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone          varchar(10) NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),
  name           varchar(100),
  email          citext UNIQUE,
  language       varchar(5) NOT NULL DEFAULT 'en',
  referral_code  varchar(12) NOT NULL UNIQUE,
  arrival_otp    char(4) NOT NULL,
  status         customer_status NOT NULL DEFAULT 'ACTIVE',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS customers_updated_at ON customers;
CREATE TRIGGER customers_updated_at BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── Providers (onboarding fields are added by the providers module) ──
CREATE TABLE IF NOT EXISTS providers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone       varchar(10) NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),
  name        varchar(100),
  status      provider_status NOT NULL DEFAULT 'ONBOARDING',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS providers_updated_at ON providers;
CREATE TRIGGER providers_updated_at BEFORE UPDATE ON providers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── OTP requests (code is stored only as an HMAC hash) ───────────────
CREATE TABLE IF NOT EXISTS otp_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app          app_audience NOT NULL,
  phone        varchar(10) NOT NULL,
  code_hash    varchar(64) NOT NULL,
  attempts     smallint NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  ip           varchar(45),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS otp_requests_lookup_idx
  ON otp_requests (app, phone, created_at DESC);

-- ── Sessions (one per logged-in device; refresh token stored hashed) ─
CREATE TABLE IF NOT EXISTS sessions (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app                       app_audience NOT NULL,
  user_id                   uuid NOT NULL,
  refresh_token_hash        varchar(64) NOT NULL UNIQUE,
  prev_refresh_token_hash   varchar(64),
  remember_me               boolean NOT NULL DEFAULT true,
  device_name               varchar(100),
  user_agent                varchar(300),
  ip                        varchar(45),
  expires_at                timestamptz NOT NULL,
  last_used_at              timestamptz NOT NULL DEFAULT now(),
  revoked_at                timestamptz,
  revoked_reason            varchar(30),
  created_at                timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (app, user_id);
CREATE INDEX IF NOT EXISTS sessions_prev_hash_idx ON sessions (prev_refresh_token_hash);
