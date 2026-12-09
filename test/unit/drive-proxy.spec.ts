// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { IMMUTABLE, isDriveKind, isDriveSlug, proxyAnswer, upstreamRequest } from '../../server/utils/drive-proxy'

const upstream = (status: number, headers: Record<string, string> = {}) => ({ status, headers: new Headers(headers), body: new ReadableStream<Uint8Array>() })

describe('proxy answer', () => {
  it('passes content-type and etag through and makes the media immutable', () => {
    const answer = proxyAnswer(upstream(200, { 'content-type': 'image/avif', etag: '"abc"', 'cache-control': 'private, no-store', 'set-cookie': 'a=b', location: 'https://cdn.test/x' }))

    expect(answer.status).toBe(200)
    expect(answer.headers).toEqual({ 'content-type': 'image/avif', etag: '"abc"', 'cache-control': 'public, max-age=31536000, immutable' })
    expect(answer.headers['cache-control']).toBe(IMMUTABLE)
    expect(answer.body).not.toBeNull()
  })

  it('keeps ranges for video', () => {
    expect(proxyAnswer(upstream(206, { 'content-type': 'video/mp4', 'content-range': 'bytes 0-9/100', 'accept-ranges': 'bytes' })).headers).toMatchObject({
      'content-range': 'bytes 0-9/100',
      'accept-ranges': 'bytes',
    })
  })

  it('answers 304 with the cache headers and no body', () => {
    const answer = proxyAnswer(upstream(304, { etag: '"abc"' }))
    expect(answer).toMatchObject({ status: 304, body: null, headers: { etag: '"abc"', 'cache-control': IMMUTABLE } })
  })

  it('is a 404 when the media is not released any more or unknown', () => {
    for (const status of [403, 404, 410]) expect(proxyAnswer(upstream(status))).toMatchObject({ status: 404, body: null })
  })

  it('never passes on a redirect or an upstream failure', () => {
    expect(proxyAnswer(upstream(302, { location: 'https://cdn.test/x' })).status).toBe(502)
    expect(proxyAnswer(upstream(500)).status).toBe(502)
  })
})

describe('upstream request', () => {
  it('asks for the stable path only, with no query and no key', () => {
    const request = upstreamRequest('https://drive.test/', 'image', 'harbour', new Headers({ 'if-none-match': '"abc"', range: 'bytes=0-9', cookie: 'a=b', 'x-api-key': 'secret', authorization: 'x' }))

    expect(request.url).toBe('https://drive.test/media/image/harbour')
    expect(request.headers).toEqual({ 'if-none-match': '"abc"', range: 'bytes=0-9' })
  })

  it('accepts only known kinds and plain slugs', () => {
    expect(isDriveKind('image') && isDriveKind('video')).toBe(true)
    expect(isDriveKind('audio')).toBe(false)
    expect(isDriveSlug('harbour-01')).toBe(true)
    for (const bad of ['../etc', 'a/b', 'a?b', '', '-x', 'a b']) expect(isDriveSlug(bad)).toBe(false)
  })
})
