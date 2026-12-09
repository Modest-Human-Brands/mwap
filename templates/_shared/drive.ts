import { z } from 'zod'

/**
 * Media of MDrive in site data. A field that takes an image or a video accepts, besides a plain URL:
 * - `drive:<media id>`: what an editor sends (the Notion page id of the media). The service resolves it when the site is saved,
 *   and only released media may be saved. It is never stored.
 * - `/media/<kind>/<slug>`: what is stored, the stable same-origin path (`site.media` describes it).
 */
export const DRIVE_REF = /^drive:([\da-f]{8}-?[\da-f]{4}-?[\da-f]{4}-?[\da-f]{4}-?[\da-f]{12})$/i
export const DRIVE_PATH = /^\/media\/(image|video)\/([a-z\d][\w.-]*)$/i

/** A media id in one spelling: lowercase, no dashes */
export const driveId = (id: string) => id.replaceAll('-', '').toLowerCase()

/** What the service stores about each referenced media; written by the server only */
export const driveMediaSchema = z.strictObject({
  id: z.string(),
  slug: z.string(),
  kind: z.enum(['image', 'video']),
  /** The stable public path, never a signed or expiring URL */
  path: z.string().regex(DRIVE_PATH),
  mime: z.string(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  title: z.string().nullable(),
  alt: z.string().nullable(),
  updatedAt: z.string(),
})

export type DriveMedia = z.infer<typeof driveMediaSchema>

/** A URL, or a reference to a media of MDrive */
export const driveOrUrl = (url: z.ZodType<string>) =>
  z.union([url, z.string().regex(DRIVE_REF, 'Expected "drive:<media id>"'), z.string().regex(DRIVE_PATH, 'Expected a path such as /media/image/<slug>')])
