import { ofetch } from 'ofetch'

// A site's media on its own domain: /media/image/<slug>, /media/video/<slug>. See server/utils/drive-proxy.ts
// MDrive's /media is public, so this request carries no key; a plain client, not the one of drive-media.ts.
export default defineEventHandler(async (event) => {
  const method = event.method
  if (method !== 'GET' && method !== 'HEAD') throw createError({ statusCode: 405, statusMessage: 'Method Not Allowed' })

  const kind = getRouterParam(event, 'kind')
  const slug = getRouterParam(event, 'slug')
  if (!isDriveKind(kind) || !isDriveSlug(slug)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const { driveUrl } = useRuntimeConfig(event).mwap.private
  if (!driveUrl) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const request = upstreamRequest(driveUrl, kind, slug, new Headers(event.headers))
  let upstream
  try {
    // redirect: 'follow' (the default) takes MDrive's 302 to the CDN here, on the server
    upstream = await ofetch.raw<ReadableStream<Uint8Array>, 'stream'>(request.url, {
      method,
      headers: request.headers,
      responseType: 'stream',
      ignoreResponseError: true,
      redirect: 'follow',
      timeout: 30_000,
      retry: 0,
    })
  } catch (error) {
    console.error('[drive-proxy] MDrive request failed', error)
    throw createError({ statusCode: 502, statusMessage: 'Bad Gateway' })
  }

  const answer = proxyAnswer({ status: upstream.status, headers: upstream.headers, body: upstream.body ?? null })
  setResponseStatus(event, answer.status)
  for (const [name, value] of Object.entries(answer.headers)) setHeader(event, name, value)
  // A 404 or 304 has no body; an error thrown here would drop the cache headers set above
  return method === 'HEAD' || answer.body === null ? '' : answer.body
})
