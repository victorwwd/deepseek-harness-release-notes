/**
 * Official DSH release notes: feed fetching, Atom decoding, and a small
 * allowlisted HTML-to-JSON conversion. Only text, code and http(s) links
 * survive; the Client never receives unsanitized upstream HTML.
 */

export const FEED_URL = 'https://github.com/deepseek-ai/DeepSeek-Harness/releases.atom'
export const RELEASES_URL = 'https://github.com/deepseek-ai/DeepSeek-Harness/releases'

const MAX_FEED_BYTES = 2 * 1024 * 1024
const FEED_TIMEOUT_MS = 15_000
const NAMED_ENTITIES = Object.freeze({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
})
const INLINE_TAGS = new Set(['a', 'code', 'tt', 'strong', 'b', 'em', 'i'])

/** Decode the XML/HTML character references GitHub emits. Unknown names stay literal. */
export function decodeEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match
      try { return String.fromCodePoint(code) } catch { return match }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match
  })
}

/** Strip the optional DSH tag prefix so feed titles match desktop versions. */
export function normalizeVersion(value) {
  let version = String(value ?? '').trim().toLowerCase()
  if (version.startsWith('dsh-')) version = version.slice(4)
  if (version.startsWith('v')) version = version.slice(1)
  return version
}

function parseAttributes(source) {
  const attrs = {}
  const pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match
  while ((match = pattern.exec(source)) !== null) {
    attrs[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? '')
  }
  return attrs
}

function xmlValue(raw) {
  const value = String(raw ?? '').trim()
  if (value.startsWith('<![CDATA[') && value.endsWith(']]>')) return value.slice(9, -3)
  return decodeEntities(value)
}

function rawElement(xml, tag) {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(xml)
  return match === null ? '' : match[1]
}

function safeExternalUrl(raw) {
  const href = decodeEntities(raw).trim()
  if (!/^https?:\/\//i.test(href)) return undefined
  try {
    const url = new URL(href)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
    if (url.username || url.password) return undefined
    return url.href
  } catch {
    return undefined
  }
}

function flattenText(nodes) {
  let text = ''
  for (const node of nodes) {
    if (node.type === 'text') text += node.text
    else if (node.type === 'code') text += node.text
    else if (node.type === 'link') text += node.text
  }
  return text
}

function cleanInline(nodes) {
  const cleaned = []
  for (const node of nodes) {
    if (node.type === 'text') {
      const text = node.text.replace(/\s+/g, ' ')
      if (text === '') continue
      const previous = cleaned[cleaned.length - 1]
      if (previous?.type === 'text') previous.text += text
      else cleaned.push({ type: 'text', text })
    } else if (node.type === 'code') {
      const text = node.text.replace(/\s+/g, ' ').trim()
      if (text !== '') cleaned.push({ type: 'code', text })
    } else if (node.type === 'link') {
      if (node.text !== '') cleaned.push({ ...node })
    }
  }
  while (cleaned.length > 0 && cleaned[0].type === 'text') {
    cleaned[0].text = cleaned[0].text.replace(/^\s+/, '')
    if (cleaned[0].text !== '') break
    cleaned.shift()
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1].type === 'text') {
    const last = cleaned[cleaned.length - 1]
    last.text = last.text.replace(/\s+$/, '')
    if (last.text !== '') break
    cleaned.pop()
  }
  return cleaned
}

function inlineText(nodes) {
  return flattenText(nodes).replace(/\s+/g, ' ').trim()
}

/**
 * Convert GitHub's release HTML to allowlisted inline nodes. Unknown tags are
 * dropped while their text remains; links keep only normalized http(s) URLs.
 */
export function parseInline(html) {
  const root = { tag: 'root', nodes: [] }
  const stack = [root]
  const token = /<!--[\s\S]*?-->|<\/?([A-Za-z][\w:-]*)\b[^>]*>|([^<]+)/g
  let match
  const appendText = (text) => {
    if (text !== '') stack[stack.length - 1].nodes.push({ type: 'text', text })
  }
  const closeFrame = (frame) => {
    const parent = stack[stack.length - 1]
    if (frame.tag === 'a') {
      const text = inlineText(frame.nodes)
      if (frame.href !== undefined && text !== '') parent.nodes.push({ type: 'link', href: frame.href, text })
      else if (text !== '') parent.nodes.push({ type: 'text', text })
      return
    }
    if (frame.tag === 'code' || frame.tag === 'tt') {
      const text = flattenText(frame.nodes).replace(/\s+/g, ' ').trim()
      if (text !== '') parent.nodes.push({ type: 'code', text })
      return
    }
    parent.nodes.push(...frame.nodes)
  }
  while ((match = token.exec(String(html ?? ''))) !== null) {
    const raw = match[0]
    if (raw.startsWith('<!--')) continue
    if (match[2] !== undefined) {
      appendText(decodeEntities(match[2]))
      continue
    }
    const name = match[1].toLowerCase()
    const closing = raw.startsWith('</')
    if (!closing) {
      if (name === 'br') {
        appendText(' ')
      } else if (INLINE_TAGS.has(name)) {
        const attrs = parseAttributes(raw.slice(raw.indexOf(name) + name.length, -1))
        stack.push({ tag: name, nodes: [], href: name === 'a' ? safeExternalUrl(attrs.href ?? '') : undefined })
      }
      continue
    }
    let found = -1
    for (let index = stack.length - 1; index > 0; index -= 1) {
      if (stack[index].tag === name) { found = index; break }
    }
    while (found > 0 && stack.length > found) closeFrame(stack.pop())
  }
  while (stack.length > 1) closeFrame(stack.pop())
  return cleanInline(root.nodes)
}

function blockText(inner) {
  return inlineText(parseInline(inner))
}

/**
 * Parse one release body into Chinese and English sections. The language
 * toggle and "Full Changelog" trailer are lifted out of the document flow.
 */
export function parseReleaseContent(html) {
  let source = String(html ?? '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '')
  const blocks = []
  let compareUrl
  const blockPattern = /<(h[1-6]|ul|ol|p)\b([^>]*)>([\s\S]*?)<\/\1>/gi
  let match
  while ((match = blockPattern.exec(source)) !== null) {
    const tag = match[1].toLowerCase()
    const attrs = parseAttributes(match[2])
    const inner = match[3]
    if (tag.startsWith('h')) {
      const text = blockText(inner)
      if (text !== '') {
        const block = { type: 'heading', level: Number.parseInt(tag.slice(1), 10), text }
        if (attrs.id !== undefined) block.anchorId = attrs.id
        blocks.push(block)
      }
      continue
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = []
      const itemPattern = /<li\b[^>]*>([\s\S]*?)<\/li>/gi
      let item
      while ((item = itemPattern.exec(inner)) !== null) {
        const content = parseInline(item[1])
        if (content.length > 0) items.push(content)
      }
      if (items.length > 0) blocks.push({ type: 'list', ordered: tag === 'ol', items })
      continue
    }
    const content = parseInline(inner)
    const text = inlineText(content)
    if (text === '') continue
    if (/^中文\s*\|\s*English$/i.test(text)) continue
    if (/^Full Changelog\s*:/i.test(text)) {
      compareUrl = content.find(node => node.type === 'link' && node.href !== undefined)?.href
      continue
    }
    blocks.push({ type: 'paragraph', content })
  }
  if (blocks.length === 0 && source.trim() !== '') {
    const content = parseInline(source.replace(/<[^>]*>/g, ' '))
    if (content.length > 0) blocks.push({ type: 'paragraph', content })
  }
  let englishIndex = blocks.findIndex(block => block.type === 'heading' && /^user-content-en-/i.test(block.anchorId ?? ''))
  if (englishIndex < 0) {
    englishIndex = blocks.findIndex(block => block.type === 'heading'
      && /^(New Features|Improvements|Bug Fixes|Chores|Breaking Changes|Other Changes)$/i.test(block.text))
  }
  const withoutAnchors = (list) => list.map(({ anchorId: _anchorId, ...block }) => block)
  // GitHub places the English intro paragraph(s) immediately before the
  // anchored English heading, after the last Chinese list. Pull those
  // trailing paragraphs into the English half instead of leaving them at
  // the end of the Chinese notes.
  let boundary = englishIndex
  while (boundary > 0 && blocks[boundary - 1].type === 'paragraph') boundary -= 1
  const sections = englishIndex > 0
    ? {
        zh: withoutAnchors(blocks.slice(0, boundary)),
        en: withoutAnchors([...blocks.slice(boundary, englishIndex), ...blocks.slice(englishIndex)]),
      }
    : { zh: withoutAnchors(blocks), en: withoutAnchors(blocks) }
  return { sections, compareUrl }
}

/**
 * Decode a GitHub Releases Atom document into release records.
 * @param xml - Atom XML text.
 * @returns releases in feed order (newest first).
 */
export function parseAtomFeed(xml) {
  const releases = []
  const entryPattern = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
  let entry
  while ((entry = entryPattern.exec(String(xml ?? ''))) !== null) {
    const body = entry[1]
    const title = xmlValue(rawElement(body, 'title')).trim()
    const contentMatch = /<content\b([^>]*)>([\s\S]*?)<\/content>/i.exec(body)
    if (title === '' || contentMatch === null) continue
    const attributes = parseAttributes(contentMatch[1])
    if (attributes.type !== undefined && attributes.type !== 'html') continue
    let html = xmlValue(contentMatch[2])
    const links = [...body.matchAll(/<link\b([^>]*)>/gi)].map(match => parseAttributes(match[1]))
    const alternate = links.find(link => link.rel === 'alternate')
    const url = safeExternalUrl(alternate?.href ?? '') ?? `${RELEASES_URL}/tag/${encodeURIComponent(title)}`
    const parsed = parseReleaseContent(html)
    releases.push({
      version: normalizeVersion(title),
      title,
      url,
      updatedAt: xmlValue(rawElement(body, 'updated')).trim(),
      ...parsed,
    })
  }
  return releases
}

/** Fetch the official feed with a size bound and an idle-independent timeout. */
export async function loadAtomFeed({ url = FEED_URL, timeoutMs = FEED_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('release-notes: fetch is unavailable')
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, timeoutMs)
  try {
    const response = await fetchImpl(url, {
      headers: {
        accept: 'application/atom+xml, application/xml;q=0.9, text/xml;q=0.8',
        'user-agent': 'dsh-release-notes/0.1.0',
      },
      redirect: 'follow',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`release-notes: feed returned HTTP ${response.status}`)
    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > MAX_FEED_BYTES) throw new Error('release-notes: feed is too large')
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.byteLength > MAX_FEED_BYTES) throw new Error('release-notes: feed is too large')
    return bytes.toString('utf8')
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Cached lookup used by the Host route. A missing requested version forces one
 * refresh of a cache older than five seconds, covering a just-published release.
 */
export function createReleaseNotesService({
  loadFeed = loadAtomFeed,
  now = Date.now,
  cacheTtlMs = 120_000,
  refreshOnMissAfterMs = 5_000,
} = {}) {
  let cached
  let pending

  async function entries(force = false) {
    if (!force && cached !== undefined && now() - cached.at < cacheTtlMs) return cached.entries
    if (pending !== undefined) return pending
    pending = Promise.resolve().then(loadFeed).then((xml) => {
      const parsed = parseAtomFeed(xml)
      if (parsed.length === 0) throw new Error('release-notes: feed contained no releases')
      cached = { at: now(), entries: parsed }
      return parsed
    }).finally(() => { pending = undefined })
    return pending
  }

  async function getRelease(version) {
    const wanted = normalizeVersion(version)
    let list
    try {
      list = await entries(false)
    } catch (error) {
      if (cached === undefined) throw error
      list = cached.entries
    }
    let release = wanted === ''
      ? list[0]
      : list.find(entry => entry.version === wanted)
    if (release === undefined && wanted !== '' && now() - (cached?.at ?? 0) >= refreshOnMissAfterMs) {
      try {
        list = await entries(true)
        release = list.find(entry => entry.version === wanted)
      } catch {
        /* Keep the definitive not-found answer when a refresh also fails. */
      }
    }
    if (release === undefined) {
      return { ok: false, error: { code: 'release-not-found', version: wanted } }
    }
    return { ok: true, release }
  }

  return { getRelease }
}
