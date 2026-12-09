# MWap

A stateless, template-driven site builder. Pick a template, send a brand and a payload, get a server-rendered website with SEO built in (sitemap, canonical URLs, Schema.org, Open Graph). Built with Nuxt 4 (SSR on Nitro), Tailwind and Bun, and deployed as one Docker image.

## How it works

- A **template** defines a payload schema, a sample payload and the Vue components that render it. Every template is a portfolio, one folder per profession under `templates/portfolio/`: `portfolio-model-contact-sheet`, `portfolio-psychiatrist-editorial`, `portfolio-developer-signal` and `portfolio-photographer-microverse` (the older ids `contact-sheet`, `psychiatrist-editorial` and `developer-signal` still resolve). Missing payload fields are filled from the template's `sample`, a complete payload that `GET /api/site/template/:id` also returns for prefilling an editor.
- A **site** is `{ slug, orgId, templateId, brand, data, domains, updatedAt }`. The brand (name, logo, favicon, font, five colors) is shared by every template.
- Sites are served at `/<slug>` and the pages of their template (for example `/<slug>/projects`, `/<slug>/about`, `/<slug>/photo/<item>`), or at the root of a custom domain. A page the site does not have answers 404 with the template's own error page.
- Every site belongs to one **organization**, stored as its `Id` slug (`orgId`); callers name it by its Notion page ID in `x-org-id`; one organization can own many sites. Slugs are unique across all organizations, reads are public, and a site without an organization belongs to `default`.
- The zod schemas in `shared/utils` are the runtime source of truth.

### Where sites come from

In order of precedence:

1. Sites saved through the API (`POST`/`PUT`), stored as JSON files in `NUXT_MWAP_PRIVATE_SITES_DIR`.
2. Published rows of a Notion database (read-only, cached for 60 seconds).
3. The built-in example site `northlight-studio`.

### Templates

Each template folder holds `schema.ts` (zod), `sample.ts`, `component.vue`, its `sections/` and, optionally, its own API routes under `api/site/[slug]/`, which Nitro picks up through `scanDirs` (see `nuxt.config.ts`). The server never imports `.vue` files; `templates/components.ts` maps template ids to components for the renderer.

| Template                            | Pages                                                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `portfolio-model-contact-sheet`     | home                                                                                                                               |
| `portfolio-psychiatrist-editorial`  | home                                                                                                                               |
| `portfolio-developer-signal`        | home and a page per project                                                                                                        |
| `portfolio-photographer-microverse` | home, about, projects, live, episodes, blogs, terms, privacy, cancellation, license, and a page per photo, video, episode and post |

The Microverse template renders its hero lens and caustics with WebGL (TresJS) and falls back to CSS with reduced motion or without WebGL. Its media are URLs only. Thumbnails of the template picker are static PNGs in `public/templates/` (tracked in Git LFS); regenerate them against a production server with `bun run thumbnails [template id]`.

### Notion database

One row per site, with these properties: `Slug` (title), `Template` (select), `Domains` (multi-select, or comma-separated text), `Organization` (relation to a page in your workspace; the page title, slugified, is the `orgId`, and a row without one is `default`) and `Published` (checkbox). The brand and payload are JSON in the code block(s) of the row's page:

```json
{
  "brand": {
    "name": "...",
    "logoUrl": "...",
    "faviconUrl": "...",
    "fontFamily": "Oxanium",
    "colors": { "primary": "#fb3737", "secondary": "#262626", "accent": "#f24067", "background": "#171717", "text": "#f8fafc" }
  },
  "data": { "pages": { "home": { "title": "..." } } }
}
```

Rows that fail validation are skipped and logged. If Notion is unreachable the last good copy is served; with nothing cached, reads of Notion sites answer 503.

### Custom domains

A site can list `domains` (lowercase apex hostnames). A request whose `Host` matches one is served at the domain root (`/projects` instead of `/<slug>/projects`). `www.<domain>` and `/<slug>/...` redirect (301) to the clean URL, and `/sitemap.xml` lists only that site. Any other host keeps the `/<slug>` routes. Your reverse proxy must pass `x-forwarded-host` and `x-forwarded-proto`, and overwrite them if the client sent its own.

### Media from MDrive

An `image()` or `video()` field takes a plain URL, or a reference to a media of MDrive: `drive:<media id>` (the Notion page id of the media). MWap reads MDrive server to server with its own read-only key (`NUXT_MWAP_PRIVATE_DRIVE_URL`, `NUXT_MWAP_PRIVATE_DRIVE_API_KEY`, which is `NITRO_MDRIVE_PRIVATE_WAP_API_KEY` on MDrive); the key never reaches site data or the browser, and nothing is copied into MWap.

- **Publish gate.** `POST /api/site` and `PUT /api/site/:slug` resolve every reference. Only released media (status Release) may be saved: otherwise the answer is `409` with one `data.errors[{ field, message, code: "media_not_released" }]` per field that uses an unreleased or unknown media. A saved site stores the stable path `/media/<kind>/<slug>` (never a signed or expiring URL) and `site.media`, keyed by media id: path, mime, width, height, title and alt. `site.media` is written by the server only.
- **Same-origin delivery.** `GET /media/<kind>/<slug>` on the site's own domain is fetched from MDrive by the server, which follows MDrive's redirect to the CDN itself: the visitor and crawlers get one `200` with `content-type` and `etag` passed through and `cache-control: public, max-age=31536000, immutable`; ranges work for video. The query string is ignored and the key is never sent. When a media is no longer released the route answers `404` and the template shows a placeholder instead of a broken image.
- **Editor preview.** `POST /api/site/template/preview` resolves references to signed, expiring MDrive URLs, so unreleased media shows. The preview is never saved, and its answers carry `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.
- **SEO.** Rendered images carry `width`, `height` and `alt` from `site.media`, and the sitemaps (`/api/__sitemap__/urls` and a custom domain's `/sitemap.xml`) list each page's images.

## API

The contract lives in the Postman collection `postman/collections/MWap RESTful API` (requests, examples and assertions).

| Method | Path                                           | Notes                                                           |
| ------ | ---------------------------------------------- | --------------------------------------------------------------- |
| GET    | `/api/health`                                  | liveness                                                        |
| GET    | `/api/site/template`, `/api/site/template/:id` | template catalog, schema and placeholders                       |
| POST   | `/api/site/template/preview`                   | validate a payload and get rendered HTML (noindex, never saved) |
| GET    | `/api/site`, `/api/site/:slug`                 | list (paginated, optional `?org=` filter) and read              |
| POST   | `/api/site`                                    | create, needs `x-api-key`, `x-org-id` and `x-user-id`           |
| PUT    | `/api/site/:slug`                              | replace, needs `x-api-key`, `x-org-id` and `x-user-id`          |
| DELETE | `/api/site/:slug`                              | delete (204), needs `x-api-key`, `x-org-id` and `x-user-id`     |
| GET    | `/api/site/:slug/manifest`                     | web app manifest generated from the brand                       |
| GET    | `/api/site/template/preview/:token`            | HTML of a preview created by the `POST` above                   |
| GET    | `/media/:kind/:slug`                           | released MDrive media on the site's own domain (proxy)          |
| GET    | `/api/fonts`                                   | curated Google Fonts catalog                                    |
| GET    | `/api/access`                                  | checks `x-api-key`, `x-org-id` and `x-user-id`; changes nothing |

Templates add their own reads under `/api/site/:slug/...`, for example `photos`, `videos`, `packages`, `episodes`, `blogs`, `live` and `team` for Microverse and `projects`, `experience`, `certificates`, `hackathons` and `open-source` for Signal, and a `POST .../contact` (and `.../newsletter` for developer templates) that relays a form to the site's `bookingEndpoint`. These answer 404 for a site that uses another template.

**Authentication.** Writes, previews, the site list, a read that sends a key and `GET /api/access` need `x-api-key`, `x-org-id` (the organization's **Notion page ID**) and `x-user-id` (the **Notion page ID of the caller's Organization Member row**, not the User page), checked in order: key (401, or 503 when the server has none), IDs present and Notion page IDs with dashes optional (400 `required` / `invalid_format`), the organization exists (404 `organization_not_found`), the member is in its `Organization Members` with Status Verified or Active (403 `not_a_member`). Errors name the header in `data.errors[{ field, message, code }]`. Organizations and members are read from Notion and kept for 30 seconds. `GET /api/access` returns `{ organization: { id, slug }, member: { id, userId, name, role }, role, sites }`, the same as every service plus the site count. New sites record the member as `createdBy`; sites saved before that recorded the User page the member links to, and its owner is still recognised.

Validation failures answer 400 with `data.errors[{ field, message, code }]`. Replacing a site that belongs to another organization answers 404, like an unknown slug, so slugs of other organizations are not revealed.

## Configuration

| Variable                          | Purpose                                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `NUXT_MWAP_PUBLIC_SITE_URL`       | public URL of the service (canonical URLs, sitemap)                                                                               |
| `NUXT_MWAP_PRIVATE_API_KEY`       | key for write endpoints; unset means every write is 401                                                                           |
| `NUXT_MWAP_PRIVATE_DRIVE_URL`     | base URL of MDrive; without it `drive:<id>` references are refused (503) and `/media/**` is 404                                   |
| `NUXT_MWAP_PRIVATE_DRIVE_API_KEY` | MWap's read-only key on MDrive (`NITRO_MDRIVE_PRIVATE_WAP_API_KEY` there); sent only to `/api/service/**`                         |
| `NUXT_MWAP_PRIVATE_SITES_DIR`     | where saved sites are stored, default `./data/sites`                                                                              |
| `NOTION_API_KEY`, `NOTION_DB_ID`  | enable Notion (integration token, and the JSON map of database ids shared by every service; MWap reads `organization` and `site`) |

See `.env.example`.

## Run

```bash
bun install
bun run dev
```

Production build (Node 22.11+ or 24 is required for `nuxt build`):

```bash
bun run build
node .output/server/index.mjs
```

Docker (the sites volume must be kept between runs):

```bash
docker build -t mwap .
docker run -p 3000:3000 -v mwap-data:/app/data -e NUXT_MWAP_PRIVATE_API_KEY=changeme -e NUXT_MWAP_PUBLIC_SITE_URL=http://localhost:3000 mwap
```

## Test the API

With the service running on `localhost:3000`:

```bash
postman collection lint "postman/collections/MWap RESTful API"
postman collection run "postman/collections/MWap RESTful API" -e postman/environments/Local.environment.yaml --env-var apiKey=changeme
```

The run creates its own test sites and deletes them at the end, but use a throwaway `NUXT_MWAP_PRIVATE_SITES_DIR` anyway: the sitemap is cached for 10 minutes, so run it against a freshly started server.

## License

MIT
