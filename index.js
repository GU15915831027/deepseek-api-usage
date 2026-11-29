/**
 * Host half of @local/deepseek-usage.
 *
 * - Reads the signed-in DeepSeek account wallet balances through `deepseekAccount`.
 * - Observes every streaming model call on `llm/stream`, folds its token usage into a
 *   persistent per-call ledger, and estimates each call's cost from a configurable
 *   price table.
 * - Serves the aggregated snapshot to the browser half on a local HTTP route.
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const inject = ['webServer']

const DEFAULT_PRICES = {
  'deepseek-flash': { cacheHit: 0.05, cacheMiss: 0.5, output: 2 },
  'deepseek-chat': { cacheHit: 0.2, cacheMiss: 2, output: 3 },
  'deepseek-reasoner': { cacheHit: 0.2, cacheMiss: 2, output: 3 },
  default: { cacheHit: 0.2, cacheMiss: 2, output: 3 },
}

const MAX_CALLS = 400
const MAX_DAYS = 60
const BALANCE_TTL_MS = 20_000
const ROUTE_PATH = '/dsh-usage'
const STATE_VERSION = 1

function emptyState() {
  return {
    version: STATE_VERSION,
    totalCost: 0,
    totalCalls: 0,
    totalInput: 0,
    totalOutput: 0,
    totalCacheHit: 0,
    sessions: {},
    daily: {},
    calls: [],
    updatedAt: 0,
  }
}

function dayKey(at) {
  const d = new Date(at)
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

function number(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function pickPrice(model, overrides) {
  const table = { ...DEFAULT_PRICES, ...(overrides || {}) }
  const key = String(model || '').toLowerCase()
  const candidates = Object.keys(table).filter((id) => id !== 'default').sort((a, b) => b.length - a.length)
  for (const id of candidates) {
    const lower = id.toLowerCase()
    if (key === lower || key.startsWith(lower)) return table[id]
  }
  return table.default
}

/**
 * Split a provider's usage into billable categories.
 *
 * `inputTokens` may already include the cached prefix (OpenAI-style), or may name only
 * the non-cached remainder (Anthropic-style, and what the DeepSeek adapter reports).
 * When the total is available, pick the interpretation that reconstructs it.
 */
function splitUsage(usage) {
  const input = number(usage.inputTokens)
  const cacheHit = number(usage.cacheReadTokens)
  const output = number(usage.outputTokens)
  const total = number(usage.totalTokens)
  let cacheMiss
  if (total > 0) {
    const withoutCache = input + cacheHit + output
    const withCache = input + output
    cacheMiss = Math.abs(total - withoutCache) <= Math.abs(total - withCache)
      ? input
      : Math.max(0, input - cacheHit)
  } else {
    cacheMiss = input < cacheHit ? input : Math.max(0, input - cacheHit)
  }
  return { cacheHit, cacheMiss, input: cacheMiss + cacheHit, output }
}

function costOf(usage, price) {
  const split = splitUsage(usage)
  const cost = (split.cacheHit * number(price.cacheHit) + split.cacheMiss * number(price.cacheMiss) + split.output * number(price.output)) / 1_000_000
  return { ...split, cost }
}

function normalizeState(raw) {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const state = { ...base }
  for (const key of ['totalCost', 'totalCalls', 'totalInput', 'totalOutput', 'totalCacheHit']) {
    state[key] = number(raw[key])
  }
  if (raw.sessions && typeof raw.sessions === 'object') state.sessions = raw.sessions
  if (raw.daily && typeof raw.daily === 'object') state.daily = raw.daily
  if (Array.isArray(raw.calls)) state.calls = raw.calls.slice(-MAX_CALLS)
  state.version = STATE_VERSION
  return state
}

export function apply(ctx, config) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const dataDir = path.join(home, 'deepseek-usage')
  const dataFile = path.join(dataDir, 'stats.json')
  const prices = (config && config.prices) || {}
  const currency = (config && config.currency) || 'CNY'

  let state = emptyState()
  try {
    if (fs.existsSync(dataFile)) state = normalizeState(JSON.parse(fs.readFileSync(dataFile, 'utf8')))
  } catch {
    state = emptyState()
  }

  let writeTimer = null
  let writing = false
  let disposed = false
  const saveNow = () => {
    if (writing) return
    writing = true
    state.updatedAt = Date.now()
    try {
      fs.mkdirSync(dataDir, { recursive: true })
      const body = JSON.stringify(state)
      fs.promises.writeFile(dataFile, body, 'utf8').catch(() => {}).finally(() => { writing = false })
    } catch {
      writing = false
    }
  }
  const scheduleSave = () => {
    if (writeTimer) return
    writeTimer = setTimeout(() => {
      writeTimer = null
      saveNow()
    }, 800)
    if (typeof writeTimer.unref === 'function') writeTimer.unref()
  }

  const recordCall = (options, usage) => {
    const price = pickPrice(options && options.model, prices)
    const fold = costOf(usage, price)
    const at = Date.now()
    const sessionId = options && options.sessionId ? String(options.sessionId) : ''
    const model = (options && options.model) || 'unknown'
    const provider = (options && options.provider) || 'unknown'

    state.totalCalls += 1
    state.totalCost += fold.cost
    state.totalInput += fold.input
    state.totalOutput += fold.output
    state.totalCacheHit += fold.cacheHit

    const session = state.sessions[sessionId] || { cost: 0, calls: 0, input: 0, output: 0, cacheHit: 0 }
    session.cost += fold.cost
    session.calls += 1
    session.input += fold.input
    session.output += fold.output
    session.cacheHit += fold.cacheHit
    state.sessions[sessionId] = session

    const day = dayKey(at)
    const daily = state.daily[day] || { cost: 0, calls: 0 }
    daily.cost += fold.cost
    daily.calls += 1
    state.daily[day] = daily
    const days = Object.keys(state.daily).sort()
    while (days.length > MAX_DAYS) delete state.daily[days.shift()]

    state.calls.push({
      at,
      sessionId,
      provider,
      model,
      input: fold.input,
      output: fold.output,
      cacheHit: fold.cacheHit,
      cacheMiss: fold.cacheMiss,
      cost: fold.cost,
    })
    if (state.calls.length > MAX_CALLS) state.calls = state.calls.slice(-MAX_CALLS)
    scheduleSave()
  }

  ctx.on('llm/stream', async function* observeUsage(options, next) {
    let usage = null
    try {
      for await (const chunk of next()) {
        if (chunk && chunk.type === 'usage' && chunk.usage) usage = chunk.usage
        yield chunk
      }
    } finally {
      if (usage && !disposed) {
        try {
          recordCall(options, usage)
        } catch {
          /* never break the model stream because bookkeeping failed */
        }
      }
    }
  })

  let balanceCache = { at: 0, value: null }
  const readBalance = async (force) => {
    const now = Date.now()
    if (!force && balanceCache.value && now - balanceCache.at < BALANCE_TTL_MS) return balanceCache.value
    const account = ctx.get('deepseekAccount')
    if (!account || typeof account.getBalance !== 'function') {
      const value = { status: 'unavailable' }
      balanceCache = { at: now, value }
      return value
    }
    try {
      const result = await account.getBalance({
        version: '1.0.0',
        locale: 'zh-CN',
        timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
      })
      let value
      if (!result) value = { status: 'signed-out' }
      else if (result.status === 'ready') value = { status: 'ready', wallets: result.value || [], bonusWallets: result.bonusWallets || [] }
      else value = { status: 'failed' }
      balanceCache = { at: now, value }
      return value
    } catch (error) {
      const value = { status: 'failed', message: String((error && error.message) || error) }
      balanceCache = { at: now, value }
      return value
    }
  }

  const aggregate = (sessionId) => {
    const day = state.daily[dayKey(Date.now())] || { cost: 0, calls: 0 }
    const session = state.sessions[sessionId] || { cost: 0, calls: 0, input: 0, output: 0, cacheHit: 0 }
    return {
      totalCost: state.totalCost,
      totalCalls: state.totalCalls,
      totalInput: state.totalInput,
      totalOutput: state.totalOutput,
      totalCacheHit: state.totalCacheHit,
      todayCost: day.cost,
      todayCalls: day.calls,
      sessionCost: session.cost,
      sessionCalls: session.calls,
      sessionInput: session.input,
      sessionOutput: session.output,
      sessionCacheHit: session.cacheHit,
    }
  }

  const route = {
    kind: 'prefix',
    path: ROUTE_PATH,
    handler: async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        if (!url.pathname.startsWith(ROUTE_PATH)) {
          res.statusCode = 404
          res.end(JSON.stringify({ ok: false, error: 'not-found' }))
          return
        }
        const sessionId = url.searchParams.get('session') || ''
        const force = url.searchParams.get('refresh') === '1'
        const balance = await readBalance(force)
        const recent = state.calls.slice(-60).reverse()
        const body = {
          ok: true,
          currency,
          balance,
          stats: aggregate(sessionId),
          calls: recent,
          prices: { ...DEFAULT_PRICES, ...prices },
          updatedAt: state.updatedAt,
          generatedAt: Date.now(),
        }
        res.statusCode = 200
        res.end(JSON.stringify(body))
      } catch (error) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ ok: false, error: String((error && error.message) || error) }))
      }
    },
  }

  ctx.effect(() => {
    const dispose = ctx.webServer.register(route)
    return () => {
      disposed = true
      if (writeTimer) clearTimeout(writeTimer)
      writeTimer = null
      dispose()
    }
  })
}
