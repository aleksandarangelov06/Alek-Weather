import { describe, expect, it } from 'vitest'
import { holdIcons, iconHolder } from './unseenMotion'

function motion({ icon = true, state = 'running', name = 'wi-drop' } = {}) {
  const target = { isConnected: true, closest: () => (icon ? {} : null) }
  let start = 100
  const anim = { animationName: name, playState: state, effect: { target }, pause() { this.playState = 'paused'; start = null } }
  // As in a browser: giving a paused animation a start time sets it going from there.
  Object.defineProperty(anim, 'startTime', { get: () => start, set(t) { start = t; anim.playState = 'running' } })
  return anim
}

describe('holdIcons', () => {
  it('puts an icon back where it would have been', () => {
    const a = motion()
    const release = holdIcons([a])
    expect(a.playState).toBe('paused')
    release()
    expect([a.playState, a.startTime]).toEqual(['running', 100])
  })

  it('leaves alone what is not an icon, and what was already held', () => {
    const [other, still, script] = [motion({ icon: false }), motion({ state: 'paused' }), motion({ name: undefined })]
    holdIcons([other, still, script])()
    expect([other, still, script].map((a) => a.playState)).toEqual(['running', 'paused', 'running'])
  })

  it('does not start one whose icon has gone', () => {
    const a = motion()
    const release = holdIcons([a])
    a.effect.target.isConnected = false
    release()
    expect(a.playState).toBe('paused')
  })
})

describe('iconHolder', () => {
  it('can be told the same thing twice', () => {
    const a = motion()
    const show = iconHolder({ getAnimations: () => [a] })
    show(false); show(false)
    expect(a.playState).toBe('paused')
    show(true); show(true)
    expect([a.playState, a.startTime]).toEqual(['running', 100])
  })

  it('takes in an icon that came later', () => {
    const anims = [motion()]
    const show = iconHolder({ getAnimations: () => anims })
    show(false)
    anims.push(motion())
    show(false)
    expect(anims.map((a) => a.playState)).toEqual(['paused', 'paused'])
    show(true)
    expect(anims.map((a) => a.playState)).toEqual(['running', 'running'])
  })
})
