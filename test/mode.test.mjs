/**
 * Smoke test for dsh-mode-model-link with a hand-rolled cordis-like ctx.
 * Run: node _probe/mode-model-link.test.mjs
 */
import { apply, inject, name } from '../index.js'

let failures = 0
const ok = (label, condition, extra = '') => {
	if (condition) console.log(`  PASS  ${label}`)
	else { failures += 1; console.log(`  FAIL  ${label}${extra ? ' — ' + extra : ''}`) }
}

function makeCtx({ planActive = false, pending = false, current = undefined, resolveThrows = false, rowConfig = undefined, withEditor = false } = {}) {
	const state = { registered: [], executed: [], selected: [], warnings: [], errors: [], deferred: [], sessionListeners: [], editorEdits: [] }
	const ctx = {
		logger: {
			warn: (m) => state.warnings.push(m),
			error: (m) => state.errors.push(m),
			info: () => {},
		},
		effect: (fn) => fn(),
		on: (event, listener) => { state.sessionListeners.push([event, listener]) },
		get: () => undefined,
		commands: {
			register: (definition) => { state.registered.push(definition); return () => {} },
			execute: async (agent, line) => {
				state.executed.push(line)
				return { commandId: 'cmd-1', result: { kind: 'success', text: 'ok' } }
			},
		},
		sessionProjections: {
			snapshot: () => ({ asOfSeq: 1, values: { plan: { active: planActive, pending } } }),
		},
		agents: { get: () => undefined },
		llm: {
			resolveCallConfig: async () => {
				if (resolveThrows) throw new Error('UNSUPPORTED_REASONING_EFFORT')
				return { provider: 'x', model: 'y' }
			},
		},
	}
	if (withEditor) {
		ctx.get = (service) => (service === 'configEditor' ? {
			entries: () => [{ options: { id: 'mode-model-link', name: 'mode-model-link' } }],
			edit: async (entry, change) => {
				state.editorEdits.push({ entry, next: change(rowConfig, rowConfig) })
			},
		} : undefined)
	}
	state.ctx = ctx
	state.agent = {
		session: { id: 's1', header: {}, append: (type, data) => state.appended?.push([type, data]) },
		model: { current: () => current, select: (sel) => state.selected.push(sel) },
	}
	return state
}

const config = {
	plan: { provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high' },
	build: { provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'low' },
}
const commandOf = (state) => state.registered.find((d) => d.name === 'mode')

console.log('plugin identity')
ok('name export', name === 'dsh-mode-model-link')
ok('inject list', inject.includes('commands') && inject.includes('sessionProjections') && inject.includes('agents') && inject.includes('llm'))

console.log('\nbuild -> plan (toggle)')
{
	const s = makeCtx({ planActive: false })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	ok('command "mode" registered', cmd !== undefined)
	ok('description present', typeof cmd?.description === 'string' && cmd.description.length > 0)
	const result = await cmd.handler({ agent: s.agent, rawInput: '', signal: new AbortController().signal })
	ok('result success', result.kind === 'success', JSON.stringify(result))
	ok('ran /plan', JSON.stringify(s.executed) === JSON.stringify(['/plan']), JSON.stringify(s.executed))
	ok('selected plan model', s.selected[0]?.model === 'deepseek-v4-pro', JSON.stringify(s.selected))
	ok('text names plan', /plan mode · opencode-go\/deepseek-v4-pro · high/.test(result.text), result.text)
}

console.log('\nplan -> build (toggle)')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	const result = await cmd.handler({ agent: s.agent, rawInput: '  ', signal: new AbortController().signal })
	ok('result success', result.kind === 'success', JSON.stringify(result))
	ok('ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
	ok('selected build model', s.selected[0]?.model === 'deepseek-v4.1-flash', JSON.stringify(s.selected))
}

console.log('\nno-op when mode already matches')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	await cmd.handler({ agent: s.agent, rawInput: 'plan', signal: new AbortController().signal })
	ok('did not re-run /plan', s.executed.length === 0, JSON.stringify(s.executed))
	ok('still selects the model', s.selected.length === 1)
}

console.log('\nexplicit arguments')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	const r = await cmd.handler({ agent: s.agent, rawInput: 'build', signal: new AbortController().signal })
	ok('build arg -> success', r.kind === 'success')
	ok('build arg ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
	const bad = await cmd.handler({ agent: s.agent, rawInput: 'nonsense', signal: new AbortController().signal })
	ok('bad arg -> error result', bad.kind === 'error' && bad.text.includes('nonsense'), JSON.stringify(bad))
}

console.log('\npending selection counts as effective')
{
	// active=false, pending=true => the next step lands in plan mode => toggle must go to build.
	const s = makeCtx({ planActive: false, pending: true })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	await cmd.handler({ agent: s.agent, rawInput: '', signal: new AbortController().signal })
	ok('pending plan -> ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
}

console.log('\ninvalid model is rejected before writing anything')
{
	const s = makeCtx({ planActive: false, resolveThrows: true })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	const r = await cmd.handler({ agent: s.agent, rawInput: 'plan', signal: new AbortController().signal })
	ok('error result', r.kind === 'error', JSON.stringify(r))
	ok('did not touch plan', s.executed.length === 0)
	ok('did not select a model', s.selected.length === 0)
}

console.log('\nbad config is inert, not fatal')
{
	const s = makeCtx({})
	apply(s.ctx, { plan: { provider: 'p' }, build: config.build })
	ok('logged an error', s.errors.length === 1, JSON.stringify(s.errors))
	ok('registered nothing', s.registered.length === 0)
}

console.log('\nobserver keeps the pair in sync')
{
	const s = makeCtx({ planActive: false, current: { provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'low' } })
	apply(s.ctx, config)
	const listener = s.sessionListeners[0][1]
	ok('listener installed on session/event', s.sessionListeners[0][0] === 'session/event')
	s.ctx.agents.get = () => s.agent
	// The chip appended plan/mode — the projection now reports active plan mode.
	s.ctx.sessionProjections.snapshot = () => ({ asOfSeq: 2, values: { plan: { active: true, pending: false } } })
	listener({ id: 's1', header: {} }, { type: 'plan/mode', data: { active: true } })
	ok('nothing applied synchronously', s.selected.length === 0)
	await new Promise((resolve) => setTimeout(resolve, 5))
	ok('deferred sync selected the plan model', s.selected[0]?.model === 'deepseek-v4-pro', JSON.stringify(s.selected))
	ok('did not re-run /plan', s.executed.length === 0, JSON.stringify(s.executed))
}

console.log('\nobserver skips subagent sessions and unchanged routes')
{
	const s = makeCtx({ planActive: true, current: { provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high' } })
	apply(s.ctx, config)
	const listener = s.sessionListeners[0][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 'child', header: { parentSession: 's1' } }, { type: 'plan/mode', data: { active: true } })
	listener({ id: 's1', header: {} }, { type: 'plan/mode', data: { active: true } })
	await new Promise((resolve) => setTimeout(resolve, 5))
	ok('subagent ignored + already-paired route ignored', s.selected.length === 0, JSON.stringify(s.selected))
}

console.log('\n/mode pin persists the composer model through configEditor')
{
	const current = { provider: 'opencode-go', model: 'glm-5.2' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await commandOf(s).handler({ agent: s.agent, rawInput: 'pin plan', signal: new AbortController().signal })
	ok('pin succeeds', r.kind === 'success', JSON.stringify(r))
	ok('pin text names the target', /plan .*opencode-go\/glm-5\.2/.test(r.text), r.text)
	ok('editor edit recorded', s.editorEdits.length === 1, JSON.stringify(s.editorEdits))
	ok('plan key replaced', s.editorEdits[0]?.next?.plan?.model === 'glm-5.2', JSON.stringify(s.editorEdits[0]?.next))
	ok('build key preserved', s.editorEdits[0]?.next?.build?.model === 'deepseek-v4.1-flash')
	ok('did not re-select the model', s.selected.length === 0)
}

console.log('\n/mode pin without an argument follows the effective mode')
{
	const current = { provider: 'opencode-go', model: 'kimi-k2', reasoningEffort: 'low' }
	const s = makeCtx({ planActive: false, current, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await commandOf(s).handler({ agent: s.agent, rawInput: 'pin', signal: new AbortController().signal })
	ok('pin succeeds', r.kind === 'success', JSON.stringify(r))
	ok('pinned the build key', s.editorEdits[0]?.next?.build?.model === 'kimi-k2', JSON.stringify(s.editorEdits))
	ok('reasoning effort carried over', s.editorEdits[0]?.next?.build?.reasoningEffort === 'low')
}

console.log('\n/mode reset hands back the inherited config')
{
	const s = makeCtx({ planActive: true, current: { provider: 'x', model: 'y' }, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await commandOf(s).handler({ agent: s.agent, rawInput: 'reset', signal: new AbortController().signal })
	ok('reset succeeds', r.kind === 'success', JSON.stringify(r))
	ok('reset writes the inherited value', s.editorEdits[0]?.next === config)
}

console.log('\npin without configEditor fails cleanly')
{
	const s = makeCtx({ planActive: true, current: { provider: 'x', model: 'y' } })
	apply(s.ctx, config)
	const r = await commandOf(s).handler({ agent: s.agent, rawInput: 'pin plan', signal: new AbortController().signal })
	ok('pin errors', r.kind === 'error', JSON.stringify(r))
	ok('error names the missing service', /configEditor/.test(r.text), r.text)
	ok('nothing selected', s.selected.length === 0)
}

console.log('\ninvalid pin target is rejected without writing')
{
	const s = makeCtx({ planActive: true, current: { provider: 'x', model: 'y' }, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await commandOf(s).handler({ agent: s.agent, rawInput: 'pin nonsense', signal: new AbortController().signal })
	ok('errors', r.kind === 'error', JSON.stringify(r))
	ok('nothing written', s.editorEdits.length === 0)
}

console.log('\nautoPin persists a manual pick (opt-in)')
{
	const current = { provider: 'opencode-go', model: 'glm-5.2' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: config })
	apply(s.ctx, { ...config, autoPin: true })
	const listener = s.sessionListeners.filter(([event]) => event === 'session/event')[1][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 's1', header: {} }, { type: 'model/selection', data: {} })
	await new Promise((resolve) => setTimeout(resolve, 5))
	ok('manual pick pinned the plan default', s.editorEdits[0]?.next?.plan?.model === 'glm-5.2', JSON.stringify(s.editorEdits))
}

console.log('\nautoPin ignores a pick that already is the mode default')
{
	const current = { provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: config })
	apply(s.ctx, { ...config, autoPin: true })
	const listener = s.sessionListeners.filter(([event]) => event === 'session/event')[1][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 's1', header: {} }, { type: 'model/selection', data: {} })
	await new Promise((resolve) => setTimeout(resolve, 5))
	ok('wrote nothing', s.editorEdits.length === 0, JSON.stringify(s.editorEdits))
}

console.log('')
if (failures > 0) { console.log(`${failures} FAILURE(S)`); process.exit(1) }
console.log('all checks passed')
