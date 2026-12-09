import { createError } from 'h3'
import { ofetch, type $Fetch } from 'ofetch'

import { DRIVE_PATH, DRIVE_REF, driveId, type DriveMedia } from '../../templates/_shared/drive'

/** What MDrive's `/api/service/media/:id` answers for a released media */
export type DriveItem = Omit<DriveMedia, 'title' | 'alt'> & { title?: string | null; alt?: string | null; duration?: number | null }
/** What `/api/service/media/:id/preview` adds: any media, with a signed, expiring URL for the editor only */
export type DrivePreviewItem = DriveItem & { released: boolean; previewUrl: string }

export interface DriveConfig {
  url: string
  apiKey: string
}

/** The one shared client of MDrive's service routes: the read-only key travels only on this instance, never on a media request */
let shared: { key: string; client: $Fetch } | undefined

export function createDriveClient({ url, apiKey }: DriveConfig): $Fetch {
  return ofetch.create({ baseURL: url.replace(/\/$/, ''), headers: { 'x-api-key': apiKey }, timeout: 10_000, retry: 1, retryDelay: 250 })
}

export function driveClient(config: DriveConfig = useRuntimeConfig().mwap.private as unknown as DriveConfig): $Fetch {
  if (!config.url || !config.apiKey)
    throw createError({
      statusCode: 503,
      statusMessage: 'Service Unavailable',
      message: 'MDrive is not configured: media references cannot be resolved.',
      data: { errors: [{ field: 'data', message: 'MDrive is not configured on this server.', code: 'drive_not_configured' }] },
    })
  const key = `${config.url}|${config.apiKey}`
  if (shared?.key !== key) shared = { key, client: createDriveClient(config) }
  return shared.client
}

const notFound = (error: unknown) => (error as { statusCode?: number; status?: number })?.statusCode === 404 || (error as { status?: number })?.status === 404

function unreachable(error: unknown): never {
  console.error('[drive-media] MDrive request failed', error)
  throw createError({ statusCode: 502, statusMessage: 'Bad Gateway', message: 'MDrive could not be reached to check the media of this site.' })
}

/** A released media, or null when it is not released (MDrive answers 404 for both that and an unknown id) */
export async function fetchReleasedMedia(id: string): Promise<DriveItem | null> {
  try {
    return await driveClient()<DriveItem>(`/api/service/media/${id}`)
  } catch (error) {
    if (notFound(error)) return null
    return unreachable(error)
  }
}

/** Any media with a signed URL, for the editor preview; null when it does not exist */
export async function fetchPreviewMedia(id: string): Promise<DrivePreviewItem | null> {
  try {
    return await driveClient()<DrivePreviewItem>(`/api/service/media/${id}/preview`)
  } catch (error) {
    if (notFound(error)) return null
    return unreachable(error)
  }
}

// --- References in site data

export interface DriveRef {
  /** Where the reference is, e.g. `data.photos.0.imageUrl` */
  field: string
  /** The media id for `drive:<id>`, or the media's stored path for a stable path */
  id?: string
  path?: string
}

/** Every `drive:<id>` and `/media/<kind>/<slug>` string in site data */
export function findDriveRefs(value: unknown, field = 'data'): DriveRef[] {
  if (typeof value === 'string') {
    const ref = DRIVE_REF.exec(value)
    if (ref) return [{ field, id: driveId(ref[1]!) }]
    return DRIVE_PATH.test(value) ? [{ field, path: value }] : []
  }
  if (Array.isArray(value)) return value.flatMap((item, index) => findDriveRefs(item, `${field}.${index}`))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => findDriveRefs(item, `${field}.${key}`))
  return []
}

/** `value` with every reference replaced by `replace(ref)`; a reference it returns undefined for stays as it was */
function mapDriveRefs<T>(value: T, replace: (ref: { id?: string; path?: string }) => string | undefined): T {
  if (typeof value === 'string') {
    const ref = DRIVE_REF.exec(value)
    const found = ref ? { id: driveId(ref[1]!) } : DRIVE_PATH.test(value) ? { path: value } : undefined
    return (found ? (replace(found) ?? value) : value) as T
  }
  if (Array.isArray(value)) return value.map((item) => mapDriveRefs(item, replace)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapDriveRefs(item, replace)])) as T
  return value
}

type Existing = Record<string, DriveMedia> | undefined
const idOfPath = (existing: Existing, path: string) => Object.values(existing ?? {}).find((item) => item.path === path)?.id

const toStored = (item: DriveItem): DriveMedia => ({
  id: driveId(item.id),
  slug: item.slug,
  kind: item.kind,
  path: item.path,
  mime: item.mime,
  width: item.width ?? null,
  height: item.height ?? null,
  title: item.title ?? null,
  alt: item.alt ?? null,
  updatedAt: item.updatedAt,
})

/** One entry per media id: every field that uses it, and what is wrong with it (none when it is fine) */
function groupByMedia(refs: DriveRef[], existing: Existing) {
  const groups = new Map<string, { id?: string; label: string; fields: string[] }>()
  for (const ref of refs) {
    const id = ref.id ?? (ref.path ? idOfPath(existing, ref.path) : undefined)
    const key = id ?? `path:${ref.path}`
    const group = groups.get(key) ?? { id, label: id ?? ref.path ?? '', fields: [] }
    group.fields.push(ref.field)
    groups.set(key, group)
  }
  return groups
}

function gateError(problems: { field: string; message: string; code: string }[], summary: string) {
  return createError({ statusCode: 409, statusMessage: 'Conflict', message: summary, data: { errors: problems } })
}

type Lookup<T> = (id: string) => Promise<T | null>

/**
 * The publish gate. Resolves every media reference of a site that is about to be saved (and so served) to its stable path, and
 * refuses the save, listing every reference, when a media is not released (or does not exist). A site never keeps a signed URL.
 * Returns the data to store and the `media` map that describes what it references.
 */
export async function resolveForPublish<T>(data: T, existing: Existing, lookup: Lookup<DriveItem> = fetchReleasedMedia): Promise<{ data: T; media: Record<string, DriveMedia> }> {
  const refs = findDriveRefs(data)
  if (refs.length === 0) return { data, media: {} }

  const groups = groupByMedia(refs, existing)
  const ids = [...new Set([...groups.values()].flatMap((group) => (group.id ? [group.id] : [])))]
  const found = new Map(await Promise.all(ids.map(async (id) => [id, await lookup(id)] as const)))

  const problems = [...groups.values()].flatMap((group) => {
    const item = group.id ? found.get(group.id) : undefined
    if (item) return []
    const message = group.id
      ? `Media ${group.id} is not released (or does not exist in MDrive). Release it before publishing.`
      : `${group.label} is not a media this site references. Pick the media again.`
    return group.fields.map((field) => ({ field, message, code: group.id ? 'media_not_released' : 'media_unknown' }))
  })
  if (problems.length > 0) {
    const names = [...new Set(problems.map((problem) => problem.message))]
    throw gateError(problems, `Cannot publish: ${names.length} media ${names.length === 1 ? 'is' : 'are'} not released. ${names.join(' ')}`)
  }

  const media = Object.fromEntries([...found.values()].map((item) => [driveId(item!.id), toStored(item!)]))
  const stored = mapDriveRefs(data, ({ id, path }) => {
    const resolved = id ? media[id] : media[idOfPath(existing, path!) ?? '']
    return resolved?.path
  })
  return { data: stored, media }
}

/**
 * The editor preview. References resolve to signed, expiring URLs, so unreleased media shows. The result is for one rendering
 * and is never saved. A reference MDrive does not know stays as written.
 */
export async function resolveForPreview<T>(data: T, existing: Existing, lookup: Lookup<DrivePreviewItem> = fetchPreviewMedia): Promise<{ data: T; media: Record<string, DriveMedia> }> {
  const refs = findDriveRefs(data)
  if (refs.length === 0) return { data, media: {} }

  const ids = [...new Set([...groupByMedia(refs, existing).values()].flatMap((group) => (group.id ? [group.id] : [])))]
  const found = new Map((await Promise.all(ids.map(async (id) => [id, await lookup(id)] as const))).flatMap(([id, item]) => (item ? [[id, item] as const] : [])))

  const media = Object.fromEntries([...found].map(([id, item]) => [id, toStored(item)]))
  const preview = mapDriveRefs(data, ({ id, path }) => found.get(id ?? idOfPath(existing, path!) ?? '')?.previewUrl)
  return { data: preview, media }
}
