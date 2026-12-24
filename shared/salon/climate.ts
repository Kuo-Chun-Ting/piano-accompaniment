export interface Place { latitude: number; longitude: number }
export interface Forecast {
  cloud_cover?: number
  wind_speed_10m?: number
  wind_direction_10m?: number
  wind_gusts_10m?: number
  weather_code?: number
  precipitation?: number
}

const rad = Math.PI / 180
const clamp = (value: number) => Math.min(1, Math.max(0, value))

// Approximate solar direction in local east, up and south coordinates.
export function sunPosition(time: Date, placeLat: number, placeLon: number) {
  const day = (time.getTime() - Date.UTC(time.getUTCFullYear(), 0, 0)) / 86400000
  const declination = 23.44 * rad * Math.sin((day - 81) * 2 * Math.PI / 365.25)
  const hour = ((day % 1 - .5) * 360 + placeLon) * rad
  const latitude = placeLat * rad
  const across = Math.cos(declination) * Math.cos(hour)
  return {
    height: Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * across,
    east: -Math.cos(declination) * Math.sin(hour),
    south: Math.sin(latitude) * across - Math.cos(latitude) * Math.sin(declination),
  }
}

export function outside(time: Date, place: Place, weather: Forecast) {
  const sun = sunPosition(time, place.latitude, place.longitude)
  const code = weather.weather_code ?? 0
  const cloudy = clamp((weather.cloud_cover ?? 0) / 100)
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86
  const wet = clamp((weather.precipitation ?? 0) / 4 + (code >= 51 ? .18 : 0))
  const fog = code === 45 || code === 48
  const direct = clamp(sun.south * .78 + sun.east * .62) * clamp(sun.height * 8) * (1 - cloudy) ** 2
  return {
    day: clamp((sun.height + .11) * 2) * (1 - cloudy * .42),
    direct: fog ? 0 : direct, height: sun.height, east: sun.east,
    cloud: cloudy, rain: snow ? 0 : wet, snow: snow ? wet : 0, fog,
    speed: weather.wind_speed_10m ?? 8, gust: weather.wind_gusts_10m ?? 14,
    direction: weather.wind_direction_10m ?? 160,
  }
}

export type Sky = ReturnType<typeof outside>
export function localSky(date: Date, place?: Place): Sky {
  const local = place ?? {latitude: 26, longitude: -date.getTimezoneOffset() / 4}
  return outside(date, local, { cloud_cover: 24 + 19 * Math.sin(date.getTime() / 3600000) })
}

export function breeze(sky: Sky, opening: number, seconds: number): number {
  const facing = .27 + .73 * Math.max(0, Math.cos((sky.direction - 142) * rad))
  const burst = Math.max(0, Math.sin(seconds * .42) * Math.cos(seconds * .17)) ** 2
  const speed = sky.speed + burst * Math.max(0, sky.gust - sky.speed)
  return clamp(opening) * clamp(speed * facing / 30) * (.62 + .38 * Math.cos(seconds * .74 + Math.sin(seconds * .37)))
}
