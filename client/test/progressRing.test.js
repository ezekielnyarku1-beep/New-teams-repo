import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const source = await readFile(new URL('../src/components/ProgressRing.jsx', import.meta.url), 'utf8')
const { default: ProgressRing } = await import('data:text/javascript,' + encodeURIComponent(source.replace("from 'react'", "from '" + import.meta.resolve('react') + "'")))
for (const [done, inProgress] of [[0, 0], [60, 20], [100, 0]]) {
  test(`ring arcs for ${done}/${inProgress}`, () => {
    const markup = renderToStaticMarkup(createElement(ProgressRing, { done, inProgress }))
    const circumference = 2 * Math.PI * 22 * 0.41
    const arcs = [...markup.matchAll(/stroke-dasharray="([^"]+)"/g)].map(match => match[1].split(' ').map(Number))
    for (const [index, percent] of [inProgress, done].entries()) {
      assert.ok(Math.abs(arcs[index][0] - circumference * percent / 100) < 1e-10)
      assert.ok(Math.abs(arcs[index][0] + arcs[index][1] - circumference) < 1e-10)
    }
    assert.ok(markup.includes(`aria-label="${done}% done, ${inProgress}% in progress"`))
    const offset = Number(markup.match(/stroke-dashoffset="([^"]+)"/)[1])
    assert.ok(Math.abs(offset + circumference * done / 100) < 1e-10)
  })
}
test('no issues displays an empty ring and 0%', () => {
  const markup = renderToStaticMarkup(createElement(ProgressRing))
  assert.ok(markup.includes('0% done, 0% in progress'))
  assert.ok(markup.includes('>0%</span>'))
})
test('percentages are rounded and kept inside 0–100, and a full ring is marked complete', () => {
  const markup = renderToStaticMarkup(createElement(ProgressRing, { done: 100 / 3, inProgress: 90 }))
  assert.ok(markup.includes('aria-label="33% done, 67% in progress"'))
  assert.ok(markup.includes('>33%</span>'))
  assert.ok(renderToStaticMarkup(createElement(ProgressRing, { done: 100 })).includes('progress-ring is-complete'))
})
