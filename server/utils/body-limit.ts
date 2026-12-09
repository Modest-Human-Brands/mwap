import type { H3Event } from 'h3'

export const MAX_BODY_BYTES = 10 * 1024 * 1024

/** 413 for a body above the limit; call it before readBody, which then reads the same bytes */
export async function limitBody(event: H3Event) {
  // Measured, not taken from Content-Length: a chunked body has none
  const raw = await readRawBody(event, false)
  if (raw && raw.length > MAX_BODY_BYTES) throw createError({ statusCode: 413, statusMessage: 'Content Too Large', message: `The body is at most ${MAX_BODY_BYTES / 1024 / 1024} MB` })
  // Cache on _requestBody so a subsequent readBody() does not re-read a consumed Web/Bun ReadableStream
  if (raw) (event as { _requestBody?: Buffer })._requestBody = raw
}
