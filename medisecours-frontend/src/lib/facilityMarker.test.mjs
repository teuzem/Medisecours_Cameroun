import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bindFacilityPopupInteractions, facilityMarkerHtml } from './facilityMarker.ts'

test('marker escapes facility names before inserting HTML', () => {
  const html = facilityMarkerHtml(false, '<img src=x onerror="alert(1)">')
  assert.ok(!html.includes('<img'))
  assert.ok(html.includes('&lt;img'))
  assert.ok(html.includes('&quot;'))
})

test('selected marker retains its selected state and facility glyph', () => {
  const html = facilityMarkerHtml(true, 'Centre', 'cross')
  assert.ok(html.includes('maps-marker-label is-selected'))
  assert.ok(html.includes('maps-marker-icon-cross'))
  assert.ok(html.includes('tabindex="0"'))
  assert.ok(!facilityMarkerHtml(false, 'Centre').includes('is-selected'))
})

test('popup keyboard activation ignores nested controls and cleans up listeners', () => {
  const listeners = new Map()
  const root = {
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => {
      if (listeners.get(type) === listener) listeners.delete(type)
    },
  }
  const selected = []
  const cleanup = bindFacilityPopupInteractions(root, 42, { onSelect: (id) => selected.push(id) })
  let prevented = 0
  const keydown = listeners.get('keydown')
  for (const key of ['Enter', ' ']) {
    keydown({ key, target: {}, preventDefault: () => prevented++ })
  }
  assert.deepEqual(selected, [])
  assert.equal(prevented, 0)
  for (const key of ['Enter', ' ']) {
    keydown({ key, target: root, preventDefault: () => prevented++ })
  }
  keydown({ key: 'Escape', target: root, preventDefault: () => prevented++ })
  assert.deepEqual(selected, [42, 42])
  assert.equal(prevented, 2)
  cleanup()
  assert.equal(listeners.size, 0)
})
