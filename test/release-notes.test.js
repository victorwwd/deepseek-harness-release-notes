import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createReleaseNotesService, decodeEntities, normalizeVersion, parseAtomFeed, parseInline, parseReleaseContent,
} from '../release-notes.js'
import { createReleaseNotesHandler } from '../index.js'

const releaseBody = [
  '<p><a href="#cn-v1.2.3">中文</a> | <a href="#en-v1.2.3">English</a></p>',
  '<h3 id="user-content-cn-v1.2.3">新增功能</h3>',
  '<ul><li>支持离线阅读 <a class="user" href="https://github.com/team">@team</a></li></ul>',
  '<h3>问题修复</h3><ul><li>修复 <code>code</code></li></ul>',
  '<p>English intro.</p>',
  '<h3 id="user-content-en-v1.2.3">New Features</h3>',
  '<ul><li>Read <code>notes</code> offline by <a href="https://github.com/team">@team</a></li></ul>',
  '<p>Full Changelog: <a href="https://github.com/deepseek-ai/DeepSeek-Harness/compare/a...b"><tt>a...b</tt></a></p>',
].join('')

const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry>
<id>tag:github.com,2008:Repository/1/dsh-v1.2.3</id>
<updated>2026-12-26T16:19:19Z</updated>
<link rel="alternate" type="text/html" href="https://github.com/deepseek-ai/DeepSeek-Harness/releases/tag/dsh-v1.2.3"/>
<title>v1.2.3</title>
<content type="html">${releaseBody.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}</content>
<author><name>tester</name></author>
</entry></feed>`

test('decodes entities and normalizes package tags', () => {
  assert.equal(decodeEntities('&lt;a&gt; &#x4e2d; &amp; &#20013; &quot;x&quot;'), '<a> 中 & 中 "x"')
  assert.equal(normalizeVersion('dsh-v0.4.0-rc.1'), '0.4.0-rc.1')
  assert.equal(normalizeVersion('v0.4.0-alpha.1'), '0.4.0-alpha.1')
  assert.equal(normalizeVersion('0.4.0'), '0.4.0')
})

test('parses allowlisted inline markup and rejects unsafe links', () => {
  const nodes = parseInline('Hello <code>x &lt; y</code> <a href="https://github.com/x">@x</a> <a href="javascript:alert(1)">bad</a>')
  assert.deepEqual(nodes, [
    { type: 'text', text: 'Hello ' },
    { type: 'code', text: 'x < y' },
    { type: 'text', text: ' ' },
    { type: 'link', href: 'https://github.com/x', text: '@x' },
    { type: 'text', text: ' bad' },
  ])
})

test('splits Chinese and English sections and removes the language toggle/trailer', () => {
  const parsed = parseReleaseContent(releaseBody)
  assert.deepEqual(parsed.sections.zh.map(block => block.type), ['heading', 'list', 'heading', 'list'])
  assert.deepEqual(parsed.sections.en.map(block => block.type), ['paragraph', 'heading', 'list'])
  assert.equal(parsed.sections.zh[0].text, '新增功能')
  assert.equal(parsed.sections.en[0].content[0].text, 'English intro.')
  assert.equal(parsed.sections.en[1].text, 'New Features')
  assert.equal(parsed.compareUrl, 'https://github.com/deepseek-ai/DeepSeek-Harness/compare/a...b')
})

test('atom parser preserves feed order and official release URL', () => {
  const releases = parseAtomFeed(atom)
  assert.equal(releases.length, 1)
  assert.equal(releases[0].version, '1.2.3')
  assert.equal(releases[0].title, 'v1.2.3')
  assert.equal(releases[0].url, 'https://github.com/deepseek-ai/DeepSeek-Harness/releases/tag/dsh-v1.2.3')
  assert.equal(releases[0].updatedAt, '2026-12-26T16:19:19Z')
})

test('service caches feeds, finds an exact version, and reports a missing one', async () => {
  let loads = 0
  let clock = 1_000_000
  const service = createReleaseNotesService({
    loadFeed: async () => { loads += 1; return atom }, now: () => clock,
  })
  const found = await service.getRelease('1.2.3')
  assert.equal(found.ok, true)
  assert.equal(found.release.title, 'v1.2.3')
  await service.getRelease('1.2.3')
  assert.equal(loads, 1)
  clock += 6_000
  const missing = await service.getRelease('9.9.9')
  assert.equal(missing.ok, false)
  assert.equal(missing.error.code, 'release-not-found')
  assert.equal(loads, 2) // one bounded refresh on a miss
})

test('HTTP handler returns JSON, 404, 405, and 502 outcomes', async () => {
  const calls = []
  const handler = createReleaseNotesHandler({
    async getRelease(version) {
      calls.push(version)
      if (version === '1.2.3') return { ok: true, release: { version, title: 'v1.2.3' } }
      if (version === 'throw') throw new Error('offline')
      return { ok: false, error: { code: 'release-not-found', version } }
    },
  }, { warn() {} })
  async function invoke(method, url) {
    let status = 0
    let body = ''
    const headers = {}
    const res = {
      get writableEnded() { return body !== '' },
      get destroyed() { return false },
      writeHead(code, head) { status = code; Object.assign(headers, head) },
      end(chunk) { body = String(chunk ?? '') },
    }
    await handler({ method, url }, res)
    return { status, headers, json: body === '' ? undefined : JSON.parse(body) }
  }
  assert.equal((await invoke('GET', '/x?version=1.2.3')).status, 200)
  assert.equal((await invoke('GET', '/x?version=1.2.3')).json.release.title, 'v1.2.3')
  assert.equal((await invoke('GET', '/x?version=9.9.9')).status, 404)
  assert.equal((await invoke('GET', '/x?version=throw')).status, 502)
  const post = await invoke('POST', '/x')
  assert.equal(post.status, 405)
  assert.equal(post.headers.allow, 'GET, HEAD')
  assert.equal(calls.length, 4)
})
