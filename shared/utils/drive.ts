// Shared by the app and the server: how MDrive media is written in site data
export { DRIVE_PATH, DRIVE_REF, driveId, driveMediaSchema, type DriveMedia } from '../../templates/_shared/drive'

/** The media of `src` (a stable path, or any URL ending in `/media/<kind>/[args/]<slug>`), looked up by slug */
export function driveMediaFor(media: Record<string, import('../../templates/_shared/drive').DriveMedia> | undefined, src: string | undefined) {
  if (!media || !src) return undefined
  if (!URL.canParse(src, 'https://site.invalid')) return undefined
  const { pathname } = new URL(src, 'https://site.invalid')
  const match = /^\/media\/(image|video)\/(?:[^/]+\/)?([^/]+)$/.exec(pathname)
  if (!match) return undefined
  return Object.values(media).find((item) => item.kind === match[1] && item.slug === match[2])
}
