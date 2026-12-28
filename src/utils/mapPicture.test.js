import { expect, it } from 'vitest'
import { FULL_ROOM, pictureEnd } from './mapPicture'

const page = { width: 400, height: 900 }

it('puts the area in the middle of what the full map keeps clear', () => {
  const box = { x: 150, y: 60, width: 100, height: 90 }
  const { scale, x, y } = pictureEnd(box, 6, page)
  expect(scale).toBe(2) // 4 would be wider than the screen
  expect((box.x + 50) * scale + x).toBe(200)
  expect((box.y + 45) * scale + y).toBe(FULL_ROOM.top + (900 - FULL_ROOM.top - FULL_ROOM.foot) / 2)
})

it('zooms no closer than the full map does', () => {
  expect(pictureEnd({ x: 0, y: 0, width: 2, height: 2 }, 9, page).scale).toBe(2)
})
