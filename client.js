/**
 * dsh-release-notes — browser half.
 *
 * Adds a preformatted, scrollable release-notes popover in the frame-wide
 * overlay seat. It never replaces the native update button and never changes
 * the button's click action. Hovering (or keyboard-focusing) the native
 * "new version" indicator opens the panel; moving the pointer into the panel
 * keeps it open, so the wheel scrolls the notes.
 */
window.__ModuleLoader__.load({
  id: 'dsh-release-notes',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const NS = 'dsh-release-notes'
    const ROUTE = '/api/dsh-release-notes/release'
    const RELEASES_URL = 'https://github.com/deepseek-ai/DeepSeek-Harness/releases'
    const SHOW_DELAY_MS = 140
    const HIDE_DELAY_MS = 240
    const CACHE_TTL_MS = 60_000
    const PANEL_MAX_WIDTH = 480
    const PANEL_MAX_HEIGHT = 620
    const EDGE_GAP = 12
    const ANCHOR_GAP = 10

    // The eight shipped Desktop locales' `desktop.update.available` labels.
    // Matching this public accessible name avoids depending on hashed styles.
    const UPDATE_LABELS = new Set([
      '新版本', 'Update', '更新', 'Actualizar', 'Mise à jour',
      'Aktualisieren', 'Обновление', 'Atualizar',
    ])

    const zh = {
      title: '发布日志',
      close: '关闭发布日志',
      loading: '正在加载发布日志…',
      loadingLabel: '发布日志内容加载中',
      error: '暂时无法获取发布日志，请检查网络后重试。',
      retry: '重试',
      date: '发布于 {date}',
      scrollHint: '滚动查看全部日志',
      source: '在 GitHub 查看 ↗',
      fallback: '未找到 v{version} 的发布日志，以下是最近一期。',
      unknownVersion: '未能确定目标版本，以下是最近一期发布日志。',
      contentLabel: '发布日志内容，可上下滚动',
      latest: '最新发布',
    }
    const en = {
      title: 'Release notes',
      close: 'Close release notes',
      loading: 'Loading release notes…',
      loadingLabel: 'Loading release notes content',
      error: 'Could not load the release notes. Check your connection and try again.',
      retry: 'Retry',
      date: 'Published {date}',
      scrollHint: 'Scroll to read all notes',
      source: 'View on GitHub ↗',
      fallback: 'No notes found for v{version}. Showing the latest release instead.',
      unknownVersion: 'Could not determine the target version. Showing the latest release notes instead.',
      contentLabel: 'Release notes content, scrollable',
      latest: 'Latest release',
    }

    const CSS_TEXT = `
.dsrn-panel {
  position: fixed;
  z-index: 1050;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg, 16px);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-prominent);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.65;
  text-align: left;
  animation: dsrn-in 140ms ease-out;
}
.dsrn-panel:focus { outline: none; }
.dsrn-panel:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
@keyframes dsrn-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}
.dsrn-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 14px 10px 18px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsrn-head-main { flex: 1; min-width: 0; }
.dsrn-kicker {
  margin: 0 0 2px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.dsrn-title {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  overflow-wrap: anywhere;
}
.dsrn-meta {
  margin: 3px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.dsrn-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
}
.dsrn-close:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsrn-close:focus-visible,
.dsrn-source:focus-visible,
.dsrn-retry:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsrn-notice {
  flex: none;
  margin: 10px 18px 0;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.dsrn-scroll {
  flex: 1 1 auto;
  min-height: 0;
  padding: 14px 18px 12px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-scrollbar-bg-l2, var(--dsw-alias-border-l2)) transparent;
  overflow-wrap: anywhere;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dsrn-scroll:focus { outline: none; }
.dsrn-scroll:focus-visible {
  border-radius: var(--dsw-radius-sm, 8px);
  box-shadow: inset 0 0 0 2px var(--dsw-alias-brand-primary);
}
.dsrn-scroll::-webkit-scrollbar { width: 8px; }
.dsrn-scroll::-webkit-scrollbar-track { background: transparent; }
.dsrn-scroll::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 99px;
  background: var(--dsw-alias-scrollbar-bg-l2, var(--dsw-alias-border-l2));
  background-clip: padding-box;
}
.dsrn-scroll::-webkit-scrollbar-thumb:hover {
  background: var(--dsw-alias-scrollbar-hover-l2, var(--dsw-alias-label-secondary));
  background-clip: padding-box;
}
.dsrn-heading {
  margin: 18px 0 8px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 22px;
}
.dsrn-scroll > .dsrn-heading:first-child { margin-top: 0; }
.dsrn-p { margin: 0 0 10px; }
.dsrn-list { margin: 0 0 12px; padding-left: 20px; }
.dsrn-list li { margin: 0 0 7px; padding-left: 2px; }
.dsrn-list li::marker { color: var(--dsw-alias-label-secondary); }
.dsrn-link {
  color: var(--dsw-alias-label-primary);
  text-decoration: underline;
  text-decoration-color: var(--dsw-alias-border-l2);
  text-underline-offset: 2px;
  overflow-wrap: anywhere;
}
.dsrn-link:hover {
  color: var(--dsw-alias-brand-primary);
  text-decoration-color: currentColor;
}
.dsrn-code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--dsw-alias-bg-overlay);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
  overflow-wrap: anywhere;
}
.dsrn-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 18px 11px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.dsrn-hint { min-width: 0; overflow-wrap: anywhere; }
.dsrn-source {
  flex: none;
  color: var(--dsw-alias-label-secondary);
  text-decoration: none;
  white-space: nowrap;
}
.dsrn-source:hover {
  color: var(--dsw-alias-label-primary);
  text-decoration: underline;
}
.dsrn-state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 4px 0 6px;
}
.dsrn-state-row { display: flex; align-items: center; gap: 8px; }
.dsrn-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-label-primary);
  border-radius: 50%;
  animation: dsrn-spin 0.8s linear infinite;
}
@keyframes dsrn-spin { to { transform: rotate(360deg); } }
.dsrn-error { color: var(--dsw-alias-state-error-primary); margin: 0; }
.dsrn-retry {
  padding: 5px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  font-weight: 500;
}
.dsrn-retry:hover { background: var(--dsw-alias-interactive-bg-hover); }
@media (prefers-reduced-motion: reduce) {
  .dsrn-panel, .dsrn-spinner { animation: none; }
}
`

    const releaseCache = new Map()

    function requestRelease(version) {
      const query = version === undefined ? '' : `?version=${encodeURIComponent(version)}`
      return fetch(`${ROUTE}${query}`, {
        method: 'GET',
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      }).then(async (response) => {
        let payload
        try { payload = await response.json() } catch { payload = undefined }
        if (response.ok !== true || payload?.ok !== true) {
          const error = new Error(`release-notes: HTTP ${response.status}`)
          error.status = response.status
          error.code = typeof payload?.error?.code === 'string' ? payload.error.code : undefined
          throw error
        }
        return payload.release
      })
    }

    function cachedRequest(key, run, force) {
      const existing = releaseCache.get(key)
      if (!force && existing !== undefined && Date.now() - existing.at < CACHE_TTL_MS) return existing.promise
      const promise = Promise.resolve().then(run)
      releaseCache.set(key, { at: Date.now(), promise })
      promise.catch(() => {
        if (releaseCache.get(key)?.promise === promise) releaseCache.delete(key)
      })
      return promise
    }

    async function loadRelease(version, force = false) {
      if (version === undefined) {
        const latest = await cachedRequest('latest', () => requestRelease(undefined), force)
        return { ...latest, unknownVersion: true }
      }
      try {
        return await cachedRequest(version, () => requestRelease(version), force)
      } catch (error) {
        if (error?.status !== 404 || error?.code !== 'release-not-found') throw error
        const latest = await cachedRequest('latest', () => requestRelease(undefined), force)
        return { ...latest, requestedVersion: version, fallback: true }
      }
    }

    function versionFromTooltipText(text) {
      const match = /([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?)\s*$/.exec(String(text ?? '').trim())
      return match?.[1]
    }

    /** Resolve the update target from Desktop's public status, else the native tooltip. */
    async function detectUpdateVersion(trigger) {
      const bridge = globalThis.dshDesktop
      if (bridge?.protocolVersion === 1 && typeof bridge.updates?.status === 'function') {
        try {
          const timeout = new Promise(resolve => { setTimeout(() => resolve(undefined), 250) })
          const presentation = await Promise.race([bridge.updates.status(), timeout])
          if (typeof presentation?.version === 'string' && presentation.version.trim() !== '') {
            return presentation.version.trim()
          }
        } catch { /* fall back to the rendered tooltip */ }
      }
      await new Promise(resolve => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(resolve))
        else setTimeout(resolve, 32)
      })
      if (trigger.isConnected === false) return undefined
      const ids = (trigger.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
      for (const id of ids) {
        const version = versionFromTooltipText(document.getElementById(id)?.textContent)
        if (version !== undefined) return version
      }
      return undefined
    }

    function findUpdateButton(target) {
      if (!(target instanceof Element)) return null
      const button = target.closest('button[aria-label]')
      if (button === null) return null
      // Only the settings footer's status controls, not other Update buttons.
      if (button.closest('[data-slot="sidebar.settings"]') === null) return null
      const label = (button.getAttribute('aria-label') ?? '').trim()
      if (UPDATE_LABELS.has(label)) return button
      // The same native control also shows progress, ready-to-install and
      // retry copy. Those labels are localized and percent-formatted, so find
      // the DesktopUpdateIndicator by its place among the footer buttons: it
      // is neither the launcher slot (aria-haspopup) nor the connection
      // indicator (data-phase). Hovering changes nothing about its click.
      if (label === '' || button.hasAttribute('aria-haspopup') || button.hasAttribute('data-phase')) return null
      if (button.closest('[data-slot="settings.launcher"]') !== null) return null
      return button
    }

    function useViewport() {
      const [size, setSize] = useState(() => ({
        width: typeof window === 'undefined' ? 1024 : window.innerWidth,
        height: typeof window === 'undefined' ? 768 : window.innerHeight,
      }))
      useEffect(() => {
        const update = () => setSize({ width: window.innerWidth, height: window.innerHeight })
        window.addEventListener('resize', update)
        return () => window.removeEventListener('resize', update)
      }, [])
      return size
    }

    function renderInline(nodes) {
      return (nodes ?? []).map((node, index) => {
        if (node?.type === 'text') return node.text
        if (node?.type === 'code') return h('code', { key: index, className: 'dsrn-code' }, node.text)
        if (node?.type === 'link' && typeof node.href === 'string' && /^https?:\/\//i.test(node.href)) {
          return h('a', {
            key: index, className: 'dsrn-link', href: node.href,
            target: '_blank', rel: 'noopener noreferrer',
          }, node.text)
        }
        return null
      })
    }

    function renderBlock(block, index) {
      if (block?.type === 'heading') {
        return h('h3', { key: index, className: 'dsrn-heading' }, block.text)
      }
      if (block?.type === 'list' && Array.isArray(block.items)) {
        const Tag = block.ordered === true ? 'ol' : 'ul'
        return h(Tag, { key: index, className: 'dsrn-list' },
          block.items.map((item, itemIndex) => h('li', { key: itemIndex }, renderInline(item))))
      }
      if (block?.type === 'paragraph') {
        return h('p', { key: index, className: 'dsrn-p' }, renderInline(block.content))
      }
      return null
    }

    function formatDate(value, locale) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return ''
      try {
        return new Intl.DateTimeFormat(locale || 'en', { year: 'numeric', month: 'long', day: 'numeric' }).format(date)
      } catch {
        return date.toISOString().slice(0, 10)
      }
    }

    function CloseIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 14 14', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M2.5 2.5l9 9m0-9l-9 9', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
    }

    function Popover({
      trigger, anchorRect, t, getLocale, panelRef, onPanelEnter, onPanelLeave,
      onPanelFocus, onPanelBlur, onClose,
    }) {
      const viewport = useViewport()
      const [attempt, setAttempt] = useState(0)
      const [state, setState] = useState({ status: 'loading' })
      const [overflows, setOverflows] = useState(false)
      const scrollRef = useRef(null)
      const locale = String(getLocale?.() ?? '')
      const language = locale.toLowerCase().startsWith('zh') ? 'zh' : 'en'

      useEffect(() => {
        let alive = true
        setState({ status: 'loading' })
        const run = async () => {
          try {
            const version = await detectUpdateVersion(trigger)
            const release = await loadRelease(version, attempt > 0)
            if (alive) setState({ status: 'ready', release })
          } catch (error) {
            console.warn('[dsh-release-notes] could not load release notes:', error)
            if (alive) setState({ status: 'error' })
          }
        }
        void run()
        return () => { alive = false }
      }, [trigger, attempt])

      const release = state.status === 'ready' ? state.release : undefined
      const blocks = release?.sections?.[language]
        ?? release?.sections?.en ?? release?.sections?.zh ?? []
      const dateText = release === undefined ? '' : formatDate(release.updatedAt, locale)
      const width = Math.max(280, Math.min(PANEL_MAX_WIDTH, viewport.width - EDGE_GAP * 2))
      const sideRoom = viewport.width - anchorRect.right - ANCHOR_GAP - EDGE_GAP
      const placeRight = sideRoom >= width
      const left = placeRight
        ? anchorRect.right + ANCHOR_GAP
        : Math.max(EDGE_GAP, Math.min(anchorRect.left, viewport.width - width - EDGE_GAP))
      // Right of the native button keeps clear of its own "new version: x"
      // tooltip, which opens above the button. When there is no room to the
      // right, reserve the tooltip's height above the trigger as well.
      const bottom = placeRight
        ? Math.max(EDGE_GAP, viewport.height - anchorRect.bottom)
        : Math.max(EDGE_GAP, viewport.height - anchorRect.top + ANCHOR_GAP + 34)
      const maxHeight = Math.max(180, Math.min(PANEL_MAX_HEIGHT, viewport.height - bottom - EDGE_GAP))
      const sourceUrl = release?.url ?? RELEASES_URL
      const notice = release?.fallback === true
        ? t('fallback', { version: release.requestedVersion ?? '' })
        : release?.unknownVersion === true ? t('unknownVersion') : ''

      useEffect(() => {
        if (state.status !== 'ready') { setOverflows(false); return undefined }
        const el = scrollRef.current
        if (el === null) return undefined
        const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1)
        measure()
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
        observer?.observe(el)
        window.addEventListener('resize', measure)
        return () => {
          observer?.disconnect()
          window.removeEventListener('resize', measure)
        }
      }, [state.status, release, language])

      const title = release?.title ?? (state.status === 'ready' ? t('latest') : t('title'))
      const meta = state.status === 'ready' && dateText !== '' ? t('date', { date: dateText }) : ''

      return h('div', {
        ref: panelRef,
        className: 'dsrn-panel',
        role: 'dialog',
        'aria-modal': 'false',
        'aria-labelledby': 'dsrn-title',
        'data-dsh-release-notes': '',
        tabIndex: -1,
        style: {
          left: `${left}px`,
          bottom: `${bottom}px`,
          width: `${width}px`,
          maxHeight: `${maxHeight}px`,
        },
        onPointerEnter: onPanelEnter,
        onPointerLeave: onPanelLeave,
        onFocusCapture: onPanelFocus,
        onBlurCapture: onPanelBlur,
      },
      h('div', { className: 'dsrn-head' },
        h('div', { className: 'dsrn-head-main' },
          state.status === 'ready' ? h('div', { className: 'dsrn-kicker' }, t('title')) : null,
          h('h2', { id: 'dsrn-title', className: 'dsrn-title' },
            title),
          meta === '' ? null : h('p', { className: 'dsrn-meta' }, meta)),
        h('button', {
          type: 'button', className: 'dsrn-close', 'aria-label': t('close'), onClick: onClose,
        }, h(CloseIcon))),
      state.status === 'loading' ? h('div', { className: 'dsrn-state', role: 'status', style: { padding: '14px 18px 16px' } },
        h('div', { className: 'dsrn-state-row' },
          h('span', { className: 'dsrn-spinner', 'aria-hidden': true }),
          h('span', null, t('loading')))) : null,
      state.status === 'error' ? h('div', { className: 'dsrn-state', role: 'alert', style: { padding: '14px 18px 16px' } },
        h('p', { className: 'dsrn-error' }, t('error')),
        h('button', {
          type: 'button', className: 'dsrn-retry',
          onClick: () => {
            // The retry button unmounts while the next request starts. Keep
            // keyboard focus on the dialog so that transition cannot dismiss
            // the popover as an outside focus move.
            panelRef.current?.focus({ preventScroll: true })
            setAttempt(value => value + 1)
          },
        }, t('retry'))) : null,
      state.status === 'ready' ? h('div', {
        ref: scrollRef,
        className: 'dsrn-scroll',
        tabIndex: overflows ? 0 : undefined,
        role: 'region',
        'aria-label': t('contentLabel'),
        'data-dsrn-scroll': '',
      },
      notice === '' ? null : h('div', { className: 'dsrn-notice', style: { margin: '0 0 12px' } }, notice),
      blocks.length === 0 ? h('p', { className: 'dsrn-p' }, t('latest')) : blocks.map(renderBlock)) : null,
      h('div', { className: 'dsrn-foot' },
        h('span', { className: 'dsrn-hint' }, overflows ? t('scrollHint') : ''),
        h('a', {
          className: 'dsrn-source', href: sourceUrl, target: '_blank', rel: 'noopener noreferrer',
        }, t('source'))))
    }

    function ReleaseNotesOverlay(props) {
      const { t, useDocumentPortal, getLocale } = props
      const Portal = useDocumentPortal()
      const [session, setSession] = useState(null)
      const sessionRef = useRef(null)
      const panelRef = useRef(null)
      const showTimer = useRef(null)
      const hideTimer = useRef(null)
      const activeTrigger = useRef(null)
      const suppressedTrigger = useRef(null)
      const pointerInsidePanel = useRef(false)

      const cancelShow = useCallback(() => {
        if (showTimer.current !== null) { clearTimeout(showTimer.current); showTimer.current = null }
      }, [])
      const cancelHide = useCallback(() => {
        if (hideTimer.current !== null) { clearTimeout(hideTimer.current); hideTimer.current = null }
      }, [])
      const closeNow = useCallback(() => {
        cancelShow(); cancelHide()
        pointerInsidePanel.current = false
        sessionRef.current = null
        setSession(null)
      }, [cancelShow, cancelHide])
      const closeByUser = useCallback(() => {
        const active = activeTrigger.current
        const hadFocusInPanel = panelRef.current?.contains(document.activeElement) === true
        if (active !== null) suppressedTrigger.current = active
        closeNow()
        if (hadFocusInPanel) active?.focus?.({ preventScroll: true })
      }, [closeNow])
      const begin = useCallback((trigger) => {
        const current = sessionRef.current
        if (current !== null && current.trigger === trigger) return
        const rect = trigger.getBoundingClientRect()
        const next = {
          trigger,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
        }
        sessionRef.current = next
        setSession(next)
      }, [])
      const scheduleHide = useCallback((delay = HIDE_DELAY_MS) => {
        cancelShow()
        cancelHide()
        hideTimer.current = setTimeout(() => {
          hideTimer.current = null
          const current = sessionRef.current
          if (current === null) return
          if (pointerInsidePanel.current) return
          const focused = document.activeElement
          if (panelRef.current?.contains(focused) === true) return
          if (focused === current.trigger && focused.matches(':focus-visible')) return
          closeNow()
        }, delay)
      }, [cancelShow, cancelHide, closeNow])

      useEffect(() => {
        const onPointerOver = (event) => {
          if (event.pointerType === 'touch') return
          const target = event.target
          if (sessionRef.current !== null && target instanceof Node && panelRef.current?.contains(target) === true) {
            pointerInsidePanel.current = true
            cancelHide()
            return
          }
          pointerInsidePanel.current = false
          const button = findUpdateButton(target)
          if (button === null) {
            // Moving anywhere other than the trigger re-arms hover after an
            // explicit close (the close button lives in the panel).
            suppressedTrigger.current = null
            return
          }
          if (suppressedTrigger.current === button) return
          suppressedTrigger.current = null
          activeTrigger.current = button
          cancelHide()
          if (sessionRef.current?.trigger === button) return
          cancelShow()
          showTimer.current = setTimeout(() => {
            showTimer.current = null
            if (button.isConnected) begin(button)
          }, SHOW_DELAY_MS)
        }
        const onPointerOut = (event) => {
          const from = event.target
          const related = event.relatedTarget
          const button = from instanceof Element ? from.closest('button[aria-label]') : null
          const active = activeTrigger.current
          if (from instanceof Node && panelRef.current?.contains(from) === true) {
            if (related instanceof Node && panelRef.current.contains(related)) return
            pointerInsidePanel.current = false
            if (related instanceof Node && active?.contains?.(related) === true) {
              cancelHide()
              return
            }
            scheduleHide()
            return
          }
          if (button !== null && button === active) {
            if (suppressedTrigger.current === button) suppressedTrigger.current = null
            if (related instanceof Node && (button.contains(related) || panelRef.current?.contains(related) === true)) {
              if (related instanceof Node && panelRef.current?.contains(related) === true) pointerInsidePanel.current = true
              cancelHide()
              return
            }
            cancelShow()
            scheduleHide()
            return
          }
        }
        const onPointerDown = (event) => {
          const current = sessionRef.current
          if (current === null) return
          const target = event.target
          if (target instanceof Node && panelRef.current?.contains(target) === true) return
          if (target instanceof Node && current.trigger.contains(target)) {
            closeByUser()
            return
          }
          closeNow()
        }
        const onFocusIn = (event) => {
          const target = event.target
          const current = sessionRef.current
          if (current !== null) {
            if (target instanceof Node && panelRef.current?.contains(target) === true) { cancelHide(); return }
            if (target instanceof Node && current.trigger.contains(target)) { cancelHide(); return }
            // Focus moving outside the popover is an explicit leave.
            if (target instanceof Node && target.closest('[data-dsh-release-notes]') === null) scheduleHide(0)
            return
          }
          const button = findUpdateButton(target)
          if (button === null) {
            suppressedTrigger.current = null
            return
          }
          if (suppressedTrigger.current === button) return
          if (button.matches(':focus-visible')) {
            activeTrigger.current = button
            begin(button)
          }
        }
        const onFocusOut = (event) => {
          if (suppressedTrigger.current !== null && event.target === suppressedTrigger.current) {
            suppressedTrigger.current = null
          }
        }
        const onKeyDown = (event) => {
          const current = sessionRef.current
          if (current === null) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeByUser()
            return
          }
          if (document.activeElement === current.trigger && event.key === 'ArrowDown') {
            const scroll = panelRef.current?.querySelector('[data-dsrn-scroll]')
            const target = (scroll !== null && scroll !== undefined && scroll.tabIndex >= 0 ? scroll : null)
              ?? panelRef.current?.querySelector('.dsrn-retry')
              ?? panelRef.current?.querySelector('.dsrn-close')
            if (target !== null && target !== undefined) {
              event.preventDefault()
              target.focus({ preventScroll: true })
            }
            return
          }
          // Tab cannot rely on DOM order across the portal. Enter the popover
          // explicitly so its close, retry, scroller and links stay reachable
          // in loading, error and short-content states too.
          if (document.activeElement === current.trigger && event.key === 'Tab' && !event.shiftKey) {
            const target = panelRef.current?.querySelector('.dsrn-close')
            if (target !== null && target !== undefined) {
              event.preventDefault()
              target.focus({ preventScroll: true })
            }
          }
        }
        const onResize = () => {
          const current = sessionRef.current
          if (current === null) return
          if (!current.trigger.isConnected) { closeNow(); return }
          const rect = current.trigger.getBoundingClientRect()
          setSession(previous => previous === null ? previous : {
            ...previous,
            rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
          })
        }
        document.addEventListener('pointerover', onPointerOver, true)
        document.addEventListener('pointerout', onPointerOut, true)
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('focusin', onFocusIn, true)
        document.addEventListener('focusout', onFocusOut, true)
        document.addEventListener('keydown', onKeyDown, true)
        window.addEventListener('resize', onResize)
        return () => {
          document.removeEventListener('pointerover', onPointerOver, true)
          document.removeEventListener('pointerout', onPointerOut, true)
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('focusin', onFocusIn, true)
          document.removeEventListener('focusout', onFocusOut, true)
          document.removeEventListener('keydown', onKeyDown, true)
          window.removeEventListener('resize', onResize)
          cancelShow(); cancelHide()
        }
      }, [begin, cancelHide, cancelShow, closeByUser, closeNow, scheduleHide])

      if (session === null) return null
      return h(Portal, null,
        h('style', null, CSS_TEXT),
        h(Popover, {
          trigger: session.trigger,
          anchorRect: session.rect,
          t,
          getLocale,
          panelRef,
          onPanelEnter: () => { pointerInsidePanel.current = true; cancelHide() },
          onPanelLeave: (event) => {
            const related = event.relatedTarget
            if (related instanceof Node && panelRef.current?.contains(related) === true) return
            pointerInsidePanel.current = false
            if (related instanceof Node && session.trigger.contains(related)) {
              cancelHide()
              return
            }
            scheduleHide()
          },
          onPanelFocus: () => { cancelHide() },
          onPanelBlur: (event) => {
            if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
            scheduleHide()
          },
          onClose: closeByUser,
        }))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { zh, en }),
          'dsh-release-notes: dictionaries',
        )
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-release-notes',
          order: 40,
          locale: NS,
          inject: () => ({
            getLocale: () => ctx.locale.getSnapshot().active,
          }),
        }, ReleaseNotesOverlay))
      },
    }
  },
})
