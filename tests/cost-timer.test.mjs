// Regression guard for plugin-owned long-lived timers.
//
// Plugins must not arm ref'd intervals: a recurring timer is a host-lifetime
// resource that delays process exit no matter which front end is driving the
// host. tool-cost used to own a 6-hour price-refresh interval and now pulls the
// price table exactly once at startup, so this test pins that down.
//
// 2026-12-03: the self-built desktop shell (and with it the 7 s exit guard and
// the globalThis child registry) has been removed. The official DSH desktop
// front end enforces its own shutdown deadline (3 s on quit, 10 s on in-app
// update, escalating SIGTERM → SIGKILL), so this suite no longer asserts
// anything about child tracking or shutdown listeners.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHook } from 'node:async_hooks'

import { apply as applyCost } from '../dist/tool-cost.js'

test('tool-cost owns no periodic timer (a ref interval delays process exit)', async () => {
  const live = new Map()
  const hook = createHook({
    init(id, type) {
      if (type === 'Timeout') live.set(id, new Error().stack)
    },
    destroy(id) {
      live.delete(id)
    },
  })
  hook.enable()

  const disposers = []
  const ctx = {
    effect: (fn) => {
      disposers.push(fn())
    },
    tools: { register: () => {} },
  }

  // Stack frames from this plugin, excluding undici's own keep-alive timers
  // (which are chained through the startup fetch but time out on their own).
  const pluginTimers = () =>
    [...live.values()].filter((stack) => stack.includes('tool-cost') && !stack.includes('undici'))

  try {
    applyCost(ctx, {
      // Point at a closed local port so the one startup refresh fails instantly
      // and the test never touches the network.
      litellmUrl: 'http://127.0.0.1:1/model_prices_and_context_window.json',
      windows: [],
    })
    await new Promise((resolve) => setImmediate(resolve))

    assert.equal(pluginTimers().length, 0, 'no price-refresh timer is armed')
    assert.equal(disposers.length, 1, 'the plugin still registers its disposal hook')

    disposers[0]()
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(pluginTimers().length, 0, 'disposal leaves no timer behind')
  } finally {
    hook.disable()
  }
})
