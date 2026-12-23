import React from 'react'
import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'
import { LocalTime } from './local-time'

it('renders fixed UTC text on the server so hydration matches in every time zone', () => {
  expect(renderToString(<LocalTime value="2026-12-23T23:30:00Z" dateOnly />)).toContain('>12/23/2026<')
})
