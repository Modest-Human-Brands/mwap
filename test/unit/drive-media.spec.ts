// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { findDriveRefs, resolveForPreview, resolveForPublish, type DriveItem, type DrivePreviewItem } from '../../server/utils/drive-media'
import { driveMediaSchema } from '../../templates/_shared/drive'
import { image, video, webUrl } from '../../templates/_shared/schema'
import { driveMediaFor } from '../../shared/utils/drive'
import { sitePageImages } from '../../server/utils/site-images'

const ID_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const ID_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const ID_C = 'cccccccc-cccc-cccc-cccc-cccccccccccc'

const item = (id: string, slug: string, kind: 'image' | 'video' = 'image'): DriveItem => ({
  id: id.replaceAll('-', ''),
  slug,
  kind,
  path: `/media/${kind}/${slug}`,
  mime: kind === 'image' ? 'image/jpeg' : 'video/mp4',
  width: 1620,
  height: 1080,
  title: slug,
  alt: `Alt of ${slug}`,
  updatedAt: '2026-02-01T00:00:00.000Z',
})

const released = new Map([[ID_A.replaceAll('-', ''), item(ID_A, 'harbour')]])
const lookup = vi.fn(async (id: string) => released.get(id) ?? null)

const data = () => ({ photos: [{ imageUrl: `drive:${ID_A}`, title: 'x' }, { imageUrl: 'https://example.com/a.jpg' }], hero: { posterUrl: `drive:${ID_B}`, videoUrl: `drive:${ID_C}` } })

describe('schema', () => {
  it('accepts a URL, a drive reference and a stable path, and nothing else', () => {
    for (const schema of [image(), video()]) {
      expect(schema.safeParse('https://example.com/a.jpg').success).toBe(true)
      expect(schema.safeParse(`drive:${ID_A}`).success).toBe(true)
      expect(schema.safeParse('/media/image/harbour').success).toBe(true)
      expect(schema.safeParse('/media/image/harbour?exp=1&sig=x').success).toBe(false)
      expect(schema.safeParse('javascript:alert(1)').success).toBe(false)
      expect(schema.safeParse('drive:not-an-id').success).toBe(false)
    }
    expect(webUrl().safeParse(`drive:${ID_A}`).success).toBe(false)
  })

  it('keeps the editor widget in the JSON Schema', () => {
    expect(JSON.stringify(z.toJSONSchema(image(), { unrepresentable: 'any' }))).toContain('"widget":"image"')
  })

  it('has a stored media entry that never allows a signed URL', () => {
    const entry = { ...item(ID_A, 'harbour'), id: ID_A }
    expect(driveMediaSchema.safeParse(entry).success).toBe(true)
    expect(driveMediaSchema.safeParse({ ...entry, path: '/media/image/harbour?exp=1&sig=x' }).success).toBe(false)
  })
})

describe('findDriveRefs', () => {
  it('lists every reference with where it is', () => {
    expect(findDriveRefs(data()).map((ref) => ref.field)).toEqual(['data.photos.0.imageUrl', 'data.hero.posterUrl', 'data.hero.videoUrl'])
  })
})

describe('publish gate', () => {
  it('blocks publishing and lists every media that is not released', async () => {
    const error = await resolveForPublish(data(), undefined, lookup).catch((e) => e)

    expect(error.statusCode).toBe(409)
    expect(error.data.errors).toEqual([
      expect.objectContaining({ field: 'data.hero.posterUrl', code: 'media_not_released', message: expect.stringContaining(ID_B.replaceAll('-', '')) }),
      expect.objectContaining({ field: 'data.hero.videoUrl', code: 'media_not_released', message: expect.stringContaining(ID_C.replaceAll('-', '')) }),
    ])
    expect(error.message).toContain('2 media are not released')
  })

  it('resolves released media to stable, unsigned paths and describes them', async () => {
    const input = { photos: [{ imageUrl: `drive:${ID_A}` }], link: 'https://example.com' }
    const result = await resolveForPublish(input, undefined, lookup)

    expect(result.data).toEqual({ photos: [{ imageUrl: '/media/image/harbour' }], link: 'https://example.com' })
    expect(Object.values(result.media)).toEqual([expect.objectContaining({ slug: 'harbour', path: '/media/image/harbour', width: 1620, height: 1080, alt: 'Alt of harbour' })])
    expect(JSON.stringify(result)).not.toMatch(/exp=|sig=/)
    expect(JSON.stringify(result)).not.toContain('drive:')
  })

  it('checks a stored path again: media taken back since blocks the next save', async () => {
    const saved = await resolveForPublish({ a: `drive:${ID_A}` }, undefined, lookup)
    released.delete(ID_A.replaceAll('-', ''))
    try {
      await expect(resolveForPublish(saved.data, saved.media, lookup)).rejects.toMatchObject({ statusCode: 409 })
    } finally {
      released.set(ID_A.replaceAll('-', ''), item(ID_A, 'harbour'))
    }
  })

  it('refuses a path that no stored media backs', async () => {
    await expect(resolveForPublish({ a: '/media/image/made-up' }, undefined, lookup)).rejects.toMatchObject({ data: { errors: [expect.objectContaining({ code: 'media_unknown' })] } })
  })

  it('does not call MDrive for data without references', async () => {
    lookup.mockClear()
    expect(await resolveForPublish({ a: 'https://example.com/a.jpg' }, undefined, lookup)).toEqual({ data: { a: 'https://example.com/a.jpg' }, media: {} })
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe('editor preview', () => {
  it('shows unreleased media with its signed URL, and leaves unknown references as written', async () => {
    const preview = async (id: string): Promise<DrivePreviewItem | null> =>
      id === ID_B.replaceAll('-', '') ? { ...item(ID_B, 'draft'), released: false, previewUrl: 'https://drive.test/media/image/s_810x1080/draft?exp=1&sig=x' } : null
    const result = await resolveForPreview({ a: `drive:${ID_B}`, b: `drive:${ID_C}` }, undefined, preview)

    expect(result.data).toEqual({ a: 'https://drive.test/media/image/s_810x1080/draft?exp=1&sig=x', b: `drive:${ID_C}` })
    expect(Object.keys(result.media)).toEqual([ID_B.replaceAll('-', '')])
  })
})

describe('site images', () => {
  const media = { [ID_A]: { ...item(ID_A, 'harbour'), id: ID_A } as never, [ID_B]: { ...item(ID_B, 'reel', 'video'), id: ID_B } as never }
  const site = {
    media,
    data: {
      photos: [{ slug: 'one', imageUrl: '/media/image/harbour' }],
      videos: [{ slug: 'v', posterUrl: '/media/image/harbour', videoUrl: '/media/video/reel' }],
      pages: { home: {}, about: { story: { photoUrl: '/media/image/harbour' } } },
    },
  }

  it('lists the images of a page, never a video', () => {
    expect(sitePageImages(site, 'home')).toEqual([{ loc: '/media/image/harbour', title: 'harbour', caption: 'Alt of harbour' }])
    expect(sitePageImages(site, 'photo/one')).toHaveLength(1)
    expect(sitePageImages(site, 'about')).toHaveLength(1)
    expect(sitePageImages(site, 'video/v')).toHaveLength(1)
    expect(sitePageImages({ data: site.data }, 'home')).toEqual([])
  })

  it('finds the media of an image URL by slug, signed or not', () => {
    expect(driveMediaFor(media, '/media/image/harbour')?.slug).toBe('harbour')
    expect(driveMediaFor(media, 'https://drive.test/media/image/s_810x1080/harbour?exp=1&sig=x')?.slug).toBe('harbour')
    expect(driveMediaFor(media, 'https://example.com/a.jpg')).toBeUndefined()
  })
})
