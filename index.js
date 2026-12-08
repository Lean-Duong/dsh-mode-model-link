/**
 * dsh-mode-model-link — one action that flips plan/build mode AND the model
 * that suits it.
 *
 *   /mode          toggle (plan <-> build) and switch the model with it
 *   /mode plan     plan mode + the "deep thinking" model
 *   /mode build    build mode + the "fast / cheap" model
 *   /mode pin [plan|build]  make the composer's current model that mode's default
 *   /mode reset    drop the stored pin, back to the bundle defaults
 *
 * `/mode pin` writes through `configEditor` into the live profile patch and the
 * ConfigEditor reloads the row in place, so retargeting a mode never needs a
 * hand-edited YAML file nor a restart.
 *
 * A Host-side `session/event` observer keeps the pair in sync whichever
 * surface changed the mode (the composer Plan chip, `+ -> Plan`, or a typed
 * `/plan`), so leaving plan mode by the chip also restores the fast model.
 *
 * Deliberately a Host plugin: no client bundle, no keybinding, no DOM. The Web
 * GUI discovers this command through `ctx.remote.commands.list()` and shows it
 * under Commands in the `+` menu on its own.
 *
 * Everything is logged into the Session, never kept in page state:
 * `/plan` appends `plan/mode`, `agent.model.select()` appends `model/selection`,
 * so both halves survive a restart on their own.
 */

export const name = 'dsh-mode-model-link'

/** Services that must be composed before this plugin activates. */
export const inject = ['commands', 'sessionProjections', 'agents', 'llm']

/** The profile patch row that carries this plugin's config. */
const ROW_ID = 'mode-model-link'

/**
 * Read one `{ provider, model, reasoningEffort? }` target out of the row config.
 * @param config - the patch row's `config` object.
 * @param key - `plan` or `build`.
 * @returns a frozen model selection.
 */
function readTarget(config, key) {
	const raw = config[key]
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
		throw new TypeError(`config.${key} must be an object shaped { provider, model, reasoningEffort? }`)
	const { provider, model, reasoningEffort } = raw
	if (typeof provider !== 'string' || provider.trim() === '') throw new TypeError(`config.${key}.provider must be a non-empty string`)
	if (typeof model !== 'string' || model.trim() === '') throw new TypeError(`config.${key}.model must be a non-empty string`)
	const target = { provider: provider.trim(), model: model.trim() }
	if (reasoningEffort !== undefined && reasoningEffort !== null && reasoningEffort !== '') {
		if (typeof reasoningEffort !== 'string') throw new TypeError(`config.${key}.reasoningEffort must be a string when supplied`)
		target.reasoningEffort = reasoningEffort.trim()
	}
	return Object.freeze(target)
}

/** Provider-qualified display label for one target. */
function labelOf(target) {
	return target.reasoningEffort === undefined ? `${target.provider}/${target.model}` : `${target.provider}/${target.model} · ${target.reasoningEffort}`
}

/** Whether two selections name the same route and effort. */
function sameRoute(left, right) {
	return left !== undefined
		&& left.provider === right.provider
		&& left.model === right.model
		&& left.reasoningEffort === right.reasoningEffort
}

/**
 * Install the `/mode` command and the mode/model observer.
 * @param ctx - the plugin context.
 * @param config - the `mode-model-link` row config: `{ plan, build }`.
 */
export function apply(ctx, config) {
	let targets
	let autoPin = false
	/** Guards the opt-in autoPin observer from reacting to our own selections. */
	let applying = 0
	try {
		const row = config ?? {}
		targets = Object.freeze({ plan: readTarget(row, 'plan'), build: readTarget(row, 'build') })
		autoPin = row.autoPin === true
	} catch (error) {
		// Inert beats crashing the Host: log loudly and leave the rest of DSH alone.
		ctx.logger?.error?.(`dsh-mode-model-link: ${error instanceof Error ? error.message : String(error)} — /mode is disabled`)
		return
	}

	/**
	 * Effective plan flag from the `plan` projection — the same value the Plan
	 * chip renders. `pending` means a selection is queued for the next step.
	 * @param session - the Session to read.
	 * @returns the effective flag, or `undefined` when the projection is absent.
	 */
	function effectivePlan(session) {
		const view = ctx.sessionProjections.snapshot(session, ['plan']).values.plan
		if (view === undefined) return undefined
		// The client view is exactly `{ active, pending }`: `pending` means the next
		// step lands in the opposite mode, so that opposite is the effective one.
		if (view.pending === true) return view.active !== true
		return view.active === true
	}

	/**
	 * Validate the target, then move both halves. Validation runs first so a
	 * typo in the config can never write a broken `model/selection` into the
	 * durable Session log. Both steps are idempotent, so a repeated call is
	 * harmless.
	 * @param agent - the receiving Agent.
	 * @param wantPlan - the mode to land in.
	 * @param signal - cancellation owned by the caller (never absent).
	 * @returns the applied model selection.
	 */
	async function applyMode(agent, wantPlan, signal) {
		const target = wantPlan ? targets.plan : targets.build
		await ctx.llm.resolveCallConfig({ ...target }, signal)
		if (effectivePlan(agent.session) !== wantPlan) {
			const outcome = await ctx.commands.execute(agent, wantPlan ? '/plan' : '/plan off', [], signal)
			if (outcome === undefined) throw new Error('the /plan command is not registered for this session')
			if (outcome.result.kind === 'error') throw new Error(outcome.result.text)
		}
		applying += 1
		try {
			agent.model.select(target)
		} finally {
			applying -= 1
		}
		return target
	}

	/**
	 * Resolve the ConfigEditor entry that owns this plugin's row. The editor is
	 * optional on purpose: a profile without it still gets `/mode`, only the
	 * pin/reset verbs tell the user why they cannot persist.
	 * @returns the editor and the loaded row entry.
	 */
	function editorOf() {
		const editor = ctx.get('configEditor')
		if (editor === undefined || typeof editor.edit !== 'function')
			throw new Error('configEditor is not available in this profile, so /mode cannot persist the pin')
		const entry = typeof editor.entries === 'function'
			? editor.entries().find((candidate) => candidate?.options?.id === ROW_ID)
			: undefined
		if (entry === undefined) throw new Error(`the "${ROW_ID}" row is not loaded in this profile`)
		return { editor, entry }
	}

	/**
	 * Persist the composer's current model as the default for one mode. The
	 * write goes through `configEditor`, which replaces the row config in the
	 * profile patch and reloads that row in place — no restart, no hand-edited YAML.
	 * @param agent - the receiving Agent; its composer seat is the source.
	 * @param key - `plan` or `build`.
	 * @param signal - cancellation owned by the caller.
	 * @returns the pinned target and the reply text.
	 */
	async function pinTarget(agent, key, signal) {
		const current = agent.model?.current?.()
		if (current === undefined || current === null) throw new Error('the composer has no model selected yet')
		const target = { provider: current.provider, model: current.model }
		if (current.reasoningEffort !== undefined && current.reasoningEffort !== null && current.reasoningEffort !== '')
			target.reasoningEffort = current.reasoningEffort
		const text = `pinned ${key} · ${labelOf(target)} · saved to the profile patch, applied live`
		// Validate before writing so a dead route can never reach the patch file.
		await ctx.llm.resolveCallConfig({ ...target }, signal)
		const { editor, entry } = editorOf()
		// Return the whole row config: both keys stay explicit in the patch, so
		// the file is self-describing and a bundle default change never silently
		// moves a pinned mode.
		await editor.edit(entry, (now) => ({ ...now, [key]: target }))
		return { target, text }
	}

	/**
	 * Drop the stored pin. Handing the editor the inherited config makes it
	 * remove the override row entirely, so both modes fall back to the bundle.
	 * @returns the reply text.
	 */
	async function resetPin() {
		const text = 'pin cleared · both modes use the bundle defaults again'
		const { editor, entry } = editorOf()
		await editor.edit(entry, (_now, inherited) => inherited)
		return text
	}

	ctx.effect(() => ctx.commands.register({
		name: 'mode',
		description: 'Toggle plan/build mode and the matching model in one action',
		input: { hint: '[plan|build|pin [plan|build]|reset]' },
		handler: async ({ agent, rawInput, signal }) => {
			if (agent === undefined) return { kind: 'error', text: '/mode needs an agent session' }
			const parts = String(rawInput ?? '').trim().toLowerCase().split(/\s+/).filter((part) => part !== '')
			const verb = parts[0] ?? ''
			const fail = (message) => ({ kind: 'error', text: message })

			if (verb === 'reset') {
				if (parts.length > 1) return fail('/mode reset takes no argument')
				try {
					return { kind: 'success', text: await resetPin() }
				} catch (error) {
					return fail(`/mode reset: ${error instanceof Error ? error.message : String(error)}`)
				}
			}

			if (verb === 'pin') {
				const requested = parts[1]
				if (requested !== undefined && requested !== 'plan' && requested !== 'build')
					return fail(`/mode pin takes "plan", "build", or nothing (got "${requested}")`)
				const effective = effectivePlan(agent.session)
				if (requested === undefined && effective === undefined)
					return fail('/mode pin: the plan projection is unavailable here, say "/mode pin plan" or "/mode pin build"')
				const key = requested === undefined ? (effective === true ? 'plan' : 'build') : requested
				try {
					const pinned = await pinTarget(agent, key, signal)
					return { kind: 'success', text: pinned.text }
				} catch (error) {
					return fail(`/mode pin: ${error instanceof Error ? error.message : String(error)}`)
				}
			}

			if (verb !== '' && verb !== 'plan' && verb !== 'build')
				return fail(`/mode takes no argument, "plan", "build", "pin", or "reset" (got "${verb}")`)
			const wantPlan = verb === 'plan' ? true : verb === 'build' ? false : effectivePlan(agent.session) !== true
			try {
				const target = await applyMode(agent, wantPlan, signal)
				return { kind: 'success', text: `${wantPlan ? 'plan' : 'build'} mode · ${labelOf(target)}` }
			} catch (error) {
				return { kind: 'error', text: `/mode: ${error instanceof Error ? error.message : String(error)}` }
			}
		},
	}), 'mode-model-link: /mode')

	// Pair the model with every mode change, not only with /mode. The Session is
	// still publishing this event when the listener runs (`append` re-enters
	// otherwise), so defer one microtask before touching the log.
	ctx.on('session/event', (session, event) => {
		if (event?.type !== 'plan/mode') return
		if (session?.header?.parentSession !== undefined) return
		const agent = ctx.agents.get(session.id)
		if (agent === undefined || agent.model === undefined) return
		const wantPlan = event.data?.active === true
		if (sameRoute(agent.model.current(), wantPlan ? targets.plan : targets.build)) return
		queueMicrotask(() => {
			applyMode(agent, wantPlan, new AbortController().signal).catch((error) => {
				ctx.logger?.warn?.(`dsh-mode-model-link: ${wantPlan ? 'plan' : 'build'} sync failed: ${error instanceof Error ? error.message : String(error)}`)
			})
		})
	}, { global: true })

	// Opt-in: a model picked by hand while sitting in a mode becomes that mode's
	// default. Off unless the row config sets `autoPin: true`.
	if (autoPin) ctx.on('session/event', (session, event) => {
		if (event?.type !== 'model/selection') return
		if (session?.header?.parentSession !== undefined) return
		if (applying !== 0) return
		queueMicrotask(() => {
			const agent = ctx.agents.get(session.id)
			if (agent === undefined || agent.model === undefined) return
			const key = effectivePlan(session) === true ? 'plan' : 'build'
			// Our own /mode selection already equals the target: only a different
			// pick is a manual choice worth persisting.
			if (sameRoute(agent.model.current(), targets[key])) return
			pinTarget(agent, key, new AbortController().signal).catch((error) => {
				ctx.logger?.warn?.(`dsh-mode-model-link: auto-pin failed: ${error instanceof Error ? error.message : String(error)}`)
			})
		})
	}, { global: true })
}
