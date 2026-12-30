/**
 * Host half of dsh-release-notes.
 *
 * One same-origin GET route serves the official release-note document as
 * allowlisted JSON. The upstream Atom feed is fetched and cached in-process;
 * the browser never sees raw upstream HTML.
 */
import {
  FEED_URL, RELEASES_URL, createReleaseNotesService, loadAtomFeed, parseAtomFeed,
} from './release-notes.js'

export const name = 'dsh-release-notes'
export const inject = ['webServer']

export const ROUTE_PATH = '/api/dsh-release-notes/release'

export { FEED_URL, RELEASES_URL, loadAtomFeed, parseAtomFeed }

function sendJson(req, res, status, body, extraHeaders = {}) {
  if (res.writableEnded || res.destroyed) return
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(payload),
    ...extraHeaders,
  })
  res.end(req.method === 'HEAD' ? undefined : payload)
}

/**
 * Create the HTTP handler over an injectable service (also useful in tests).
 * @param service - object exposing getRelease(version).
 * @param logger - optional Host logger for diagnostics.
 */
export function createReleaseNotesHandler(service, logger) {
  return async function releaseNotesHandler(req, res) {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(req, res, 405, { ok: false, error: { code: 'method-not-allowed' } }, { allow: 'GET, HEAD' })
        return
      }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const rawVersion = url.searchParams.get('version')
      const version = rawVersion === null ? undefined : rawVersion.trim().slice(0, 120)
      const result = await service.getRelease(version)
      if (result.ok === true) sendJson(req, res, 200, result)
      else sendJson(req, res, 404, { ok: false, error: result.error })
    } catch (error) {
      logger?.warn?.('[dsh-release-notes] release lookup failed: '
        + (error instanceof Error ? error.message : String(error)))
      sendJson(req, res, 502, { ok: false, error: { code: 'upstream-unavailable' } })
    }
  }
}

export function apply(ctx) {
  const service = createReleaseNotesService()
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      handler: createReleaseNotesHandler(service, ctx.logger),
    }),
    'dsh-release-notes: official release notes route',
  )
}
