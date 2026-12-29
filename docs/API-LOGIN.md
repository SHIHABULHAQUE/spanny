# Spanny API: Mobile OTP Login

For the customer app and the provider app. Both apps use the same endpoints; the `app` field tells them apart.

**Live docs (try every call in the browser):** `http://<backend-ip>:3000/docs`
**OpenAPI spec (import into Postman → Import → Link):** `http://<backend-ip>:3000/docs-json` (also attached as `openapi.json`)

> **Development:** the OTP is always **`1111`** and no SMS is sent. Real SMS will be switched on later with no change to these APIs.

---

## The flow

```
Login screen ──POST /v1/auth/otp/send──▶ OTP screen ──POST /v1/auth/otp/verify──▶ logged in
                                              │                                    │
                                   resend after 120 s                 isNewUser = true → profile / onboarding
                                                                      isNewUser = false → home
```

Every other API call sends the header:

```
Authorization: Bearer <accessToken>
```

The access token lasts **15 minutes**. When any call returns **401**, call `/v1/auth/token/refresh` **once**, save the new tokens, and retry the call. If refresh also fails, go to the login screen.

---

## 1. Send OTP

`POST /v1/auth/otp/send`

```json
{ "phone": "9876543210", "app": "customer" }
```

- `phone`: 10 digits, starts with 6–9, **no +91**
- `app`: `"customer"` or `"provider"`

**200**

```json
{ "message": "OTP sent", "expiresInSec": 300, "resendAfterSec": 120 }
```

Show a resend timer of `resendAfterSec` seconds.

## 2. Verify OTP (log in)

`POST /v1/auth/otp/verify`

```json
{
  "phone": "9876543210",
  "app": "customer",
  "otp": "1111",
  "rememberMe": true,
  "deviceName": "Pixel 8"
}
```

- `rememberMe` (optional, default `true`): `true` keeps the user logged in for 90 days, `false` for 1 day
- `deviceName` (optional): shown later in "logged-in devices"

**200**

```json
{
  "tokenType": "Bearer",
  "accessToken": "eyJhbGciOi...",
  "accessTokenExpiresInSec": 900,
  "refreshToken": "pdqUcVKSPh89Kc711edXbP3TYTeZqpFwA1DTil0HMMU",
  "refreshTokenExpiresAt": "2027-03-29T09:08:00.306Z",
  "isNewUser": true,
  "user": {
    "app": "customer",
    "id": "9af20ee8-7041-4cbd-8e27-cb9d152408bc",
    "phone": "9876543210",
    "name": null,
    "email": null,
    "language": "en",
    "referralCode": "SPHZW5VP",
    "status": "ACTIVE",
    "createdAt": "2026-12-29T09:08:00.296Z"
  }
}
```

For `app: "provider"`, `user` has `id, phone, name, status, createdAt`. A new provider has `status: "ONBOARDING"`; the other values are `PENDING_REVIEW`, `APPROVED` and `REJECTED`.

**Store `refreshToken` in secure storage** (Flutter: `flutter_secure_storage`), not in shared preferences.

## 3. Refresh tokens

`POST /v1/auth/token/refresh`

```json
{ "refreshToken": "<stored refreshToken>" }
```

**200**: same token fields as login (no `user`). **The refreshToken changes every time.** Always save the new one. Sending an old one logs the user out on all copies of that session.

Make sure only **one** refresh runs at a time. If several calls get 401 together, let them wait for a single refresh.

## 4. Current user

`GET /v1/auth/me` (needs `Authorization` header). Returns the `user` object above. Use it on app start to check the session.

## 5. Log out

`POST /v1/auth/logout` (needs `Authorization` header) → `{ "message": "Logged out" }`. Then delete both stored tokens.

---

## Errors

Every error has the same shape. Use **`code`** in app logic and show `message` to the user.

```json
{
  "statusCode": 400,
  "error": "BAD_REQUEST",
  "message": "Incorrect OTP",
  "code": "OTP_INVALID",
  "attemptsLeft": 4,
  "path": "/v1/auth/otp/verify",
  "timestamp": "2026-12-29T09:07:59.981Z"
}
```

| HTTP | `code` | When | What the app should do |
|---|---|---|---|
| 400 | *(none)*; `message` is an array | Invalid input (bad phone, OTP not 4 digits) | Show the message under the field |
| 429 | `OTP_COOLDOWN` | OTP requested again within 120 s | Disable Resend for `retryAfterSec` |
| 429 | `OTP_SEND_LIMIT` | More than 3 OTPs in 30 min | Show message; retry after `retryAfterSec` |
| 400 | `OTP_INVALID` | Wrong OTP | Show "Incorrect OTP, `attemptsLeft` left" |
| 429 | `OTP_ATTEMPTS_EXCEEDED` | 5 wrong tries | Ask the user to tap Resend |
| 400 | `OTP_EXPIRED` | OTP older than 5 min, already used, or never sent | Ask the user to tap Resend |
| 403 | `ACCOUNT_BLOCKED` | Account blocked or suspended | Show message with support contact |
| 401 | *(none)* | Access token missing or expired | Call refresh once, then retry |
| 401 | `SESSION_REVOKED` | Logged out / session ended | Go to login screen |
| 401 | `SESSION_INVALID` | Refresh token expired, reused or invalid | Go to login screen |

---

## Test numbers

Any valid number works, with OTP `1111`. The same number can be logged in as both a customer and a provider; they are separate accounts.
