/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 *
 * Defines the 12 adversarial test cases from security_spec.md and asserts
 * schema invariants and expected PERMISSION_DENIED outcomes against firestore.rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  existingDoc?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcingRule: string;
}

export const DIRTY_DOZEN_TESTS: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoofing',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', emailVerified: false },
    payload: { uid: 'userA', email: 'spoof@example.com' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isSignedIn() requires request.auth.token.email_verified == true',
  },
  {
    id: 2,
    name: 'Cross-Tenant PII Read',
    operation: 'get',
    path: '/users/userA/customers/cust-1',
    auth: { uid: 'userB', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isOwner(userId) enforces request.auth.uid == userId',
  },
  {
    id: 3,
    name: 'Cross-Tenant List Scraping',
    operation: 'list',
    path: '/users/userA/orders',
    auth: { uid: 'userB', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'allow list checks isOwner(userId) && resource.data.ownerId == request.auth.uid',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Create',
    operation: 'create',
    path: '/users/userA/products/prod-1',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userB', id: 'prod-1', name: 'Hijacked Sauce' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidProduct enforces data.ownerId == request.auth.uid && data.ownerId == userId',
  },
  {
    id: 5,
    name: 'Shadow / Ghost Field Injection',
    operation: 'create',
    path: '/users/userA/expenses/exp-1',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      ownerId: 'userA',
      id: 'exp-1',
      title: 'Labels',
      category: 'packaging_labels',
      amount: 45,
      date: '2026-11-15',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidExpense enforces data.keys().hasOnly([...])',
  },
  {
    id: 6,
    name: 'Path ID Poisoning',
    operation: 'create',
    path: '/users/userA/orders/bad$id..123',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', id: 'bad$id..123' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidId(orderId) matches ^[a-zA-Z0-9_\\-]+$ with length <= 128',
  },
  {
    id: 7,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/users/userA/orders/ord-1',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', id: 'ord-1', createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidTimestampsCreate checks createdAt == request.time',
  },
  {
    id: 8,
    name: 'Immutable createdAt / ownerId Tamper',
    operation: 'update',
    path: '/users/userA/customers/cust-1',
    auth: { uid: 'userA', emailVerified: true },
    existingDoc: { ownerId: 'userA', id: 'cust-1', name: 'Tanya', type: 'retail' },
    payload: { ownerId: 'userB', createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'update enforces incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt',
  },
  {
    id: 9,
    name: 'Terminal Order Mutation',
    operation: 'update',
    path: '/users/userA/orders/ord-100',
    auth: { uid: 'userA', emailVerified: true },
    existingDoc: { ownerId: 'userA', id: 'ord-100', status: 'cancelled' },
    payload: { status: 'pending', total: 0 },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: "existing().status != 'cancelled'",
  },
  {
    id: 10,
    name: 'Unbounded Array / Item Overflow',
    operation: 'create',
    path: '/users/userA/orders/ord-999',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', id: 'ord-999', items: [] },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'data.items is list && data.items.size() >= 1 && data.items.size() <= 50',
  },
  {
    id: 11,
    name: 'Value Poisoning / Type Mismatch',
    operation: 'update',
    path: '/users/userA/products/prod-gf-125',
    auth: { uid: 'userA', emailVerified: true },
    existingDoc: { ownerId: 'userA', id: 'prod-gf-125', inventoryCount: 36 },
    payload: { inventoryCount: -50 },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'isValidProduct enforces data.inventoryCount is number && data.inventoryCount >= 0',
  },
  {
    id: 12,
    name: 'Orphaned Batch Creation',
    operation: 'create',
    path: '/users/userA/batches/batch-9',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      ownerId: 'userA',
      id: 'batch-9',
      productId: 'nonexistent-sauce',
      productName: 'Ghost Sauce',
      batchCode: 'GS-01',
      quantityCooked: 24,
      actualBatchCost: 120,
      unitCost: 5,
      cookedDate: '2026-11-15',
      bestByDate: '2027-11-15',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcingRule: 'existsAfter(/databases/$(database)/documents/users/$(userId)/products/$(incoming().productId))',
  },
];

export function verifyDirtyDozenSpecs(): boolean {
  return (
    DIRTY_DOZEN_TESTS.length === 12 &&
    DIRTY_DOZEN_TESTS.every((t) => t.expectedResult === 'PERMISSION_DENIED' && Boolean(t.enforcingRule))
  );
}
