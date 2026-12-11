/**
 * Smoke test for dsh-model-per-mode with a hand-rolled cordis-like ctx.
 * Run: npm test
 *
 * Covers the legacy two-key config, the named `modes` config, the `/mode` verbs,
 * the plan/build observer, the opt-in autoPin observer, the JSON API the client
 * picker reads, and the client bundle's slot registration.
 */
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

import { API, apply, inject, name, normalizeConfig } from '../index.js'

let failures = 0
const ok = (label, condition, extra = '') => {
	if (condition) console.log(`  PASS  ${label}`)
	else { failures += 1; console.log(`  FAIL  ${label}${extra ? ' — ' + extra : ''}`) }
}

function makeCtx({ planActive = false, pending = false, current = undefined, resolveThrows = false, rowConfig = undefined, withEditor = false, withWeb = false } = {}) {
	const state = { registered: [], executed: [], selected: [], warnings: [], errors: [], deferred: [], sessionListeners: [], editorEdits: [], routes: {} }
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
			listProviders: () => [{ id: 'opencode-go', name: 'OpenCode Go' }, { id: 'moonshot', name: 'Moonshot' }],
			listModels: async (id) => (id === 'opencode-go'
				? [{ id: 'deepseek-v4-pro' }, { id: 'deepseek-v4.1-flash' }, { id: 'glm-5.2' }]
				: ['kimi-k2']),
		},
	}
	if (withEditor) {
		ctx.get = (service) => (service === 'configEditor' ? {
			entries: () => [{ options: { id: 'model-per-mode', name: 'model-per-mode' } }],
			edit: async (entry, change) => {
				state.editorEdits.push({ entry, next: change(rowConfig, rowConfig) })
			},
		} : undefined)
	}
	if (withWeb) {
		ctx.inject = (deps, callback) => callback({
			effect: (fn) => fn(),
			webServer: {
				register: (route) => { state.routes[route.path] = route.handler; return () => {} },
			},
		})
	}
	state.ctx = ctx
	state.agent = {
		session: { id: 's1', header: {}, append: (type, data) => state.appended?.push([type, data]) },
		model: { current: () => current, select: (sel) => state.selected.push(sel) },
	}
	return state
}

/** Invoke one registered JSON route and return `{ status, body }`. */
async function callRoute(handler, { url, body } = {}) {
	const req = body === undefined
		? Object.assign(Readable.from([]), { url })
		: Object.assign(Readable.from([Buffer.from(JSON.stringify(body), 'utf8')]), { url })
	const res = {
		headersSent: false,
		status: 0,
		text: '',
		writeHead(code) { this.status = code; this.headersSent = true; return this },
		end(text) { this.text = String(text ?? ''); this.headersSent = true },
	}
	await handler(req, res)
	return { status: res.status, body: res.text === '' ? undefined : JSON.parse(res.text) }
}

const config = {
	plan: { provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high' },
	build: { provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'low' },
}

const multi = {
	modes: {
		'plan-deep': { plan: true, provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high' },
		'plan-cheap': { plan: true, provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
		'build-fast': { plan: false, provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'low' },
		'build-strong': { plan: false, provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'low' },
	},
	defaultPlan: 'plan-deep',
	defaultBuild: 'build-fast',
}

const commandOf = (state) => state.registered.find((d) => d.name === 'mode')
const handlerOf = (state, input) => commandOf(state).handler({ agent: state.agent, rawInput: input, signal: new AbortController().signal })
const flush = () => new Promise((resolve) => setTimeout(resolve, 5))

console.log('plugin identity')
ok('name export', name === 'dsh-model-per-mode')
ok('inject list', inject.includes('commands') && inject.includes('sessionProjections') && inject.includes('agents') && inject.includes('llm'))
ok('api prefix', API === '/dsh-model-per-mode/api/')

console.log('\nconfig: legacy two-key form still reads as two modes')
{
	const normal = normalizeConfig(config)
	ok('two modes', normal.modes.size === 2, String(normal.modes.size))
	ok('plan mode keeps its flag', normal.modes.get('plan')?.plan === true)
	ok('build mode keeps its flag', normal.modes.get('build')?.plan === false)
	ok('defaults name them', normal.defaults.true === 'plan' && normal.defaults.false === 'build')
	ok('autoPin defaults to off', normal.autoPin === false)
	ok('chip defaults to the composer', normal.chipPlacement === 'composer', String(normal.chipPlacement))
}

console.log('\nconfig: named modes, explicit and implicit defaults')
{
	const normal = normalizeConfig(multi)
	ok('four modes', normal.modes.size === 4, String(normal.modes.size))
	ok('explicit defaults', normal.defaults.true === 'plan-deep' && normal.defaults.false === 'build-fast')
	const implicit = normalizeConfig({ modes: multi.modes })
	ok('first matching mode is the default', implicit.defaults.true === 'plan-deep' && implicit.defaults.false === 'build-fast')
	const oneSided = normalizeConfig({ modes: { only: { plan: true, provider: 'p', model: 'm' } } })
	ok('a missing flag has no default', oneSided.defaults.false === undefined)
}

console.log('\nconfig: bad rows are rejected with a precise message')
{
	const throws = (row) => {
		try { normalizeConfig(row); return '' } catch (error) { return error instanceof Error ? error.message : String(error) }
	}
	ok('missing model', /config.modes\["x"\]\.model must be a non-empty string/.test(throws({ modes: { x: { plan: true, provider: 'p' } } })))
	ok('missing plan flag', /config\.modes\["x"\]\.plan must be true/.test(throws({ modes: { x: { provider: 'p', model: 'm' } } })))
	ok('bad mode id', /mode id may only contain/.test(throws({ modes: { '-bad': { plan: true, provider: 'p', model: 'm' } } })))
	ok('empty modes map', /at least one mode/.test(throws({ modes: {} })))
	ok('default naming an unknown mode', /config\.defaultPlan names "nope"/.test(throws({ modes: multi.modes, defaultPlan: 'nope' })))
	ok('default naming a mode of the wrong flag', /not a plan mode/.test(throws({ modes: multi.modes, defaultPlan: 'build-fast' })))
	ok('legacy row missing build', /config\.build/.test(throws({ plan: config.plan })))
	ok('bad chip placement', /config\.chipPlacement must be one of/.test(throws({ modes: multi.modes, chipPlacement: 'sideways' })))
	ok('header chip placement accepted', normalizeConfig({ modes: multi.modes, chipPlacement: 'header' }).chipPlacement === 'header')
	ok('both chip placements accepted', normalizeConfig({ modes: multi.modes, chipPlacement: 'both' }).chipPlacement === 'both')
}

console.log('\nbuild -> plan (toggle, legacy config)')
{
	const s = makeCtx({ planActive: false })
	apply(s.ctx, config)
	const cmd = commandOf(s)
	ok('command "mode" registered', cmd !== undefined)
	ok('description present', typeof cmd?.description === 'string' && cmd.description.length > 0)
	ok('hint names the real ids', cmd?.input?.hint?.includes('plan') && cmd?.input?.hint?.includes('build'), cmd?.input?.hint)
	const result = await handlerOf(s, '')
	ok('result success', result.kind === 'success', JSON.stringify(result))
	ok('ran /plan', JSON.stringify(s.executed) === JSON.stringify(['/plan']), JSON.stringify(s.executed))
	ok('selected plan model', s.selected[0]?.model === 'deepseek-v4-pro', JSON.stringify(s.selected))
	ok('text names plan', /plan mode · plan · opencode-go\/deepseek-v4-pro · high/.test(result.text), result.text)
}

console.log('\nplan -> build (toggle, legacy config)')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	const result = await handlerOf(s, '  ')
	ok('result success', result.kind === 'success', JSON.stringify(result))
	ok('ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
	ok('selected build model', s.selected[0]?.model === 'deepseek-v4.1-flash', JSON.stringify(s.selected))
}

console.log('\nno-op when mode already matches')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	await handlerOf(s, 'plan')
	ok('did not re-run /plan', s.executed.length === 0, JSON.stringify(s.executed))
	ok('still selects the model', s.selected.length === 1)
}

console.log('\nexplicit arguments')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	const r = await handlerOf(s, 'build')
	ok('build arg -> success', r.kind === 'success')
	ok('build arg ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
	const bad = await handlerOf(s, 'nonsense')
	ok('bad arg -> error result', bad.kind === 'error' && bad.text.includes('nonsense'), JSON.stringify(bad))
	ok('bad arg lists the mode ids', bad.text.includes('plan, build'), bad.text)
	ok('bad arg shows the full mode list', /plan:\s*\n\s+.*\(id: plan\)/.test(bad.text), bad.text)
}

console.log('\nnamed modes: pick a non-default plan mode')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, multi)
	const r = await handlerOf(s, 'plan-cheap')
	ok('success', r.kind === 'success', JSON.stringify(r))
	ok('did not re-run /plan', s.executed.length === 0, JSON.stringify(s.executed))
	ok('selected the cheap plan model', s.selected[0]?.model === 'deepseek-v4.1-flash', JSON.stringify(s.selected))
	ok('text names the mode id', /plan mode · plan-cheap/.test(r.text), r.text)
}

console.log('\nnamed modes: a display name selects the mode too')
{
	const labelledMulti = {
		...multi,
		modes: {
			...multi.modes,
			'plan-cheap': { ...multi.modes['plan-cheap'], label: 'Quick plan' },
			'plan-deep': { ...multi.modes['plan-deep'], label: 'Deep plan' },
		},
	}
	for (const [input, expected] of [
		['Quick plan', 'deepseek-v4.1-flash'],
		['quick_plan', 'deepseek-v4.1-flash'],
		['DEEP PLAN', 'deepseek-v4-pro'],
		['Deep plan', 'deepseek-v4-pro'],
	]) {
		const s = makeCtx({ planActive: true })
		apply(s.ctx, labelledMulti)
		const r = await handlerOf(s, input)
		ok(`"${input}" selects the labelled mode`, r.kind === 'success' && s.selected[0]?.model === expected, `${r.text} ${JSON.stringify(s.selected)}`)
	}
	const hintState = makeCtx({ planActive: true })
	apply(hintState.ctx, labelledMulti)
	const hint = commandOf(hintState).input.hint
	ok('hint lists every configured id', ['plan-deep', 'plan-cheap', 'build-fast', 'build-strong'].every((id) => hint.includes(id)), hint)
}

console.log('\nambiguous display names are refused without switching')
{
	const ambiguous = {
		modes: {
			'plan-a': { plan: true, provider: 'p', model: 'a', label: 'Quick plan' },
			'plan-b': { plan: true, provider: 'p', model: 'b', label: 'Quick_plan' },
		},
	}
	const s = makeCtx({ planActive: true })
	apply(s.ctx, ambiguous)
	const r = await handlerOf(s, 'Quick plan')
	ok('errors on ambiguity', r.kind === 'error' && /several modes/.test(r.text), r.text)
	ok('lists both candidate ids', r.text.includes('plan-a') && r.text.includes('plan-b'), r.text)
	ok('nothing selected', s.selected.length === 0)
}

console.log('\nnamed modes: pick a build mode, flag follows')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, multi)
	const r = await handlerOf(s, 'build-strong')
	ok('success', r.kind === 'success', JSON.stringify(r))
	ok('ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
	ok('selected build-strong', s.selected[0]?.model === 'deepseek-v4-pro' && s.selected[0]?.reasoningEffort === 'low', JSON.stringify(s.selected))
}

console.log('\nnamed modes: /mode plan and /mode build mean the default of the flag')
{
	const s = makeCtx({ planActive: false })
	apply(s.ctx, multi)
	await handlerOf(s, 'plan')
	ok('landed in defaultPlan', s.selected[0]?.model === 'deepseek-v4-pro' && s.selected[0]?.reasoningEffort === 'high', JSON.stringify(s.selected))
	ok('ran /plan once', s.executed.length === 1, JSON.stringify(s.executed))
}

console.log('\n/mode list marks defaults and the current mode')
{
	const current = { provider: 'opencode-go', model: 'deepseek-v4.1-flash' }
	const s = makeCtx({ planActive: true, current })
	apply(s.ctx, multi)
	const r = await handlerOf(s, 'list')
	ok('success', r.kind === 'success', JSON.stringify(r))
	ok('lists all four ids', ['plan-deep', 'plan-cheap', 'build-fast', 'build-strong'].every((id) => r.text.includes(id)), r.text)
	ok('marks the current mode', /plan-cheap  \[current\]/.test(r.text) || /plan-cheap[\s\S]*current/.test(r.text), r.text)
	ok('marks the default', /plan-deep[\s\S]*default/.test(r.text), r.text)
	ok('groups by flag', /plan:/.test(r.text) && /build:/.test(r.text), r.text)
	ok('shows the model route for each mode', /opencode-go\/deepseek-v4-pro · high/.test(r.text), r.text)
	const help = await handlerOf(s, 'help')
	ok('/mode help is an alias of list', help.kind === 'success' && help.text === r.text, help.text)
}

console.log('\n/mode list without an agent is fine, but /mode still needs one')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, multi)
	const r = await commandOf(s).handler({ agent: undefined, rawInput: '', signal: new AbortController().signal })
	ok('errors without an agent', r.kind === 'error' && /needs an agent session/.test(r.text), JSON.stringify(r))
}

console.log('\npending selection counts as effective')
{
	// active=false, pending=true => the next step lands in plan mode => toggle must go to build.
	const s = makeCtx({ planActive: false, pending: true })
	apply(s.ctx, config)
	await handlerOf(s, '')
	ok('pending plan -> ran /plan off', JSON.stringify(s.executed) === JSON.stringify(['/plan off']), JSON.stringify(s.executed))
}

console.log('\ninvalid model is rejected before writing anything')
{
	const s = makeCtx({ planActive: false, resolveThrows: true })
	apply(s.ctx, config)
	const r = await handlerOf(s, 'plan')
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
	apply(s.ctx, multi)
	const listener = s.sessionListeners[0][1]
	ok('listener installed on session/event', s.sessionListeners[0][0] === 'session/event')
	s.ctx.agents.get = () => s.agent
	// The chip appended plan/mode — the projection now reports active plan mode.
	s.ctx.sessionProjections.snapshot = () => ({ asOfSeq: 2, values: { plan: { active: true, pending: false } } })
	listener({ id: 's1', header: {} }, { type: 'plan/mode', data: { active: true } })
	ok('nothing applied synchronously', s.selected.length === 0)
	await flush()
	ok('deferred sync selected the default plan mode', s.selected[0]?.model === 'deepseek-v4-pro', JSON.stringify(s.selected))
	ok('did not re-run /plan', s.executed.length === 0, JSON.stringify(s.executed))
}

console.log('\nobserver leaves a named mode of the same flag alone')
{
	// Already on plan-cheap (a plan mode), and the flag is reported as plan.
	const s = makeCtx({ planActive: true, current: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } })
	apply(s.ctx, multi)
	const listener = s.sessionListeners[0][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 's1', header: {} }, { type: 'plan/mode', data: { active: true } })
	await flush()
	ok('no model change', s.selected.length === 0, JSON.stringify(s.selected))
}

console.log('\nobserver skips subagent sessions')
{
	const s = makeCtx({ planActive: true })
	apply(s.ctx, config)
	const listener = s.sessionListeners[0][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 'child', header: { parentSession: 's1' } }, { type: 'plan/mode', data: { active: false } })
	await flush()
	ok('subagent ignored', s.selected.length === 0, JSON.stringify(s.selected))
}

console.log('\n/mode pin persists the composer model through configEditor')
{
	const current = { provider: 'opencode-go', model: 'glm-5.2' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await handlerOf(s, 'pin plan')
	ok('pin succeeds', r.kind === 'success', JSON.stringify(r))
	ok('pin text names the target', /pinned plan · opencode-go\/glm-5\.2/.test(r.text), r.text)
	ok('editor edit recorded', s.editorEdits.length === 1, JSON.stringify(s.editorEdits))
	ok('legacy row migrated to modes', s.editorEdits[0]?.next?.modes !== undefined && s.editorEdits[0]?.next?.plan === undefined, JSON.stringify(s.editorEdits[0]?.next))
	ok('plan key replaced', s.editorEdits[0]?.next?.modes?.plan?.model === 'glm-5.2', JSON.stringify(s.editorEdits[0]?.next))
	ok('plan flag preserved', s.editorEdits[0]?.next?.modes?.plan?.plan === true)
	ok('build key preserved', s.editorEdits[0]?.next?.modes?.build?.model === 'deepseek-v4.1-flash')
	ok('did not re-select the model', s.selected.length === 0)
}

console.log('\n/mode pin without an argument follows the effective mode')
{
	const current = { provider: 'opencode-go', model: 'kimi-k2', reasoningEffort: 'low' }
	const s = makeCtx({ planActive: false, current, withEditor: true, rowConfig: multi })
	apply(s.ctx, multi)
	const r = await handlerOf(s, 'pin')
	ok('pin succeeds', r.kind === 'success', JSON.stringify(r))
	ok('pinned the build default', s.editorEdits[0]?.next?.modes?.['build-fast']?.model === 'kimi-k2', JSON.stringify(s.editorEdits))
	ok('reasoning effort carried over', s.editorEdits[0]?.next?.modes?.['build-fast']?.reasoningEffort === 'low')
	ok('the plan flag survived the round trip', s.editorEdits[0]?.next?.modes?.['build-fast']?.plan === false)
}

console.log('\n/mode pin accepts an explicit named mode')
{
	const current = { provider: 'opencode-go', model: 'glm-5.2' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: multi })
	apply(s.ctx, multi)
	const r = await handlerOf(s, 'pin plan-cheap')
	ok('success', r.kind === 'success', JSON.stringify(r))
	ok('retargeted plan-cheap only', s.editorEdits[0]?.next?.modes?.['plan-cheap']?.model === 'glm-5.2')
	ok('plan-deep untouched', s.editorEdits[0]?.next?.modes?.['plan-deep']?.model === 'deepseek-v4-pro')
	ok('defaults untouched', s.editorEdits[0]?.next?.defaultPlan === 'plan-deep')
}

console.log('\n/mode reset hands back the inherited config')
{
	const s = makeCtx({ planActive: true, current: { provider: 'x', model: 'y' }, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await handlerOf(s, 'reset')
	ok('reset succeeds', r.kind === 'success', JSON.stringify(r))
	ok('reset writes the inherited value', s.editorEdits[0]?.next === config)
}

console.log('\npin without configEditor fails cleanly')
{
	const s = makeCtx({ planActive: true, current: { provider: 'x', model: 'y' } })
	apply(s.ctx, config)
	const r = await handlerOf(s, 'pin plan')
	ok('pin errors', r.kind === 'error', JSON.stringify(r))
	ok('error names the missing service', /configEditor/.test(r.text), r.text)
	ok('nothing selected', s.selected.length === 0)
}

console.log('\ninvalid pin target is rejected without writing')
{
	const s = makeCtx({ planActive: true, current: { provider: 'x', model: 'y' }, withEditor: true, rowConfig: config })
	apply(s.ctx, config)
	const r = await handlerOf(s, 'pin nonsense')
	ok('errors', r.kind === 'error', JSON.stringify(r))
	ok('nothing written', s.editorEdits.length === 0)
}

console.log('\nautoPin persists a manual pick (opt-in)')
{
	const current = { provider: 'opencode-go', model: 'glm-5.2' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: multi })
	apply(s.ctx, { ...multi, autoPin: true })
	const listener = s.sessionListeners.filter(([event]) => event === 'session/event')[1][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 's1', header: {} }, { type: 'model/selection', data: {} })
	await flush()
	ok('manual pick pinned the plan default', s.editorEdits[0]?.next?.modes?.['plan-deep']?.model === 'glm-5.2', JSON.stringify(s.editorEdits))
}

console.log('\nautoPin ignores a pick that already is the mode default')
{
	const current = { provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high' }
	const s = makeCtx({ planActive: true, current, withEditor: true, rowConfig: multi })
	apply(s.ctx, { ...multi, autoPin: true })
	const listener = s.sessionListeners.filter(([event]) => event === 'session/event')[1][1]
	s.ctx.agents.get = () => s.agent
	listener({ id: 's1', header: {} }, { type: 'model/selection', data: {} })
	await flush()
	ok('wrote nothing', s.editorEdits.length === 0, JSON.stringify(s.editorEdits))
}

console.log('\nclient API: state')
{
	const s = makeCtx({ planActive: true, current: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' }, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}state`]
	ok('state route registered', typeof route === 'function')
	s.ctx.agents.get = (id) => (id === 's1' ? s.agent : undefined)
	const r = await callRoute(route, { url: `${API}state?session=s1` })
	ok('status 200', r.status === 200, JSON.stringify(r))
	ok('four modes', r.body?.modes?.length === 4, JSON.stringify(r.body))
	ok('current mode flagged', r.body?.currentModeId === 'plan-cheap', JSON.stringify(r.body))
	ok('defaults flagged', r.body?.modes?.find((m) => m.id === 'plan-deep')?.isDefault === true)
	ok('every mode carries a name', r.body?.modes?.every((m) => typeof m.name === 'string' && m.name !== ''), JSON.stringify(r.body?.modes))
	ok('name defaults to the id', r.body?.modes?.find((m) => m.id === 'plan-deep')?.name === 'plan-deep')
	ok('chip placement is published', r.body?.chip === 'composer', String(r.body?.chip))
	const missing = await callRoute(route, { url: `${API}state?session=nope` })
	ok('unknown session still answers', missing.status === 200 && missing.body?.currentModeId === null, JSON.stringify(missing))
}

console.log('\nclient API: select')
{
	const s = makeCtx({ planActive: false, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}select`]
	s.ctx.agents.get = (id) => (id === 's1' ? s.agent : undefined)
	const r = await callRoute(route, { url: `${API}select`, body: { session: 's1', mode: 'build-strong' } })
	ok('status 200', r.status === 200, JSON.stringify(r))
	ok('selected build-strong', s.selected[0]?.model === 'deepseek-v4-pro', JSON.stringify(s.selected))
	const unknown = await callRoute(route, { url: `${API}select`, body: { session: 's1', mode: 'nope' } })
	ok('unknown mode rejected', unknown.status === 400 && /unknown mode/.test(unknown.body?.error ?? ''), JSON.stringify(unknown))
	const dead = await callRoute(route, { url: `${API}select`, body: { session: 'gone', mode: 'plan-deep' } })
	ok('dead session rejected', dead.status === 404, JSON.stringify(dead))
	const junk = await callRoute(route, { url: `${API}select`, body: undefined })
	ok('empty body has no session', junk.status === 404, JSON.stringify(junk))
	const noMode = await callRoute(route, { url: `${API}select`, body: { session: 's1' } })
	ok('missing mode is rejected', noMode.status === 400 && /unknown mode/.test(noMode.body?.error ?? ''), JSON.stringify(noMode))
}

console.log('\nclient API: state survives a projection that throws for an unknown session')
{
	// The real `sessionProjections.snapshot` raises on a session the host does not
	// know. The picker polls every 5s, including right after a session closes, so
	// the route must answer instead of letting the throw escape as a bare 400.
	const s = makeCtx({ planActive: true, withWeb: true })
	s.ctx.sessionProjections.snapshot = () => { throw new Error('no such session') }
	apply(s.ctx, multi)
	const route = s.routes[`${API}state`]
	s.ctx.agents.get = () => undefined
	const r = await callRoute(route, { url: `${API}state?session=gone` })
	ok('status 200', r.status === 200, JSON.stringify(r))
	ok('falls back to build', r.body?.mode === 'build', JSON.stringify(r.body))
	ok('no current mode', r.body?.currentModeId === null, JSON.stringify(r.body))
}

console.log('\n/mode label sets and clears a display name without touching the id')
{
	const s = makeCtx({ planActive: true, withEditor: true, rowConfig: multi })
	apply(s.ctx, multi)
	const set = await handlerOf(s, 'label plan-deep Brain storm')
	ok('succeeds', set.kind === 'success', set.text)
	ok('reply shows the label', /label set · Brain storm ·/.test(set.text), set.text)
	ok('reply reminds the id', /plan-deep still selects it/.test(set.text), set.text)
	const written = s.editorEdits.at(-1).next
	ok('patch carries the label', written.modes['plan-deep']?.label === 'Brain storm', JSON.stringify(written.modes['plan-deep']))
	ok('patch keeps provider/model', written.modes['plan-deep']?.model === 'deepseek-v4-pro')
	const list = await handlerOf(s, 'list')
	ok('list shows the label', /Brain storm/.test(list.text), list.text)
	ok('list still names the id', /\(id: plan-deep\)/.test(list.text), list.text)
	const clear = await handlerOf(s, 'label plan-deep -')
	ok('clear succeeds', clear.kind === 'success' && /label cleared/.test(clear.text), clear.text)
	ok('patch drops the label', s.editorEdits.at(-1).next.modes['plan-deep']?.label === undefined, JSON.stringify(s.editorEdits.at(-1).next.modes['plan-deep']))
	const unknown = await handlerOf(s, 'label nope hi')
	ok('unknown mode rejected', unknown.kind === 'error' && /mode id/.test(unknown.text), unknown.text)
	const tooLong = await handlerOf(s, `label plan-deep ${'x'.repeat(41)}`)
	ok('over-long label rejected', tooLong.kind === 'error' && /40/.test(tooLong.text), tooLong.text)
}

console.log('\n/mode rename moves the id, the default, and the in-memory list')
{
	const s = makeCtx({ planActive: true, withEditor: true, rowConfig: multi })
	apply(s.ctx, multi)
	const r = await handlerOf(s, 'rename plan-deep brain')
	ok('succeeds', r.kind === 'success', r.text)
	ok('reply names both ids', /renamed plan-deep → brain/.test(r.text), r.text)
	const written = s.editorEdits.at(-1).next
	ok('key renamed', written.modes.brain !== undefined && written.modes['plan-deep'] === undefined, Object.keys(written.modes).join(','))
	ok('default follows', written.defaultPlan === 'brain', String(written.defaultPlan))
	ok('other defaults untouched', written.defaultBuild === 'build-fast', String(written.defaultBuild))
	ok('flag survives the rename', written.modes.brain?.plan === true)
	const list = await handlerOf(s, 'list')
	ok('list uses the new id', /brain · /.test(list.text), list.text)
	const switched = await handlerOf(s, 'brain')
	ok('new id switches', switched.kind === 'success' && /deepseek-v4-pro/.test(switched.text), switched.text)
	const old = await handlerOf(s, 'plan-deep')
	ok('old id is gone', old.kind === 'error', old.text)
	const taken = await handlerOf(s, 'rename brain build-fast')
	ok('taken id rejected', taken.kind === 'error' && /already taken/.test(taken.text), taken.text)
	const invalid = await handlerOf(s, 'rename brain bad id!')
	ok('invalid id rejected', invalid.kind === 'error', invalid.text)
	const flagDefault = await handlerOf(s, 'plan')
	ok('flag keyword follows the renamed default', flagDefault.kind === 'success' && /brain/.test(flagDefault.text), flagDefault.text)
}

console.log('\nclient API: catalog lists providers and their models')
{
	const s = makeCtx({ withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}catalog`]
	ok('catalog route registered', typeof route === 'function')
	const r = await callRoute(route, { url: `${API}catalog` })
	ok('status 200', r.status === 200, JSON.stringify(r))
	ok('two providers', r.body?.providers?.length === 2, JSON.stringify(r.body))
	ok('models are ids', r.body?.providers?.[0]?.models?.[0] === 'deepseek-v4-pro', JSON.stringify(r.body?.providers?.[0]))
	ok('a string catalog is accepted', r.body?.providers?.[1]?.models?.[0] === 'kimi-k2', JSON.stringify(r.body?.providers?.[1]))
}

console.log('\nclient API: save retargets a mode and sets its label')
{
	const s = makeCtx({ withEditor: true, rowConfig: multi, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}save`]
	const r = await callRoute(route, { body: { id: 'plan-deep', provider: 'opencode-go', model: 'glm-5.2', reasoningEffort: 'low', label: 'Brain' } })
	ok('status 200', r.status === 200, JSON.stringify(r))
	const written = s.editorEdits.at(-1).next
	ok('model replaced', written.modes['plan-deep']?.model === 'glm-5.2', JSON.stringify(written.modes['plan-deep']))
	ok('effort replaced', written.modes['plan-deep']?.reasoningEffort === 'low')
	ok('label saved', written.modes['plan-deep']?.label === 'Brain')
	ok('the plan flag survives', written.modes['plan-deep']?.plan === true)
	ok('defaults untouched', written.defaultPlan === 'plan-deep', String(written.defaultPlan))
	ok('reply names the label', typeof r.body?.label === 'string' && /Brain/.test(r.body.label), JSON.stringify(r.body))
	const state = await callRoute(s.routes[`${API}state`], { url: `${API}state` })
	ok('state reflects the new label', state.body?.modes?.find((m) => m.id === 'plan-deep')?.name === 'Brain', JSON.stringify(state.body?.modes?.find((m) => m.id === 'plan-deep')))
	const cleared = await callRoute(route, { body: { id: 'plan-deep', provider: 'opencode-go', model: 'glm-5.2', reasoningEffort: 'low', label: null } })
	ok('clearing the label succeeds', cleared.status === 200, JSON.stringify(cleared))
	ok('label dropped from the patch', s.editorEdits.at(-1).next.modes['plan-deep']?.label === undefined, JSON.stringify(s.editorEdits.at(-1).next.modes['plan-deep']))
}

console.log('\nclient API: save refuses an unknown mode or a dead route')
{
	const s = makeCtx({ withEditor: true, rowConfig: multi, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}save`]
	const unknown = await callRoute(route, { body: { id: 'nope', provider: 'opencode-go', model: 'glm-5.2' } })
	ok('unknown mode rejected', unknown.status === 400 && /unknown mode/.test(unknown.body?.error ?? ''), JSON.stringify(unknown))
	const bad = await callRoute(route, { body: { id: 'plan-deep', provider: '', model: '' } })
	ok('empty route rejected', bad.status === 400 && /provider/.test(bad.body?.error ?? ''), JSON.stringify(bad))
	ok('nothing written for either', s.editorEdits.length === 0, JSON.stringify(s.editorEdits.length))

	const dead = makeCtx({ withEditor: true, rowConfig: multi, withWeb: true, resolveThrows: true })
	apply(dead.ctx, multi)
	const rejected = await callRoute(dead.routes[`${API}save`], { body: { id: 'plan-deep', provider: 'opencode-go', model: 'glm-5.2' } })
	ok('an unresolvable route is rejected', rejected.status === 400 && /cannot use/.test(rejected.body?.error ?? ''), JSON.stringify(rejected))
	ok('nothing written for a dead route', dead.editorEdits.length === 0, JSON.stringify(dead.editorEdits.length))
}

console.log('\nclient API: add appends a mode with an auto id')
{
	const s = makeCtx({ withEditor: true, rowConfig: multi, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}add`]
	const r = await callRoute(route, { body: { plan: false, provider: 'moonshot', model: 'kimi-k2' } })
	ok('status 200', r.status === 200, JSON.stringify(r))
	ok('auto id is namespaced per flag', r.body?.id === 'build-custom-1', JSON.stringify(r.body?.id))
	const written = s.editorEdits.at(-1).next
	ok('patch carries the new mode', written.modes['build-custom-1']?.model === 'kimi-k2', JSON.stringify(written.modes['build-custom-1']))
	ok('new mode has the requested flag', written.modes['build-custom-1']?.plan === false)
	ok('the other modes are untouched', Object.keys(written.modes).length === 5, Object.keys(written.modes).join(','))
	const list = await handlerOf(s, 'list')
	ok('list shows it right away', /build-custom-1/.test(list.text), list.text)
	const twice = await callRoute(route, { body: { id: 'plan-deep', plan: true, provider: 'opencode-go', model: 'glm-5.2' } })
	ok('a duplicate id is rejected', twice.status === 400 && /already exists/.test(twice.body?.error ?? ''), JSON.stringify(twice))
	const noProvider = await callRoute(route, { body: { plan: true } })
	ok('a missing provider is rejected', noProvider.status === 400 && /provider/.test(noProvider.body?.error ?? ''), JSON.stringify(noProvider))
}

console.log('\nclient API: remove promotes a same-flag default and keeps the last one')
{
	const s = makeCtx({ withEditor: true, rowConfig: multi, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}remove`]
	const r = await callRoute(route, { body: { id: 'plan-deep' } })
	ok('status 200', r.status === 200, JSON.stringify(r))
	const written = s.editorEdits.at(-1).next
	ok('mode deleted', written.modes['plan-deep'] === undefined, Object.keys(written.modes).join(','))
	ok('default moved to the surviving plan mode', r.body?.fallback === 'plan-cheap', JSON.stringify(r.body))
	ok('defaultPlan follows', written.defaultPlan === 'plan-cheap', String(written.defaultPlan))
	ok('build default untouched', written.defaultBuild === 'build-fast', String(written.defaultBuild))
	const again = await callRoute(route, { body: { id: 'plan-cheap' } })
	ok('the last plan mode is refused', again.status === 400 && /last plan mode/.test(again.body?.error ?? ''), JSON.stringify(again))
	const unknown = await callRoute(route, { body: { id: 'nope' } })
	ok('unknown mode rejected', unknown.status === 400 && /unknown mode/.test(unknown.body?.error ?? ''), JSON.stringify(unknown))
}

console.log('\nclient API: default points one flag at a mode')
{
	const s = makeCtx({ withEditor: true, rowConfig: multi, withWeb: true })
	apply(s.ctx, multi)
	const route = s.routes[`${API}default`]
	const r = await callRoute(route, { body: { id: 'build-strong' } })
	ok('status 200', r.status === 200, JSON.stringify(r))
	ok('defaultBuild written', s.editorEdits.at(-1).next.defaultBuild === 'build-strong', String(s.editorEdits.at(-1).next.defaultBuild))
	ok('defaultPlan untouched', s.editorEdits.at(-1).next.defaultPlan === 'plan-deep')
	const list = await handlerOf(s, 'list')
	ok('list marks the new default', /build-strong.*default/s.test(list.text) || /default/.test(list.text), list.text)
	const crossFlag = await callRoute(route, { body: { id: 'build-strong', plan: true } })
	ok('a flag mismatch is rejected', crossFlag.status === 400 && /build mode/.test(crossFlag.body?.error ?? ''), JSON.stringify(crossFlag))
}

console.log('\nclient bundle: slot registration')
{
	const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')
	let loaded
	const fakeWindow = { __ModuleLoader__: { load: (entry) => { loaded = entry } } }
	new Function('window', source)(fakeWindow)
	ok('registers one client module', loaded?.id === 'dsh-model-per-mode', JSON.stringify(loaded?.id))
	const react = {
		createElement: () => ({}),
		useState: (value) => [value, () => {}],
		useEffect: () => {},
		useRef: () => ({ current: null }),
	}
	const client = loaded.factory((id) => {
		if (id === 'react') return react
		throw new Error(`unexpected requirement: ${id}`)
	})
	ok('injects only the slots service', JSON.stringify(client.inject) === JSON.stringify(['slots']), JSON.stringify(client.inject))
	const registered = []
	const ctx = {
		effect: (fn) => fn(),
		slots: {
			inject: (slot, callback) => callback(),
			register: (definition, component) => { registered.push({ definition, component }); return () => {} },
		},
	}
	client.apply(ctx)
	ok('three slots registered', registered.length === 3, JSON.stringify(registered.length))
	const composer = registered.find((entry) => entry.definition?.name === 'conversation.input.left')
	const header = registered.find((entry) => entry.definition?.name === 'conversation.session.header.utilities')
	const settings = registered.find((entry) => entry.definition?.name === 'settings.section')
	ok('into the chat composer', composer !== undefined, JSON.stringify(registered.map((entry) => entry.definition?.name)))
	ok('never binds the single composer bar slot (it belongs to the shipped InputBar)',
		registered.every((entry) => entry.definition?.name !== 'conversation.composer.bar'),
		JSON.stringify(registered.map((entry) => entry.definition?.name)))
	ok('composer slot id is namespaced', composer?.definition?.id === 'dsh-model-per-mode-composer', JSON.stringify(composer?.definition?.id))
	ok('composer order puts it at the leading edge', composer?.definition?.order === -30, JSON.stringify(composer?.definition?.order))
	ok('the composer slot injects the placement', composer?.definition?.inject?.('s1')?.placement === 'composer', JSON.stringify(composer?.definition?.inject?.('s1')))
	ok('with a component', typeof composer?.component === 'function')
	ok('into the session header too (opt-in)', header !== undefined, JSON.stringify(registered.map((entry) => entry.definition?.name)))
	ok('header slot id is namespaced', header?.definition?.id === 'dsh-model-per-mode', JSON.stringify(header?.definition?.id))
	ok('negative order sits left of the other header widgets', header?.definition?.order === -20, JSON.stringify(header?.definition?.order))
	ok('header slot injects its placement', header?.definition?.inject?.('s1')?.placement === 'header', JSON.stringify(header?.definition?.inject?.('s1')))
	ok('a Settings page is contributed too', settings !== undefined, JSON.stringify(registered.map((entry) => entry.definition?.name)))
	ok('the page carries a component', typeof settings?.component === 'function')
	ok('the page labels itself', settings?.definition?.label?.() === 'Mode & model', JSON.stringify(settings?.definition?.label?.()))
	ok('the page sits after Notify me', settings?.definition?.order === 46, JSON.stringify(settings?.definition?.order))
	ok('groups modes by flag', JSON.stringify(Object.keys(client._test.groupOf([{ plan: true }, { plan: false }]))) === JSON.stringify(['plan', 'build']))
	ok('the popover line shows provider/model/effort',
		client._test.targetText({ provider: 'p', model: 'm', reasoningEffort: 'high' }) === 'p/m · high')
	ok('the popover line omits an absent effort',
		client._test.targetText({ provider: 'p', model: 'm', reasoningEffort: null }) === 'p/m')
}

console.log('\nclient bundle: the settings page renders every mode and saves a pick')
{
	const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')
	let loaded
	new Function('window', source)({ __ModuleLoader__: { load: (entry) => { loaded = entry } } })

	const hooks = []
	let cursor = 0
	let tree = null
	const React = {
		Fragment: 'fragment',
		createElement: (type, props, ...children) => ({ type, props: props ?? {}, key: props?.key, children: children.flat(Infinity) }),
		useState: (initial) => {
			const at = cursor++
			if (!(at in hooks)) hooks[at] = initial
			return [hooks[at], (next) => { hooks[at] = typeof next === 'function' ? next(hooks[at]) : next }]
		},
		useRef: (initial) => {
			const at = cursor++
			if (!(at in hooks)) hooks[at] = { current: initial }
			return hooks[at]
		},
		useEffect: (run, deps) => {
			const at = cursor++
			const prev = hooks[at]
			const same = prev !== undefined && deps !== undefined && prev.deps !== undefined
				&& prev.deps.length === deps.length && deps.every((dep, index) => Object.is(dep, prev.deps[index]))
			if (same) return
			hooks[at] = { deps, cleanup: prev?.cleanup, pending: run }
		},
	}
	const client = loaded.factory((id) => {
		if (id === 'react') return React
		throw new Error(`unexpected requirement: ${id}`)
	})

	const stateBody = {
		modes: [
			{ id: 'plan-deep', name: 'Deep plan', plan: true, label: 'Deep plan · p/deep', provider: 'opencode-go', model: 'deepseek-v4-pro', reasoningEffort: 'high', isDefault: true, current: false },
			{ id: 'plan-cheap', name: 'Quick plan', plan: true, label: 'Quick plan · p/flash', provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: null, isDefault: false, current: false },
			{ id: 'build-fast', name: 'Fast build', plan: false, label: 'Fast build · p/flash', provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'low', isDefault: true, current: true },
		],
		defaults: { plan: 'plan-deep', build: 'build-fast' },
		currentModeId: 'build-fast',
		mode: 'build',
	}
	const catalogBody = {
		providers: [
			{ id: 'opencode-go', name: 'OpenCode Go', models: ['deepseek-v4-pro', 'deepseek-v4.1-flash', 'glm-5.2'] },
			{ id: 'moonshot', name: 'Moonshot', models: ['kimi-k2'] },
		],
	}
	const posted = []
	globalThis.fetch = (url, init) => {
		const path = String(url)
		if (path.includes('/api/state')) return Promise.resolve({ ok: true, json: async () => stateBody })
		if (path.includes('/api/catalog')) return Promise.resolve({ ok: true, json: async () => catalogBody })
		posted.push({ path, body: JSON.parse(init.body) })
		return Promise.resolve({ ok: true, json: async () => ({ ok: true }) })
	}

	const runPending = () => {
		for (const hook of hooks) {
			if (hook === null || typeof hook !== 'object' || hook.pending === undefined) continue
			if (typeof hook.cleanup === 'function') hook.cleanup()
			hook.cleanup = hook.pending()
			hook.pending = undefined
		}
	}
	const renderAll = async () => {
		for (let i = 0; i < 4; i += 1) {
			cursor = 0
			tree = client._test.ModeSettings()
			runPending()
			await flush()
		}
	}
	const walk = (node, visit) => {
		if (node === null || typeof node !== 'object') return
		visit(node)
		for (const child of node.children ?? []) walk(child, visit)
	}
	const byAttr = (value) => {
		let hit
		walk(tree, (node) => { if (hit === undefined && node.props?.['data-dsh-model-per-mode'] === value) hit = node })
		return hit
	}
	const selectByTitle = (row, title) => {
		let hit
		walk(row, (node) => { if (hit === undefined && node.type === 'select' && node.props?.title === title) hit = node })
		return hit
	}

	await renderAll()
	ok('the page rendered', tree !== null && tree.props?.['data-dsh-model-per-mode'] === 'settings', JSON.stringify(tree?.props?.['data-dsh-model-per-mode']))
	ok('one row per mode', ['row-plan-deep', 'row-plan-cheap', 'row-build-fast'].every((attr) => byAttr(attr) !== undefined))
	ok('the name input shows the display name', byAttr('row-plan-deep')?.children?.some((node) => node.type === 'input' && node.props?.defaultValue === 'Deep plan'))
	ok('the model select is populated from the catalog',
		selectByTitle(byAttr('row-plan-deep'), 'Model')?.children?.some((option) => option.props?.value === 'glm-5.2') === true)
	ok('the effort select reflects the mode', selectByTitle(byAttr('row-plan-deep'), 'Reasoning effort')?.props?.value === 'high')
	ok('the default mode is marked', byAttr('default-plan-deep')?.children?.join('') === 'default', JSON.stringify(byAttr('default-plan-deep')?.children))

	const modelSelect = selectByTitle(byAttr('row-plan-deep'), 'Model')
	modelSelect.props.onChange({ target: { value: 'glm-5.2' } })
	await flush()
	await renderAll()
	const saved = posted.find((call) => call.path.endsWith('/api/save'))
	ok('changing the model posts a save', saved !== undefined, JSON.stringify(posted.map((call) => call.path)))
	ok('the save names the mode, provider and model', saved?.body?.id === 'plan-deep' && saved?.body?.model === 'glm-5.2' && saved?.body?.provider === 'opencode-go', JSON.stringify(saved?.body))
	delete globalThis.fetch
}

console.log('\nclient bundle: every popover listener is removed on close')
{
	const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')
	let loaded
	new Function('window', source)({ __ModuleLoader__: { load: (entry) => { loaded = entry } } })

	// A minimal hook runtime: enough to render the picker, flip `open`, and flush
	// effect cleanups. No DOM, no React.
	const hooks = []
	let cursor = 0
	let tree = null
	const React = {
		createElement: (type, props, ...children) => ({ type, props: props ?? {}, key: props?.key, children: children.flat() }),
		useState: (initial) => {
			const at = cursor++
			if (!(at in hooks)) hooks[at] = initial
			return [hooks[at], (next) => { hooks[at] = typeof next === 'function' ? next(hooks[at]) : next }]
		},
		useRef: (initial) => {
			const at = cursor++
			if (!(at in hooks)) hooks[at] = { current: initial }
			return hooks[at]
		},
		useEffect: (run, deps) => {
			const at = cursor++
			const prev = hooks[at]
			const same = prev !== undefined && deps !== undefined && prev.deps.length === deps.length && deps.every((dep, i) => Object.is(dep, prev.deps[i]))
			if (same) return
			hooks[at] = { deps, cleanup: prev?.cleanup, pending: run }
		},
	}
	const client = loaded.factory((id) => {
		if (id === 'react') return React
		throw new Error(`unexpected requirement: ${id}`)
	})

	const added = []
	const removed = []
	globalThis.document = {
		addEventListener: (type, fn) => added.push([type, fn]),
		removeEventListener: (type, fn) => removed.push([type, fn]),
	}
	const render = () => {
		cursor = 0
		tree = client._test.ModePicker({ sid: undefined })
		for (const hook of hooks) {
			if (hook === null || typeof hook !== 'object' || !('pending' in hook) || hook.pending === undefined) continue
			if (typeof hook.cleanup === 'function') hook.cleanup()
			hook.cleanup = hook.pending()
			hook.pending = undefined
		}
	}
	render()
	ok('closed picker installs no listener', added.length === 0, JSON.stringify(added))
	ok('wrap uses the header marker', tree.props?.['data-dsh-model-per-mode'] === 'wrap', JSON.stringify(tree.props?.['data-dsh-model-per-mode']))

	// With chipPlacement: composer, the header slot renders nothing.
	const previousState = hooks[0]
	hooks[0] = { chip: 'composer', modes: [] }
	cursor = 0
	tree = client._test.ModePicker({ sid: undefined, placement: 'header' })
	ok('header chip hidden when only composer is enabled', tree === null, JSON.stringify(tree))
	hooks[0] = previousState
	render()

	tree.children[0].props.onClick() // open
	render()
	const opened = added.map(([type]) => type).sort()
	ok('open installs mousedown + keydown', JSON.stringify(opened) === JSON.stringify(['keydown', 'mousedown']), JSON.stringify(opened))
	ok('popover carries its test attribute', tree.children[1]?.props?.['data-dsh-model-per-mode'] === 'popover', JSON.stringify(tree.children[1]?.props?.['data-dsh-model-per-mode']))
	ok('header popover opens downward', tree.children[1]?.props?.style?.top === 'calc(100% + 6px)' && tree.children[1]?.props?.style?.bottom === undefined, JSON.stringify(tree.children[1]?.props?.style))

	const escape = added.find(([type]) => type === 'keydown')[1]
	escape({ key: 'Escape' })
	render()
	ok('close removes both listeners', removed.length === 2, JSON.stringify(removed.map(([type]) => type)))
	ok('the very handlers that were added are removed', added.every(([type, fn]) => removed.some(([removedType, removedFn]) => removedType === type && removedFn === fn)))
	ok('nothing listening after close', added.length - removed.length === 0, `${added.length} added / ${removed.length} removed`)

	// The composer chip carries its own marker and opens upward, above the input.
	hooks.length = 0
	hooks[0] = null
	hooks[1] = true
	cursor = 0
	tree = client._test.ModePicker({ sid: undefined, placement: 'composer' })
	ok('composer wrap is marked', tree.props?.['data-dsh-model-per-mode'] === 'composer-wrap', JSON.stringify(tree.props?.['data-dsh-model-per-mode']))
	ok('composer chip is marked', tree.children[0]?.props?.['data-dsh-model-per-mode'] === 'composer-chip', JSON.stringify(tree.children[0]?.props?.['data-dsh-model-per-mode']))
	ok('composer popover opens upward', tree.children[1]?.props?.style?.bottom === 'calc(100% + 6px)' && tree.children[1]?.props?.style?.top === 'auto', JSON.stringify(tree.children[1]?.props?.style))
	delete globalThis.document
}

console.log('')
if (failures > 0) { console.log(`${failures} FAILURE(S)`); process.exit(1) }
console.log('all checks passed')
