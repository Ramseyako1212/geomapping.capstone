# WashQueue White-Box Testing — Clickable Guide

> **How to use:** In Cursor, **Ctrl+Click** (or Cmd+Click) any blue link below to open that file.  
> Terminal folder: `packages/backend`

```powershell
cd packages\backend
```

---

## Section 1 — Authentication (Table 51 | Figure G.1)

**Section title:** White-Box Testing of the Alpha Testing of Authentication, Password Hashing, JWT Session Validation, and Role-Based Security Functions

### WB01 | TC-WAuth001 — Password Hashing and Bcrypt Credential Verification

| | |
|---|---|
| **Command** | `npm run test:wb01` |
| **Test code (click)** | [WB01_password_hash.test.ts](../packages/backend/tests/Whitebox/WB01_password_hash.test.ts) |
| **Source code (click)** | [auth.ts](../packages/backend/src/utils/auth.ts) — lines 22–32 `hashPassword()` |
| **Input** | Plaintext password `'Secret123!'` |
| **Expected** | Bcrypt hash generated; valid password passes; invalid rejected |
| **Figure** | Figure G.1-A |

---

### WB02 | TC-WAuth002 — Credential Verification and JWT Session Token Issuance

| | |
|---|---|
| **Command** | `npm run test:wb02` |
| **Test code (click)** | [WB02_credential_jwt.test.ts](../packages/backend/tests/Whitebox/WB02_credential_jwt.test.ts) |
| **Source code (click)** | [auth.ts](../packages/backend/src/utils/auth.ts) — `verifyPassword()`, `generateToken()` |
| **Figure** | Figure G.1-B |

---

### WB03 | TC-WSec001 — Role-Based Route Authorization and Access Control

| | |
|---|---|
| **Command** | `npm run test:wb03` |
| **Test code (click)** | [WB03_role_middleware.test.ts](../packages/backend/tests/Whitebox/WB03_role_middleware.test.ts) |
| **Source code (click)** | [auth.ts (middleware)](../packages/backend/src/middleware/auth.ts) — lines 74–98 `roleMiddleware()` |
| **Figure** | Figure G.1-C |

---

### WB04 | TC-WAuth003 — JWT Session Expiry and Token Rejection

| | |
|---|---|
| **Command** | `npm run test:wb04` |
| **Test code (click)** | [WB04_jwt_expiry.test.ts](../packages/backend/tests/Whitebox/WB04_jwt_expiry.test.ts) |
| **Source code (click)** | [auth.ts](../packages/backend/src/utils/auth.ts) — `verifyToken()` |
| **Figure** | Figure G.1-D |

---

### WB05 | TC-WAuth004 — Google OAuth ID Token Validation

| | |
|---|---|
| **Command** | `npm run test:wb05` |
| **Test code (click)** | [WB05_google_oauth.test.ts](../packages/backend/tests/Whitebox/WB05_google_oauth.test.ts) |
| **Source code (click)** | [auth.ts (routes)](../packages/backend/src/routes/auth.ts) — `POST /api/auth/google-login` |
| **Figure** | Figure G.1-E |

---

## Section 2 — Queue & Business Logic (Table 52 | Figure G.2)

**Section title:** White-Box Testing of the Alpha Testing of Bay Scheduling, Queue State Machines, Grace Period Timers, VADER Sentiment Engine, and Walk-in Capacity

### WB06 | TC-WQueue001 — Bay Slot Collision Guard

| | |
|---|---|
| **Command** | `npm run test:wb06` |
| **Test code (click)** | [WB06_bay_collision.test.ts](../packages/backend/tests/Whitebox/WB06_bay_collision.test.ts) |
| **Source code (click)** | [bay-scheduling-core.ts](../packages/backend/src/utils/bay-scheduling-core.ts) — `countOverlappingBlocks()` |
| **Figure** | Figure G.2-A |

---

### WB07 | TC-WQueue002 — Grace Period and No-Show Tagging

| | |
|---|---|
| **Command** | `npm run test:wb07` |
| **Test code (click)** | [WB07_grace_period.test.ts](../packages/backend/tests/Whitebox/WB07_grace_period.test.ts) |
| **Source code (click)** | [queue-worker.ts](../packages/backend/src/services/queue-worker.ts) — `checkLateAppointments()` |
| **Figure** | Figure G.2-B |

---

### WB08 | TC-WQueue003 — VADER Sentiment Analysis

| | |
|---|---|
| **Command** | `npm run test:wb08` |
| **Test code (click)** | [WB08_vader_sentiment.test.ts](../packages/backend/tests/Whitebox/WB08_vader_sentiment.test.ts) |
| **Source code (click)** | [analysis.ts](../packages/backend/src/services/analysis.ts) — `analyzeFeedback()` |
| **Figure** | Figure G.2-C |

---

### WB09 | TC-WQueue004 — Reward Points and Discount

| | |
|---|---|
| **Command** | `npm run test:wb09` |
| **Test code (click)** | [WB09_reward_points.test.ts](../packages/backend/tests/Whitebox/WB09_reward_points.test.ts) |
| **Source code (click)** | [shop-rewards.ts](../packages/backend/src/utils/shop-rewards.ts) — `computeRedeemDiscount()` |
| **Figure** | Figure G.2-D |

---

### WB10 | TC-WQueue005 — Walk-in Capacity Guard

| | |
|---|---|
| **Command** | `npm run test:wb10` |
| **Test code (click)** | [WB10_walkin_capacity.test.ts](../packages/backend/tests/Whitebox/WB10_walkin_capacity.test.ts) |
| **Source code (click)** | [owner-queue.ts](../packages/backend/src/routes/owner-queue.ts) — lines 612–614 |
| **Figure** | Figure G.2-E |

---

## Section 3 — Database, Spatial & Audit (Table 53 | Figure G.3)

**Section title:** White-Box Testing of the Alpha Testing of Database Concurrency Locks, Haversine GPS Distance, OSRM Route Engine, Audit Trail, and Shop Approval

### WB11 | TC-WData001 — Bay Concurrency Lock

| | |
|---|---|
| **Command** | `npm run test:wb11` |
| **Test code (click)** | [WB11_bay_lock.test.ts](../packages/backend/tests/Whitebox/WB11_bay_lock.test.ts) |
| **Source code (click)** | [bay-scheduling-core.ts](../packages/backend/src/utils/bay-scheduling-core.ts) — `withShopBayLock()` |
| **Figure** | Figure G.3-A |

---

### WB12 | TC-WData002 — Haversine GPS Distance

| | |
|---|---|
| **Command** | `npm run test:wb12` |
| **Test code (click)** | [WB12_haversine.test.ts](../packages/backend/tests/Whitebox/WB12_haversine.test.ts) |
| **Source code (click)** | [maps.ts](../packages/backend/src/routes/maps.ts) — lines 334–345 `haversineMeters()` |
| **Figure** | Figure G.3-B |

---

### WB13 | TC-WData003 — OSRM Route Engine

| | |
|---|---|
| **Command** | `npm run test:wb13` |
| **Test code (click)** | [WB13_osrm_routes.test.ts](../packages/backend/tests/Whitebox/WB13_osrm_routes.test.ts) |
| **Source code (click)** | [maps.ts](../packages/backend/src/routes/maps.ts) — `fetchOsrmUrl()` |
| **Figure** | Figure G.3-C |

---

### WB14 | TC-WData004 — Audit Trail Logger

| | |
|---|---|
| **Command** | `npm run test:wb14` |
| **Test code (click)** | [WB14_audit_log.test.ts](../packages/backend/tests/Whitebox/WB14_audit_log.test.ts) |
| **Source code (click)** | [audit.ts](../packages/backend/src/services/audit.ts) — `AuditService.log()` |
| **Figure** | Figure G.3-D |

---

### WB15 | TC-WData005 — Shop Approval State Machine

| | |
|---|---|
| **Command** | `npm run test:wb15` |
| **Test code (click)** | [WB15_shop_approval.test.ts](../packages/backend/tests/Whitebox/WB15_shop_approval.test.ts) |
| **Source code (click)** | [admin.ts](../packages/backend/src/routes/admin.ts) — `POST /approvals/:pendingId/approve` |
| **Figure** | Figure G.3-E |

---

## Evidence 4 — All tests (Figure G.4)

**Command:** `npm run test:whitebox`

**All test files folder (click):** [tests/Whitebox/](../packages/backend/tests/Whitebox/)

---

## Quick open — all test files

| ID | Test file |
|----|-----------|
| WB01 | [WB01_password_hash.test.ts](../packages/backend/tests/Whitebox/WB01_password_hash.test.ts) |
| WB02 | [WB02_credential_jwt.test.ts](../packages/backend/tests/Whitebox/WB02_credential_jwt.test.ts) |
| WB03 | [WB03_role_middleware.test.ts](../packages/backend/tests/Whitebox/WB03_role_middleware.test.ts) |
| WB04 | [WB04_jwt_expiry.test.ts](../packages/backend/tests/Whitebox/WB04_jwt_expiry.test.ts) |
| WB05 | [WB05_google_oauth.test.ts](../packages/backend/tests/Whitebox/WB05_google_oauth.test.ts) |
| WB06 | [WB06_bay_collision.test.ts](../packages/backend/tests/Whitebox/WB06_bay_collision.test.ts) |
| WB07 | [WB07_grace_period.test.ts](../packages/backend/tests/Whitebox/WB07_grace_period.test.ts) |
| WB08 | [WB08_vader_sentiment.test.ts](../packages/backend/tests/Whitebox/WB08_vader_sentiment.test.ts) |
| WB09 | [WB09_reward_points.test.ts](../packages/backend/tests/Whitebox/WB09_reward_points.test.ts) |
| WB10 | [WB10_walkin_capacity.test.ts](../packages/backend/tests/Whitebox/WB10_walkin_capacity.test.ts) |
| WB11 | [WB11_bay_lock.test.ts](../packages/backend/tests/Whitebox/WB11_bay_lock.test.ts) |
| WB12 | [WB12_haversine.test.ts](../packages/backend/tests/Whitebox/WB12_haversine.test.ts) |
| WB13 | [WB13_osrm_routes.test.ts](../packages/backend/tests/Whitebox/WB13_osrm_routes.test.ts) |
| WB14 | [WB14_audit_log.test.ts](../packages/backend/tests/Whitebox/WB14_audit_log.test.ts) |
| WB15 | [WB15_shop_approval.test.ts](../packages/backend/tests/Whitebox/WB15_shop_approval.test.ts) |

## Quick open — all source files

| File | Purpose |
|------|---------|
| [src/utils/auth.ts](../packages/backend/src/utils/auth.ts) | WB01, WB02, WB04 |
| [src/middleware/auth.ts](../packages/backend/src/middleware/auth.ts) | WB03 |
| [src/routes/auth.ts](../packages/backend/src/routes/auth.ts) | WB05 |
| [src/utils/bay-scheduling-core.ts](../packages/backend/src/utils/bay-scheduling-core.ts) | WB06, WB11 |
| [src/services/queue-worker.ts](../packages/backend/src/services/queue-worker.ts) | WB07 |
| [src/services/analysis.ts](../packages/backend/src/services/analysis.ts) | WB08 |
| [src/utils/shop-rewards.ts](../packages/backend/src/utils/shop-rewards.ts) | WB09 |
| [src/routes/owner-queue.ts](../packages/backend/src/routes/owner-queue.ts) | WB10 |
| [src/routes/maps.ts](../packages/backend/src/routes/maps.ts) | WB12, WB13 |
| [src/services/audit.ts](../packages/backend/src/services/audit.ts) | WB14 |
| [src/routes/admin.ts](../packages/backend/src/routes/admin.ts) | WB15 |
