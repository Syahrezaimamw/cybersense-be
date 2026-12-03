import { ApiError } from './ApiError.js'

export function normalizeUrl(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048) {
    throw new ApiError(400, 'Enter a URL with a maximum length of 2048 characters.')
  }

  const original = input.trim()
  const scheme = original.match(/^([a-z][a-z0-9+.-]*):\/\//i)
  if (scheme && !['http', 'https'].includes(scheme[1].toLowerCase())) {
    throw new ApiError(400, 'Only HTTP and HTTPS URLs are allowed.')
  }

  let parsed
  try {
    parsed = new URL(scheme ? original : `https://${original}`)
  } catch {
    throw new ApiError(400, 'Invalid URL.')
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new ApiError(400, 'Only HTTP and HTTPS URLs are allowed.')
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new ApiError(400, 'Enter a valid URL without embedded credentials.')
  }
  if (parsed.href.length > 2048) {
    throw new ApiError(400, 'The normalized URL must not exceed 2048 characters.')
  }

  return { original, normalizedUrl: parsed.href }
}
