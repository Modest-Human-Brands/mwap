import type { H3Event } from 'h3'

const WINDOW_MS = 60_000
const PER_VISITOR = 5
const PER_SITE = 30

// Times of the relayed messages of the last minute. In memory, like the sites: the service runs on one node
const sent = new Map<string, number[]>()

// The last X-Forwarded-For entry is the one the proxy in front of the service added; earlier ones are the client's to invent.
// The Bun server does not pass the socket address on, so without a proxy only the limit of the site applies
const visitorOf = (event: H3Event) => getHeader(event, 'x-forwarded-for')?.split(',').at(-1)?.trim() || event.node.req.socket?.remoteAddress

/** Counts one relay of a site; 429 with Retry-After when the visitor or the site has used up the minute */
export function limitRelay(event: H3Event, slug: string) {
  const now = Date.now()
  for (const [key, times] of sent) if (times.at(-1)! <= now - WINDOW_MS) sent.delete(key)

  const visitor = visitorOf(event)
  const limits: [string, number][] = [[slug, PER_SITE], ...(visitor ? [[`${slug} ${visitor}`, PER_VISITOR] as [string, number]] : [])]
  const buckets = limits.map(([key, max]) => ({ key, max, times: (sent.get(key) ?? []).filter((time) => time > now - WINDOW_MS) }))

  const full = buckets.filter(({ times, max }) => times.length >= max)
  if (full.length) {
    const wait = Math.max(...full.map(({ times }) => times[0]! + WINDOW_MS - now))
    setHeader(event, 'Retry-After', Math.max(1, Math.ceil(wait / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too Many Requests', message: 'Too many messages; try again shortly' })
  }

  for (const { key, times } of buckets) sent.set(key, [...times, now])
}
