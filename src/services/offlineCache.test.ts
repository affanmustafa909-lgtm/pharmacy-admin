import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildCacheScope,
  clearCache,
  invalidateCacheForMutation,
  isCacheableGetPath,
  isEntryFresh,
  listCachedPaths,
  readCachedEntry,
  resolveModuleCategory,
  writeCachedEntry,
} from './offlineCache.ts'

function fakeJwt(sub: string, role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ sub, role })).toString('base64url')
  return `${header}.${payload}.sig`
}

test('buildCacheScope isolates users and store locks without storing raw tokens', () => {
  const adminToken = fakeJwt('user-admin-1', 'ADMIN')
  const staffToken = fakeJwt('user-staff-2', 'STAFF')

  const adminScope = buildCacheScope(adminToken, null)
  const storeAScope = buildCacheScope(staffToken, 'store-a')
  const storeBScope = buildCacheScope(staffToken, 'store-b')

  assert.equal(adminScope, 'user-admin-1:ADMIN:all')
  assert.equal(storeAScope, 'user-staff-2:STAFF:store-a')
  assert.equal(storeBScope, 'user-staff-2:STAFF:store-b')
  assert.notEqual(adminScope, storeAScope)
  assert.notEqual(storeAScope, storeBScope)
  assert.ok(!storeAScope.includes(staffToken))
})

test('isCacheableGetPath excludes auth tokens, exports, and binary media', () => {
  assert.equal(isCacheableGetPath('/auth/login'), false)
  assert.equal(isCacheableGetPath('/auth/stores'), false)
  assert.equal(isCacheableGetPath('/admin/reports/export?storeId=1'), false)
  assert.equal(isCacheableGetPath('/admin/prescriptions/RX-1/image'), false)
  assert.equal(isCacheableGetPath('/admin/riders/r1/documents/cnic'), false)
  assert.equal(isCacheableGetPath('/admin/snapshot'), true)
  assert.equal(isCacheableGetPath('/admin/reports?storeId=1'), true)
})

test('resolveModuleCategory maps all 9 core ERP modules', () => {
  assert.equal(resolveModuleCategory('/admin/snapshot'), 'dashboard')
  assert.equal(resolveModuleCategory('/admin/products'), 'products')
  assert.equal(resolveModuleCategory('/admin/orders'), 'orders')
  assert.equal(resolveModuleCategory('/admin/stock/p1/history'), 'inventory')
  assert.equal(resolveModuleCategory('/admin/customers/c1/activities'), 'customers')
  assert.equal(resolveModuleCategory('/admin/purchasing/suppliers?storeId=1'), 'purchasing')
  assert.equal(resolveModuleCategory('/admin/reports?storeId=1'), 'reports')
  assert.equal(resolveModuleCategory('/admin/riders?storeId=1'), 'riders')
  assert.equal(resolveModuleCategory('/admin/pharmacies'), 'stores')
})

test('write, read, TTL expiry, mutation invalidation, and scope clearing', async () => {
  await clearCache()
  const scopeA = 'u1:STAFF:store-a'
  const scopeB = 'u2:ADMIN:all'

  const freshEntry = await writeCachedEntry(scopeA, '/admin/products?storeId=store-a', { items: [{ id: 'm1' }] }, 60_000)
  const expiredEntry = await writeCachedEntry(scopeA, '/admin/reports?storeId=store-a', { total: 5 }, -1_000)
  await writeCachedEntry(scopeB, '/admin/products?storeId=store-b', { items: [{ id: 'm2' }] }, 60_000)

  assert.equal(isEntryFresh(freshEntry), true)
  assert.equal(isEntryFresh(expiredEntry), false)

  const readA = await readCachedEntry<{ items: Array<{ id: string }> }>(scopeA, '/admin/products?storeId=store-a')
  assert.equal(readA?.data.items[0]?.id, 'm1')

  // Mutation in scopeA invalidates scopeA products & snapshot, leaving scopeB intact
  await invalidateCacheForMutation(scopeA, '/admin/products/m1')
  assert.equal(await readCachedEntry(scopeA, '/admin/products?storeId=store-a'), null)
  const readB = await readCachedEntry<{ items: Array<{ id: string }> }>(scopeB, '/admin/products?storeId=store-b')
  assert.equal(readB?.data.items[0]?.id, 'm2')

  // Clearing scopeB removes scopeB entries
  await clearCache(scopeB)
  assert.equal((await listCachedPaths(scopeB)).length, 0)
  await clearCache()
})
