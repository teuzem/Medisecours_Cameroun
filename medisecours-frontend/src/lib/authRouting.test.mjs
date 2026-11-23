import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  adminPortalRequiredError,
  destinationForUser,
  isAdminPortalRequiredError,
  isAdminProfile,
  securityPathForUser,
} from './auth-routing.ts'

test('les deux rôles d’administration sont détectés, pas les autres profils', () => {
  assert.equal(isAdminProfile({ roles: ['ROLE_ADMIN'] }), true)
  assert.equal(isAdminProfile({ roles: ['ROLE_SUPER_ADMIN'] }), true)
  assert.equal(isAdminProfile({ roles: ['ROLE_PATIENT', 'ROLE_USER'] }), false)
  assert.equal(isAdminProfile({ roles: ['ROLE_PERSONNEL'] }), false)
  assert.equal(isAdminProfile(null), false)
  assert.equal(isAdminProfile(undefined), false)
})

test('le garde-fou client porte un code identifiable', () => {
  const error = adminPortalRequiredError()
  assert.equal(isAdminPortalRequiredError(error), true)
  assert.equal(isAdminPortalRequiredError({ code: 'ADMIN_PORTAL_REQUIRED' }), true)
  assert.equal(isAdminPortalRequiredError(new Error('autre erreur')), false)
  assert.equal(isAdminPortalRequiredError(null), false)
})

test('le routage par rôle reste inchangé pour les espaces grand public', () => {
  assert.equal(destinationForUser({ roles: ['ROLE_ADMIN'] }), '/admin')
  assert.equal(destinationForUser({ roles: ['ROLE_MEDECIN'] }), '/medecin')
  assert.equal(destinationForUser({ roles: ['ROLE_PATIENT'] }, '/patient/visites'), '/patient/visites')
  assert.equal(securityPathForUser({ roles: ['ROLE_MEDECIN'] }), '/medecin/securite')
})
