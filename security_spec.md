# Security Specification & Payload-First TDD (`security_spec.md`)

**Application**: Renee's Artisanal — Pepper Sauce Order & Profit Manager  
**Blueprint Reference**: `/firebase-blueprint.json`  
**Firestore Workspace Model**: Single-owner isolated workspaces under `/users/{userId}/...` with Google Sign-In (`email_verified == true`).

---

## 1. Data Invariants

1. **Verified Ownership & PII Isolation**:
   - No user may read, list, create, update, or delete any document outside their own `/users/{userId}` hierarchy (`request.auth.uid == userId && request.auth.token.email_verified == true`).
   - Customer PII (`email`, `phone`, `address`) and business financials (`orders`, `expenses`, `batches`) are strictly isolated per owner (`isOwner(userId)`).
2. **Master Gate & Relational Integrity**:
   - Every subcollection document (`products`, `customers`, `orders`, `batches`, `expenses`, `supplies`, `planning`) requires `ownerId == request.auth.uid == userId`, `id == <docId>`, and the parent `/users/{userId}` document must exist on `create` and `update`.
   - Every `ProductionBatch` must reference an existing `Product` document under `/users/{userId}/products/{productId}`.
   - Immutable fields (`ownerId`, `id`, `createdAt`, `orderNumber`, `uid`) cannot change after creation.
3. **Path Variable Hardening & Resource Bounds**:
   - Every path ID (`userId`, `productId`, `customerId`, `orderId`, `batchId`, `expenseId`, `supplyId`, `planId`) must match `^[a-zA-Z0-9_\\-]+$` and have length `<= 128` on single-document operations (`get`, `create`, `update`, `delete`).
   - Every string field has an explicit `.size()` bound matching `firebase-blueprint.json`; `Order.items` is bounded to `1..50` entries, and `PlanningConfig.payload` is bounded to `<= 40` keys.
4. **Temporal Integrity**:
   - On `create`: `createdAt == request.time && updatedAt == request.time`.
   - On `update`: `createdAt == existing().createdAt && updatedAt == request.time`.
5. **Terminal State Locking**:
   - Once an `Order` reaches the terminal `cancelled` status, subsequent `update` operations are strictly denied (`fulfilled` orders remain editable with automatic stock reconciliation).
6. **Strict Key Allowlisting & Action-Based Updates**:
   - Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)` to block shadow/ghost fields.
   - Every `update` begins with `isValid[Entity](incoming())` and partitions edits into explicit `affectedKeys().hasOnly(...)` action branches.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Malicious Payload / Operation | Expected Result |
|---|---|---|---|---|
| 1 | **Unverified Email Spoofing** | `/users/userA` | `create` with `request.auth.uid = "userA"`, `email_verified = false` | `PERMISSION_DENIED` |
| 2 | **Cross-Tenant PII Read** | `/users/userA/customers/cust-1` | `get` as authenticated `userB` (`email_verified = true`) | `PERMISSION_DENIED` |
| 3 | **Cross-Tenant List Scraping** | `/users/userA/orders` | `list` query by `userB` or without `ownerId == uid` constraint | `PERMISSION_DENIED` |
| 4 | **Identity Spoofing on Create** | `/users/userA/products/prod-1` | `create` as `userA` with `{ ownerId: "userB", ... }` | `PERMISSION_DENIED` |
| 5 | **Shadow / Ghost Field Injection** | `/users/userA/expenses/exp-1` | `create` with valid fields plus `{ isAdmin: true, verified: true }` | `PERMISSION_DENIED` |
| 6 | **Path ID Poisoning** | `/users/userA/orders/bad$id..123` | `create` with invalid characters or 1.5KB document ID | `PERMISSION_DENIED` |
| 7 | **Client-Forged Timestamp** | `/users/userA/orders/ord-1` | `create` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` | `PERMISSION_DENIED` |
| 8 | **Immutable `createdAt` / `ownerId` Tamper** | `/users/userA/customers/cust-1` | `update` modifying `createdAt` or `ownerId` | `PERMISSION_DENIED` |
| 9 | **Terminal Order Mutation** | `/users/userA/orders/ord-100` | `update` `total` or `status` when `existing().status == "cancelled"` | `PERMISSION_DENIED` |
| 10 | **Unbounded Array / Item Overflow** | `/users/userA/orders/ord-999` | `create` with `items` array of length `0` or `51` | `PERMISSION_DENIED` |
| 11 | **Value Poisoning / Type Mismatch** | `/users/userA/products/prod-gf-125` | `update` setting `inventoryCount: -50` or `retailPrice: "free"` | `PERMISSION_DENIED` |
| 12 | **Orphaned Batch Creation** | `/users/userA/batches/batch-9` | `create` referencing non-existent `productId: "nonexistent-sauce"` | `PERMISSION_DENIED` |
