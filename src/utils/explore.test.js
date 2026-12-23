import { describe, expect, it } from 'vitest'
import { alertPlace } from './explore'

const geometry = { type: 'Polygon', coordinates: [[[-88.8, 30.3], [-88.4, 30.3], [-88.4, 30.6], [-88.8, 30.6]]] }
const place = (area, state, county = true) =>
  alertPlace({ areas: [area], states: [state], county, geometry, zones: [], office: 'New Orleans LA' })

describe('alertPlace', () => {
  it('says a county is one, so it is not taken for the city of the same name', async () => {
    expect(await place('Jackson, MS', 'MS')).toMatchObject({ name: 'Jackson County', admin1: 'MS' })
    expect(await place('Ascension, LA', 'LA')).toMatchObject({ name: 'Ascension Parish', admin1: 'LA' })
  })

  it('leaves cities and forecast zones as they are', async () => {
    expect((await place('City of Alexandria, VA', 'VA')).name).toBe('City of Alexandria')
    expect((await place('Northern Jackson', 'MS', false)).name).toBe('Northern Jackson')
  })

  it('goes by the state written after the name', async () => {
    expect(await place('Mobile, AL', 'MS')).toMatchObject({ name: 'Mobile County', admin1: 'AL' })
  })
})
