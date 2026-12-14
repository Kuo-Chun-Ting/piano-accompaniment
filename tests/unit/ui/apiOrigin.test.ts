import { expect, test } from 'vitest'
import { apiOrigin } from '../../../shared/ui/apiOrigin'

test.each(['https://api.example.org', 'https://api.example.org/'])('test_apiOrigin_when_https_%s_then_normalizes_origin', value => {
  // Act & Assert
  expect(apiOrigin(value)).toBe('https://api.example.org')
})

test.each(['', 'http://api.example.org', 'https://example.org/api', 'https://a:b@example.org', 'https://example.org?x=1', '//example.org'])
('test_apiOrigin_when_invalid_%s_then_blocks_static_build', value => {
  // Act & Assert
  expect(() => apiOrigin(value)).toThrow()
})
