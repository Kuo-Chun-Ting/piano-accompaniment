import { expect, test } from 'vitest'
import { sunPosition, breeze, outside, localSky } from '../../shared/salon/climate'

test('test_sunPosition_when_time_changes_then_shadows_follow_sun_above_horizon', () => {
  // Arrange
  const at = (hour: number) => sunPosition(new Date(Date.UTC(2026, 2, 20, hour)), 25, 120)
  // Act
  const morning = at(0), noon = at(4), evening = at(8)
  // Assert
  expect(noon.height).toBeGreaterThan(morning.height)
  expect(morning.east).toBeGreaterThan(0)
  expect(evening.east).toBeLessThan(0)
  expect(at(16).height).toBeLessThan(0)
})
test('test_breeze_when_opening_changes_then_flow_is_bounded_and_stops_when_closed', () => {
  // Arrange
  const weather = {...localSky(new Date()), speed: 23, gust: 40, direction: 180}
  // Act
  const flow = (opening: number) => breeze(weather, opening, 3)
  // Assert
  expect(flow(0)).toBe(0)
  expect(flow(.3)).toBeLessThan(flow(1))
  expect(flow(1)).toBeLessThanOrEqual(1)
})
test('test_outside_when_raining_then_daylight_dims_and_glass_gets_wet', () => {
  // Arrange
  const date = new Date('2026-03-20T04:00:00Z')
  const place = {latitude: 25, longitude: 120}
  // Act
  const sky = outside(date, place, {cloud_cover: 100, weather_code: 63, precipitation: 4})
  // Assert
  expect(sky.rain).toBeGreaterThan(0)
  expect(sky.direct).toBe(0)
  expect(sky.day).toBeLessThan(outside(date, place, {cloud_cover: 0}).day)
})
