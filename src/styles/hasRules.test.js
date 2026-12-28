import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// With an attribute, a :not() or a bare * inside any one :has(), Chrome restyles the whole page
// for every element added to it. The radar adds tiles all through a zoom, and stuttered.
// Ask :has() for a class instead.
const SRC = join(import.meta.dirname, '..')

function hasArguments(css) {
  const out = []
  for (let at = css.indexOf(':has('); at >= 0; at = css.indexOf(':has(', at + 1)) {
    let depth = 1
    let end = at + 5
    for (; end < css.length && depth; end++) depth += css[end] === '(' ? 1 : css[end] === ')' ? -1 : 0
    out.push(css.slice(at + 5, end - 1))
  }
  return out
}

it('no :has() asks for an attribute, a :not() or any element', () => {
  const slow = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.css')).flatMap((file) => {
    const css = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    return hasArguments(css).filter((arg) => /\[|\*|:not\(/.test(arg)).map((arg) => `${file}: ${arg}`)
  })
  expect(slow).toEqual([])
})

// The same, for whatever a :not() picks after a :has(): it could be anything in there.
it('no rule asks for > :not() after a :has()', () => {
  const slow = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.css')).flatMap((file) => {
    const css = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    return (css.match(/[^{};,]*:has\([^{};]*\)\s*>\s*:not\([^{};]*/g) ?? []).map((rule) => `${file}: ${rule.trim()}`)
  })
  expect(slow).toEqual([])
})
