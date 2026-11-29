window.__ModuleLoader__.load({
  id: '@local/deepseek-usage',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState, useCallback, useRef } = React

    const NS = 'deepseekUsage'

    const ZH = {
      title: '余额与花费',
      subtitle: 'DeepSeek 账户余额，以及按 token 用量估算的模型调用花费',
      balance: '余额',
      toppedUp: '充值',
      granted: '赠送',
      available: '可用',
      unavailable: '余额不可用',
      signedOut: '未登录 DeepSeek 账户',
      failed: '余额查询失败',
      refresh: '刷新',
      refreshing: '刷新中…',
      close: '关闭',
      todayCost: '今日',
      totalCost: '累计',
      calls: '次调用',
      input: '输入',
      output: '输出',
      cacheHit: '缓存命中',
      price: '价目（元 / 百万 tokens）',
      recent: '最近调用',
      noCalls: '还没有调用记录',
      time: '时间',
      model: '模型',
      cost: '花费',
      updated: '更新于',
      approx: '费用按 token 用量与内置价目估算，实际以账户扣费为准',
      openHint: '打开余额与花费仪表盘',
      empty: '—',
    }
    const EN = {
      title: 'Balance and cost',
      subtitle: 'DeepSeek account balance and token-estimated cost of every model call',
      balance: 'Balance',
      toppedUp: 'Top-up',
      granted: 'Granted',
      available: 'Available',
      unavailable: 'Balance unavailable',
      signedOut: 'Not signed in to DeepSeek',
      failed: 'Balance query failed',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      close: 'Close',
      todayCost: 'Today',
      totalCost: 'Total',
      calls: 'calls',
      input: 'Input',
      output: 'Output',
      cacheHit: 'Cache hit',
      price: 'Prices (currency / 1M tokens)',
      recent: 'Recent calls',
      noCalls: 'No calls recorded yet',
      time: 'Time',
      model: 'Model',
      cost: 'Cost',
      updated: 'Updated',
      approx: 'Estimated from token usage and the built-in price table; actual account charges prevail',
      openHint: 'Open the balance and cost dashboard',
      empty: '—',
    }
    const DICT = { zh: ZH, en: EN }
    const SYMBOL = { CNY: '¥', USD: '$' }

    const C = {
      bg: 'var(--dsw-alias-bg-base)',
      surface: 'var(--dsw-alias-bg-layer-1)',
      surface2: 'var(--dsw-alias-bg-layer-2)',
      border: 'var(--dsw-alias-border-l1)',
      border2: 'var(--dsw-alias-border-l2)',
      text: 'var(--dsw-alias-label-primary)',
      dim: 'var(--dsw-alias-label-secondary)',
      brand: 'var(--dsw-alias-brand-primary)',
      ok: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      err: 'var(--dsw-alias-state-error-primary)',
    }

    /* 模块级开合状态：标题栏按钮与浮层面板共享。 */
    let dashboardOpen = false
    const dashboardListeners = new Set()
    function setDashboardOpen(next) {
      dashboardOpen = next
      for (const listener of dashboardListeners) {
        try { listener() } catch { /* keep other listeners alive */ }
      }
    }
    function useDashboardOpen() {
      const [open, setOpen] = useState(dashboardOpen)
      useEffect(() => {
        const listener = () => setOpen(dashboardOpen)
        dashboardListeners.add(listener)
        return () => { dashboardListeners.delete(listener) }
      }, [])
      return open
    }

    const money = (value, currency) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return '—'
      const symbol = SYMBOL[currency] || ''
      return `${symbol}${n.toFixed(Math.abs(n) >= 100 ? 2 : 4)}`
    }
    const fixed2 = (value, currency) => {
      const n = Number(value)
      if (!Number.isFinite(n)) return '—'
      return `${SYMBOL[currency] || ''}${n.toFixed(2)}`
    }
    const walletOf = (balance, currency) => {
      if (!balance || balance.status !== 'ready') return null
      const all = [...(balance.wallets || []), ...(balance.bonusWallets || [])]
      const matches = all.filter((w) => !currency || w.currency === currency)
      return matches[0] || all[0] || null
    }
    const totalOf = (balance, currency) => {
      if (!balance || balance.status !== 'ready') return null
      const all = [...(balance.wallets || []), ...(balance.bonusWallets || [])]
      const matches = all.filter((w) => !currency || w.currency === currency)
      if (!matches.length) return null
      return matches.reduce((sum, w) => sum + (Number(w.balance) || 0), 0)
    }
    const balanceStatus = (balance, t) => {
      if (!balance) return t('empty')
      if (balance.status === 'ready') return t('available')
      if (balance.status === 'unavailable') return t('unavailable')
      if (balance.status === 'signed-out') return t('signedOut')
      if (balance.status === 'failed') return t('failed')
      return t('empty')
    }
    const fmtTime = (at) => {
      try {
        const d = new Date(at)
        if (!Number.isFinite(d.getTime())) return '—'
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
      } catch {
        return '—'
      }
    }
    const priceOf = (data) => {
      const prices = (data && data.prices) || {}
      return prices['deepseek-flash'] || prices.default || {}
    }

    function langOf(ctx) {
      try {
        const snap = ctx && ctx.locale && ctx.locale.getLocale ? ctx.locale.getLocale() : null
        const id = snap && typeof snap.id === 'string' ? snap.id : ''
        if (id) return String(id).toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        /* fall through */
      }
      return 'zh'
    }
    function useLangVersion(ctx) {
      const [, force] = useState(0)
      useEffect(() => {
        let dispose = null
        try {
          dispose = ctx.locale.subscribe(() => force((v) => v + 1))
        } catch {
          dispose = null
        }
        return () => { if (typeof dispose === 'function') dispose() }
      }, [ctx])
    }
    function translator(ctx) {
      const lang = langOf(ctx)
      return (key) => {
        const table = DICT[lang] || DICT.zh
        return table[key] !== undefined ? table[key] : (DICT.zh[key] !== undefined ? DICT.zh[key] : key)
      }
    }

    function useSummary(sessionId, intervalMs) {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const idRef = useRef(sessionId)
      idRef.current = sessionId

      const load = useCallback(async (force) => {
        if (force) setBusy(true)
        try {
          const query = `?session=${encodeURIComponent(idRef.current || '')}${force ? '&refresh=1' : ''}`
          const response = await fetch(`/dsh-usage${query}`, { headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const json = await response.json()
          if (json && json.ok) {
            setData(json)
            setError(null)
          } else {
            setError((json && json.error) || 'error')
          }
        } catch (failure) {
          setError(String((failure && failure.message) || failure))
        } finally {
          if (force) setBusy(false)
        }
      }, [])

      useEffect(() => {
        let alive = true
        const tick = () => { if (alive) load(false) }
        tick()
        const timer = setInterval(tick, intervalMs || 20_000)
        return () => { alive = false; clearInterval(timer) }
      }, [load, intervalMs])

      return { data, error, busy, load }
    }

    /* ---------------- 图标 ---------------- */

    function PanelGlyph({ size = 16 } = {}) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, style: { flex: 'none' },
      },
        h('path', { d: 'M4 8.5h16a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z', stroke: 'currentColor', strokeWidth: 1.6 }),
        h('path', { d: 'M3 9V6.5A1.5 1.5 0 0 1 4.5 5h12', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
        h('circle', { cx: 16.5, cy: 14, r: 2.4, fill: 'currentColor' }),
      )
    }

    /* ---------------- 标题栏按钮（后台任务旁） ---------------- */

    function HeaderAction({ ctx }) {
      useLangVersion(ctx)
      const t = translator(ctx)
      const [hover, setHover] = useState(false)
      const { data } = useSummary('', 30_000)
      const currency = (data && data.currency) || 'CNY'
      const stats = (data && data.stats) || {}
      const total = totalOf(data && data.balance, currency)
      const wallet = walletOf(data && data.balance, currency)
      const balanceLabel = total === null
        ? t('unavailable')
        : `${(wallet && SYMBOL[wallet.currency]) || ''}${total.toFixed(2)}`

      return h('button', {
        type: 'button',
        onClick: () => setDashboardOpen(true),
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        title: t('openHint'),
        'aria-label': t('openHint'),
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 5,
          height: 26, padding: '0 8px', borderRadius: 7,
          background: hover ? C.surface : 'transparent',
          border: 'none',
          color: hover ? C.text : C.dim,
          cursor: 'pointer', font: 'inherit', fontSize: 12, lineHeight: '26px',
          whiteSpace: 'nowrap',
        },
      },
        h(PanelGlyph, { size: 14 }),
        h('span', null, balanceLabel),
        stats.totalCost
          ? h('span', { style: { opacity: 0.65 } }, `· ${money(stats.totalCost, currency)}`)
          : null,
      )
    }

    /* ---------------- 仪表盘浮层 ---------------- */

    function DashboardModal({ ctx }) {
      useLangVersion(ctx)
      const t = translator(ctx)
      const open = useDashboardOpen()
      const { data, error, busy, load } = useSummary('', 20_000)

      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') setDashboardOpen(false)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open])

      if (!open) return null

      const currency = (data && data.currency) || 'CNY'
      const stats = (data && data.stats) || {}
      const balance = data && data.balance
      const total = totalOf(balance, currency)
      const wallet = walletOf(balance, currency)
      const bonus = balance && balance.status === 'ready' ? (balance.bonusWallets || []) : []
      const price = priceOf(data)

      const statCards = [
        { label: t('todayCost'), value: money(stats.todayCost || 0, currency), note: `${stats.todayCalls || 0} ${t('calls')}` },
        { label: t('totalCost'), value: money(stats.totalCost || 0, currency), note: `${stats.totalCalls || 0} ${t('calls')}` },
        { label: `${t('input')} / ${t('output')}`, value: `${stats.totalInput || 0}`, note: `${stats.totalOutput || 0} ${t('output')}` },
        { label: t('cacheHit'), value: `${stats.totalCacheHit || 0}`, note: 'tokens' },
      ]

      return h('div', {
        style: {
          position: 'fixed', inset: 0, zIndex: 9999,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(0, 0, 0, 0.38)', pointerEvents: 'auto',
        },
        onClick: () => setDashboardOpen(false),
      },
        h('div', {
          role: 'dialog',
          'aria-modal': true,
          'aria-label': t('title'),
          onClick: (event) => event.stopPropagation(),
          style: {
            width: 'min(960px, 92vw)', maxHeight: '86vh', overflowY: 'auto',
            boxSizing: 'border-box', padding: '20px 22px',
            background: C.bg, color: C.text,
            border: `1px solid ${C.border}`, borderRadius: 14,
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.35)',
            fontSize: 13,
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 16 } },
            h('div', null,
              h('div', { style: { fontSize: 18, fontWeight: 700 } }, t('title')),
              h('div', { style: { marginTop: 3, color: C.dim, fontSize: 12 } }, t('subtitle')),
            ),
            h('div', { style: { display: 'flex', gap: 8, flex: 'none' } },
              h('button', {
                type: 'button', onClick: () => load(true), disabled: busy,
                style: {
                  font: 'inherit', fontSize: 12.5, cursor: busy ? 'default' : 'pointer',
                  color: C.text, background: C.surface, border: `1px solid ${C.border2}`,
                  borderRadius: 8, padding: '5px 11px',
                },
              }, busy ? t('refreshing') : t('refresh')),
              h('button', {
                type: 'button', onClick: () => setDashboardOpen(false),
                style: {
                  font: 'inherit', fontSize: 12.5, cursor: 'pointer',
                  color: C.text, background: 'transparent', border: `1px solid ${C.border2}`,
                  borderRadius: 8, padding: '5px 11px',
                },
              }, t('close')),
            ),
          ),

          error ? h('div', {
            style: {
              marginBottom: 12, padding: '7px 11px', borderRadius: 8, fontSize: 12,
              color: C.err, background: C.surface, border: `1px solid ${C.border}`,
            },
          }, error) : null,

          h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(220px, 1fr) minmax(240px, 1.25fr)', gap: 12, marginBottom: 12 } },
            h('div', { style: { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, padding: '14px 16px' } },
              h('div', { style: { color: C.dim, fontSize: 12 } }, t('balance')),
              h('div', { style: { fontSize: 32, fontWeight: 700, lineHeight: '42px', margin: '2px 0 4px' } },
                total === null ? '—' : `${(wallet && SYMBOL[wallet.currency]) || ''}${total.toFixed(2)}`),
              h('div', { style: { color: C.dim, fontSize: 12 } },
                wallet ? `${t('toppedUp')} ${fixed2(wallet.balance, wallet.currency)}` : balanceStatus(balance, t),
                bonus.length ? ` · ${t('granted')} ${bonus.map((w) => fixed2(w.balance, w.currency)).join(' / ')}` : '',
              ),
            ),
            h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 } },
              statCards.map((card) => h('div', {
                key: card.label,
                style: { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: '9px 11px' },
              },
                h('div', { style: { color: C.dim, fontSize: 11.5 } }, card.label),
                h('div', { style: { fontSize: 15, fontWeight: 600, marginTop: 2 } }, card.value),
                h('div', { style: { color: C.dim, fontSize: 11.5 } }, card.note),
              )),
            ),
          ),

          h('div', { style: { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, overflow: 'hidden' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderBottom: `1px solid ${C.border}` } },
              h('div', { style: { fontSize: 12.5, fontWeight: 600 } }, t('recent')),
              h('div', { style: { color: C.dim, fontSize: 11.5 } }, t('price')),
            ),
            h('div', { style: { padding: '5px 14px', color: C.dim, fontSize: 11.5, borderBottom: `1px solid ${C.border}` } },
              `${t('cacheHit')} ${price.cacheHit ?? '—'} · ${t('input')} ${price.cacheMiss ?? '—'} · ${t('output')} ${price.output ?? '—'}`,
            ),
            h('div', {
              style: {
                display: 'grid', gridTemplateColumns: '72px 1.4fr 96px 96px 96px 88px',
                gap: 8, padding: '5px 14px', color: C.dim, fontSize: 11.5,
                borderBottom: `1px solid ${C.border}`,
              },
            },
              h('span', null, t('time')),
              h('span', null, t('model')),
              h('span', { style: { textAlign: 'right' } }, t('input')),
              h('span', { style: { textAlign: 'right' } }, t('output')),
              h('span', { style: { textAlign: 'right' } }, t('cacheHit')),
              h('span', { style: { textAlign: 'right' } }, t('cost')),
            ),
            (data && data.calls && data.calls.length)
              ? data.calls.map((call, index) => h('div', {
                  key: `${call.at}-${index}`,
                  style: {
                    display: 'grid', gridTemplateColumns: '72px 1.4fr 96px 96px 96px 88px',
                    gap: 8, padding: '4px 14px', fontSize: 12,
                    borderBottom: `1px solid ${C.border}`,
                  },
                },
                  h('span', { style: { color: C.dim } }, fmtTime(call.at)),
                  h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, call.model || '—'),
                  h('span', { style: { textAlign: 'right' } }, call.cacheMiss ?? call.input ?? 0),
                  h('span', { style: { textAlign: 'right' } }, call.output ?? 0),
                  h('span', { style: { textAlign: 'right', color: C.dim } }, call.cacheHit ?? 0),
                  h('span', { style: { textAlign: 'right', fontWeight: 600 } }, money(call.cost, currency)),
                ))
              : h('div', { style: { padding: '22px 14px', color: C.dim, fontSize: 12, textAlign: 'center' } }, t('noCalls')),
          ),

          h('div', { style: { marginTop: 12, display: 'flex', justifyContent: 'space-between', gap: 12, color: C.dim, fontSize: 11.5 } },
            h('span', null, t('approx')),
            h('span', null, data ? `${t('updated')} ${fmtTime(data.generatedAt)}` : ''),
          ),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          ctx.locale.register(NS, { zh: ZH, en: EN })
        } catch {
          try {
            ctx.locale.register(NS, 'zh', ZH)
            ctx.locale.register(NS, 'en', EN)
          } catch {
            /* the built-in dictionary still renders the UI */
          }
        }

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'deepseek-usage-dashboard', order: 70,
        }, (props) => h(DashboardModal, { ...props, ctx })))

        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions', id: 'deepseek-usage', order: 21,
          label: () => translator(ctx)('title'), locale: NS,
        }, (props) => h(HeaderAction, { ...props, ctx })))
      },
    }
  },
})
