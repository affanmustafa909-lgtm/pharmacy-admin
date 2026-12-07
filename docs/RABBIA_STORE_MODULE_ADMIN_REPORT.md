# Rabbia Store Module — Admin Portal Report

**Repo:** `pharmacy-admin`  
**Branch:** `rabbia`  
**Date:** 2026-12-07  
**Git safety:** no commit, no push, no reset/clean

---

## Existing features reused

- Stores list: search, status filters, publish/pause/archive, open workspace
- Create store modal (draft/active) with fees
- Delivery desk: Pakistan city/country, map lat/lng, deliveryCities, max km, delivery option editors (WIP)
- Weekly hours / closed days / holiday JSON schedule editor
- Settings store form: name, address, openUntil, phone, pharmacist
- Snapshot reload after pharmacy updates

---

## New / completed in this batch

### Task 1 — Store details management
- Create store now accepts **city**, **country (Pakistan)**, and optional **deliveryCities**
- Schedule save syncs display `openUntil` from weekly close times (today’s close, else first configured day)
- Empty delivery-options state explained honestly (options come from create/publish flow)

### Task 2 — Availability consistency
- Separate controls: **Store open flag** (`isOpen` via `/open`) vs **Accepting app orders** (`acceptingOrders` via PATCH)
- Settings page mirrors the same two toggles
- List status text distinguishes “Open · accepting orders” vs “Open · orders paused” vs “Closed”
- Backend reopen now restores `acceptingOrders` (paired with Admin UX)

### Task 3 — Delivery coverage
- Coverage editor retained + country must be Pakistan on save
- Create flow can seed deliveryCities so Customer discovery reflects Admin configuration after publish + PK pin

---

## Changed files (Admin)

| Path | Change |
|------|--------|
| `src/pages/Pharmacies.tsx` | Create city/coverage fields; dual open/accepting toggles; schedule→openUntil; empty options note |
| `src/pages/Settings.tsx` | Dual open / accepting toggles |
| `src/services/api.ts` | `createPharmacy` city/country/deliveryCities typing |
| `src/context/DashboardContext.tsx` | Matching createPharmacy typing |
| `src/types/index.ts` | Prior WIP: deliveryCities, map, deliveryOptions |

---

## How Admin updates reach Customer App

1. Admin PATCH/POST → Postgres `Store` (+ delivery options)
2. Customer `GET /catalog/stores` / `:id` reads eligibility, hours, deliveryCities, contact
3. Closed / paused / not accepting / outside delivery → Customer badges + Shop here / checkout blocks
4. Stores without Pakistan map pins remain **Admin-only** (not customer-listable) by design

---

## Test results

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | **Passed** |
| Manual Admin UI browser QA | **Not executed** this session |
| Customer reflection of Admin edits | Depends on live API + verified store data |

---

## Missing real business data / blockers

- Operators must enter verified Pakistan addresses, phones, map pins, deliveryCities, and pharmacist names
- Pharmacist **user linking** UI (`pharmacistUserId`) still not exposed (backend supports it; display name editable)
- Cannot invent delivery options in UI when none exist — create/publish path creates Standard/Express/Pickup
- Holiday hours remain raw JSON (acceptable; documented in UI)

---

## Combined summary (all three repos)

### Existing reused
Browse≠Shop, Store Detail, cart remap/persist, catalog/checkout eligibility, Pakistan domain helpers, Admin coverage + schedule editors.

### Newly implemented
Hours on customer APIs; store search/sort/openOnly; detail listability + availability; PK admin validation; reopen acceptingOrders fix; Customer hours/delivery/call/map/sort/retry/selected-store banner; Admin dual availability toggles + create coverage fields + openUntil sync.

### API/DB
Catalog stores query contract extended; availability hardened; Admin PK pin/country enforced; `deliveryCities` schema WIP (migration formalization pending).

### Tests
Customer/Backend/Admin TypeScript: passed. Backend store unit tests: 22/22. Huawei STK-L21 connected with `com.hera.pharmacy` installed; interactive Store Module device QA **not claimed**.

### Remaining blockers
Verified Pakistan store master data; formal `deliveryCities` migration; device E2E Store Module QA; pharmacist user-link UI optional.
