import { inject } from 'vue'
import type { DriveMedia } from './drive'
import { driveMediaFor } from '../../shared/utils/drive'

/** A neutral frame shown instead of a media that MDrive no longer serves (released media that was taken back) */
const PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3" viewBox="0 0 4 3"><rect width="4" height="3" fill="#8884"/></svg>')

/**
 * Attributes for an `<img>` of a site: `width`, `height` and `alt` of an MDrive image (so the browser reserves its space and
 * crawlers read its description), and a placeholder when the media is no longer served. Other URLs get only `fallbackAlt`.
 * Use as `<img v-bind="driveImage(src, alt)" />`.
 */
export function useDriveMedia() {
  const media = inject<Record<string, DriveMedia> | undefined>('driveMedia', undefined)

  return {
    driveImage(src: string | undefined, fallbackAlt = '') {
      const item = driveMediaFor(media, src)
      return {
        src,
        alt: item?.alt || fallbackAlt,
        ...(item?.width && item?.height ? { width: item.width, height: item.height } : {}),
        onError: (event: Event) => {
          const img = event.target as HTMLImageElement
          if (img.src !== PLACEHOLDER && item) img.src = PLACEHOLDER
        },
      }
    },
  }
}
