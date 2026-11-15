import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activityIdentity, activityPageKey, etablissementActivityPageKey, PERSONNEL_PUBLICATION_TYPES, PUBLICATION_TYPES, applyReaction, insertPublication, patchPublicationPages, sondageOptionsValides, publicAuthorHref, withActivityLock } from './personnelActivity.ts'

test('doctor and personnel feeds use distinct API keys within the same session', () => {
  const identity = activityIdentity('viewer', 'session')
  const personnel = activityPageKey('profile', identity, 0, null)
  const doctor = activityPageKey('profile', identity, 0, null, undefined, 'medecin')
  assert.match(personnel[3], /personnels-publics\/profile\/publications/)
  assert.match(doctor[3], /medecins-publics\/profile\/publications/)
  assert.notDeepEqual(personnel, doctor)
  assert.notDeepEqual(doctor, activityPageKey('profile', activityIdentity('other', 'session'), 0, null, undefined, 'medecin'))
})

test('all feeds stop fetching after the last page', () => {
  const previous = { items: [{ id: 1 }], total: 1, limit: 8, page: 1 }
  assert.equal(activityPageKey('p', 's', 1, previous), null)
  assert.equal(etablissementActivityPageKey(1, 's', 1, previous), null)
})

test('recruitment is absent from personal professional publication formats', () => {
  assert.equal(PERSONNEL_PUBLICATION_TYPES.includes('offre_emploi'), false)
  assert.equal(PUBLICATION_TYPES.includes('offre_emploi'), true)
  assert.equal(PERSONNEL_PUBLICATION_TYPES.length, 10)
})

test('feed updates preserve server capabilities and do not duplicate posts', () => {
  const pages = [{ items: [{ id: 1 }], total: 1, page: 1, limit: 8, peutPublier: false, peutPublierAuNom: false }]
  const updated = insertPublication(pages, { id: 1 })
  assert.equal(updated[0].total, 1)
  assert.equal(updated[0].items.length, 1)
  assert.equal(updated[0].peutPublier, false)
  assert.equal(patchPublicationPages(updated, 1, { aime: true })[0].peutPublierAuNom, false)
})

test('reaction switching removes the previous reaction without negative counts', () => {
  assert.deepEqual(applyReaction({ like: 1 }, 'like', 'love'), { like: 0, love: 1 })
  assert.deepEqual(applyReaction({ like: 0 }, 'like', null), { like: 0 })
})

test('poll choices reject duplicates and invalid counts', () => {
  assert.equal(sondageOptionsValides(['Oui', 'Non']), true)
  assert.equal(sondageOptionsValides(['Oui', ' Oui ']), false)
  assert.equal(sondageOptionsValides(['Oui']), false)
  assert.equal(sondageOptionsValides(Array.from({ length: 7 }, (_, i) => String(i))), false)
})

test('public author links never expose patient or manager profiles', () => {
  assert.equal(publicAuthorHref({ id: 'doctor', type: 'medecin' }), '/medecins/doctor')
  assert.equal(publicAuthorHref({ id: 'patient', type: 'patient' }), null)
  assert.equal(publicAuthorHref({ id: 'manager', type: 'etablissement' }), null)
})

test('a write lock prevents concurrent submissions and releases on failure', async () => {
  const locks = new Set()
  let writes = 0
  let release
  const first = withActivityLock(locks, 'write', async () => { writes++; await new Promise(resolve => { release = resolve }) })
  await withActivityLock(locks, 'write', async () => { writes++ })
  assert.equal(writes, 1)
  release()
  await first
  await assert.rejects(withActivityLock(locks, 'write', async () => { throw new Error('failed') }))
  assert.equal(locks.size, 0)
})
