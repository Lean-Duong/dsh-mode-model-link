/**
 * dsh-model-per-mode — one action that flips plan/build mode AND the model
 * that suits it, for as many named modes as you care to declare.
 *
 *   /mode                        toggle (plan <-> build), landing in that flag's default mode
 *   /mode <mode-id>              land in plan or build mode with that mode's model
 *   /mode plan | /mode build     shorthand for the flag's default mode
 *   /mode list | /mode help      list every configured mode and mark the current one
 *   /mode pin [<mode-id>]        make the composer's current model that mode's default
 *   /mode rename <id> <new-id>   rename a mode id in the profile patch (defaults follow it)
 *   /mode label <id> <text|->    set or clear a mode's display name (the id keeps working)
 *   /mode reset                  drop the stored pin, back to the bundle defaults
 *
 * Config accepts either the named form (recommended):
 *
 *   modes:
 *     plan-deep:  { plan: true,  provider: p, model: m, reasoningEffort: high }
 *     plan-cheap: { plan: true,  provider: p, model: m, label: Brainstorm }
 *     build-fast: { plan: false, provider: p, model: m }
 *   defaultPlan: plan-deep        # optional; first plan mode otherwise
 *   defaultBuild: build-fast      # optional; first build mode otherwise
 *
 * `label` is display-only for UI, but `/mode` also accepts it (case-insensitive,
 * with `_`, `-`, `.` and spaces treated alike), so `/mode Quick plan` selects
 * `plan-cheap` even though the id is what `pin` and scripts keep using.
 *
 * `chipPlacement` ('composer' by default, or 'header'/'both') moves the optional
 * client chip to the chat composer, away from header widgets owned by skins like
 * dsh-claude-style; the header slot stays available as an opt-in.
 *
 * ...or the original two-key form, which is read as the modes `plan` and `build`:
 *
 *   plan:  { provider: p, model: m, reasoningEffort: high }
 *   build: { provider: p, model: m, reasoningEffort: low }
 *
 * `/mode pin` writes through `configEditor` into the live profile patch and the
 * ConfigEditor reloads the row in place, so retargeting a mode never needs a
 * hand-edited YAML file nor a restart. A legacy two-key row is migrated to the
 * named form the first time it is pinned.
 *
 * A Host-side `session/event` observer keeps the pair in sync whichever surface
 * changed the mode (the composer Plan chip, `+ -> Plan`, or a typed `/plan`), so
 * leaving plan mode by the chip also restores the fast model.
 *
 * The Host half is complete on its own: a profile without the client bundle
 * still gets `/mode` (the Web GUI lists it under `+` -> Commands). When the
 * client bundle IS loaded, it adds a mode picker to the chat composer (or the
 * session header if asked) that talks to this plugin over the JSON API below.
 *
 * Everything is logged into the Session, never kept in page state:
 * `/plan` appends `plan/mode`, `agent.model.select()` appends `model/selection`,
 * so both halves survive a restart on their own.
 */

export const name = 'dsh-model-per-mode'

/** Services that must be composed before this plugin activates. */
export const inject = ['commands', 'sessionProjections', 'agents', 'llm']

/** The profile patch row that carries this plugin's config. */
const ROW_ID = 'model-per-mode'

/** Prefix of the small JSON API the optional client bundle reads. */
export const API = '/dsh-model-per-mode/api/'

/** Largest request body the pin/select route accepts, in bytes. */
const MAX_BODY = 64 * 1024

/**
 * Read one `{ provider, model, reasoningEffort? }` selection.
 * @param raw - the raw config value.
 * @param where - a human-readable path for error messages.
 * @returns a frozen model selection.
 */
export function readTarget(raw, where) {
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
		throw new TypeError(`${where} must be an object shaped { provider, model, reasoningEffort? }`)
	const { provider, model, reasoningEffort } = raw
	if (typeof provider !== 'string' || provider.trim() === '') throw new TypeError(`${where}.provider must be a non-empty string`)
	if (typeof model !== 'string' || model.trim() === '') throw new TypeError(`${where}.model must be a non-empty string`)
	const target = { provider: provider.trim(), model: model.trim() }
	if (reasoningEffort !== undefined && reasoningEffort !== null && reasoningEffort !== '') {
		if (typeof reasoningEffort !== 'string') throw new TypeError(`${where}.reasoningEffort must be a string when supplied`)
		target.reasoningEffort = reasoningEffort.trim()
	}
	return Object.freeze(target)
}

/** One configured mode: an id, the plan flag it belongs to, its model, and its display name. */
function readMode(id, raw, where) {
	const target = readTarget(raw, where)
	const { plan, label } = raw
	if (typeof plan !== 'boolean') throw new TypeError(`${where}.plan must be true (plan mode) or false (build mode)`)
	let name
	if (label !== undefined && label !== null && label !== '') {
		if (typeof label !== 'string') throw new TypeError(`${where}.label must be a string when supplied`)
		name = label.trim()
		if (name === '') throw new TypeError(`${where}.label must not be blank when supplied`)
		if (name.length > 40) throw new TypeError(`${where}.label must be at most 40 characters`)
	}
	return Object.freeze({ id, plan, target, label: name })
}

/** Mode ids are used verbatim as `/mode` arguments and as YAML keys. */
const MODE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/** Where the optional client chip renders: the chat composer by default. */
const CHIP_PLACEMENTS = ['composer', 'header', 'both']

/** Read `chipPlacement`, defaulting to the composer; reject any other value. */
function readChipPlacement(row) {
	const value = row.chipPlacement
	if (value === undefined || value === null || value === '') return 'composer'
	if (typeof value !== 'string' || CHIP_PLACEMENTS.includes(value.trim()) === false)
		throw new TypeError(`config.chipPlacement must be one of ${CHIP_PLACEMENTS.join(', ')}`)
	return value.trim()
}

/**
 * Normalize the row config into `{ modes: Map, defaults, autoPin, chipPlacement }`.
 *
 * Accepts the named shape (`modes` + optional `defaultPlan`/`defaultBuild`) and
 * the original two-key shape (`plan`/`build`), so an existing installed profile
 * keeps working after an upgrade without editing YAML.
 * @param config - the patch row's `config` object.
 * @returns the frozen normalized config.
 */
export function normalizeConfig(config) {
	const row = config ?? {}
	if (row === null || typeof row !== 'object' || Array.isArray(row))
		throw new TypeError('the model-per-mode row config must be an object')

	/** Pick the default mode id for one flag, from an explicit name or the first match. */
	const pick = (modes, flag, explicit, label) => {
		if (explicit !== undefined && explicit !== null && explicit !== '') {
			const wanted = String(explicit).trim()
			const mode = modes.get(wanted)
			if (mode === undefined) throw new TypeError(`config.${label} names "${wanted}", which config.modes does not declare`)
			if (mode.plan !== flag) throw new TypeError(`config.${label} names "${wanted}", which is not a ${flag ? 'plan' : 'build'} mode`)
			return mode.id
		}
		for (const mode of modes.values()) if (mode.plan === flag) return mode.id
		return undefined
	}

	if (row.modes !== undefined) {
		if (row.modes === null || typeof row.modes !== 'object' || Array.isArray(row.modes))
			throw new TypeError('config.modes must be an object mapping a mode id to { plan, provider, model, reasoningEffort? }')
		const modes = new Map()
		for (const [rawId, value] of Object.entries(row.modes)) {
			const id = String(rawId).trim()
			if (!MODE_ID.test(id))
				throw new TypeError(`config.modes["${rawId}"]: a mode id may only contain letters, digits, ".", "_" and "-", and may not start with a punctuation mark`)
			if (modes.has(id)) throw new TypeError(`config.modes declares "${id}" twice`)
			modes.set(id, readMode(id, value, `config.modes["${rawId}"]`))
		}
		if (modes.size === 0) throw new TypeError('config.modes must declare at least one mode')
		return Object.freeze({
			modes,
			defaults: Object.freeze({
				true: pick(modes, true, row.defaultPlan, 'defaultPlan'),
				false: pick(modes, false, row.defaultBuild, 'defaultBuild'),
			}),
			autoPin: row.autoPin === true,
			chipPlacement: readChipPlacement(row),
		})
	}

	// Original two-key form: read it as the modes `plan` and `build`.
	const planMode = readMode('plan', { ...(row.plan ?? {}), plan: true }, 'config.plan')
	const buildMode = readMode('build', { ...(row.build ?? {}), plan: false }, 'config.build')
	return Object.freeze({
		modes: new Map([[planMode.id, planMode], [buildMode.id, buildMode]]),
		defaults: Object.freeze({ true: planMode.id, false: buildMode.id }),
		autoPin: row.autoPin === true,
		chipPlacement: readChipPlacement(row),
	})
}

/** Whether two selections name the same route and effort. */
function sameRoute(left, right) {
	return left !== undefined
		&& left !== null
		&& left.provider === right.provider
		&& left.model === right.model
		&& left.reasoningEffort === right.reasoningEffort
}

/** The short display name: the configured `label`, else the id. */
export function nameOf(mode) {
	return mode.label ?? mode.id
}

/** One-line display label for a mode. */
function labelOf(mode) {
	const { provider, model, reasoningEffort } = mode.target
	return `${nameOf(mode)} · ${provider}/${model}${reasoningEffort === undefined ? '' : ` · ${reasoningEffort}`}`
}

/**
 * Install `/mode`, the mode/model observer, and the client API.
 * @param ctx - the plugin context.
 * @param config - the `model-per-mode` row config.
 */
export function apply(ctx, config) {
	let normal
	try {
		normal = normalizeConfig(config)
	} catch (error) {
		// Inert beats crashing the Host: log loudly and leave the rest of DSH alone.
		ctx.logger?.error?.(`dsh-model-per-mode: ${error instanceof Error ? error.message : String(error)} — /mode is disabled`)
		return
	}

	const { modes } = normal
	// Reassigned when `/mode rename` moves a default onto the new id.
	let defaults = { ...normal.defaults }
	const { autoPin } = normal
	/** Guards the opt-in autoPin observer from reacting to our own selections. */
	let applying = 0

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

	/** The configured mode whose route the agent is already on, if any. */
	function modeOf(agent) {
		const current = agent.model?.current?.()
		if (current === undefined || current === null) return undefined
		for (const mode of modes.values()) if (sameRoute(current, mode.target)) return mode
		return undefined
	}

	/** The default mode for one plan flag, resolved from the config. */
	function defaultModeFor(wantPlan) {
		const id = defaults[wantPlan === true ? 'true' : 'false']
		return id === undefined ? undefined : modes.get(id)
	}

	/**
	 * Look a mode up by id, case-insensitively — `/mode` lowercases its argument
	 * before resolving, so an id declared with capitals still answers.
	 * @param arg - the raw argument.
	 * @returns the mode, or undefined.
	 */
	function findMode(arg) {
		if (typeof arg !== 'string' || arg === '') return undefined
		const exact = modes.get(arg)
		if (exact !== undefined) return exact
		const lower = arg.toLowerCase()
		for (const mode of modes.values()) if (mode.id.toLowerCase() === lower) return mode
		return undefined
	}

	/** Resolve a `/mode` argument: an explicit id wins over a flag keyword. */
	function resolveVerb(verb) {
		const named = findMode(verb)
		if (named !== undefined) return { mode: named }
		if (verb === 'plan' || verb === 'build') {
			const mode = defaultModeFor(verb === 'plan')
			if (mode === undefined) return { error: `no ${verb} mode is configured — add one under config.modes in the profile patch` }
			return { mode }
		}
		const available = [...modes.keys()].join(', ')
		return { error: `/mode takes a mode id or display name (${available}), "list"/"help", "pin", "rename", "label", or "reset" (got "${verb}")` }
	}

	/**
	 * Compare user input against a mode's id and display name, treating `_`, `-`,
	 * `.` and spaces alike so `/mode Quick plan` and `/mode quick_plan` both work.
	 * @param text - the raw text to compare.
	 * @returns a normalized comparison key.
	 */
	const foldName = (text) => String(text ?? '').toLowerCase().trim().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ')

	/**
	 * Match one `/mode` argument to a configured mode. Exact id first, then a
	 * case-insensitive id, then folded display names; several matches are an
	 * ambiguity error rather than an arbitrary pick.
	 * @param arg - the text after `/mode` (may contain spaces, e.g. "Quick plan").
	 * @returns `{ mode }`, `{ error }`, or `undefined` for no match.
	 */
	function matchMode(arg) {
		if (typeof arg !== 'string' || arg.trim() === '') return undefined
		const byId = findMode(arg.trim())
		if (byId !== undefined) return { mode: byId }
		const folded = foldName(arg)
		const hits = [...modes.values()].filter((mode) => foldName(mode.id) === folded || foldName(mode.label) === folded)
		if (hits.length === 1) return { mode: hits[0] }
		if (hits.length > 1) return { error: `"${arg}" matches several modes (${hits.map((mode) => mode.id).join(', ')}) — use a mode id` }
		return undefined
	}

	/**
	 * Validate the target, then move both halves. Validation runs first so a
	 * typo in the config can never write a broken `model/selection` into the
	 * durable Session log. Both steps are idempotent, so a repeated call is
	 * harmless.
	 * @param agent - the receiving Agent.
	 * @param mode - the mode to land in.
	 * @param signal - cancellation owned by the caller (never absent).
	 * @returns the applied mode.
	 */
	async function applyMode(agent, mode, signal) {
		await ctx.llm.resolveCallConfig({ ...mode.target }, signal)
		if (effectivePlan(agent.session) !== mode.plan) {
			const outcome = await ctx.commands.execute(agent, mode.plan ? '/plan' : '/plan off', [], signal)
			if (outcome === undefined) throw new Error('the /plan command is not registered for this session')
			if (outcome.result.kind === 'error') throw new Error(outcome.result.text)
		}
		applying += 1
		try {
			agent.model.select({ ...mode.target })
		} finally {
			applying -= 1
		}
		return mode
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
	 * Return a copy of the row config in the named shape. A row still in the
	 * legacy two-key shape is migrated here, so the patch file ends up
	 * self-describing instead of carrying both forms at once.
	 * @param now - the currently loaded row config.
	 * @returns a shallow copy whose `modes` map is safe to mutate.
	 */
	function namedRow(now) {
		const next = { ...(now ?? {}) }
		const named = next.modes !== undefined && next.modes !== null && typeof next.modes === 'object' && !Array.isArray(next.modes)
		if (!named) {
			const migrated = {}
			if (next.plan !== undefined) migrated.plan = { ...next.plan, plan: true }
			if (next.build !== undefined) migrated.build = { ...next.build, plan: false }
			delete next.plan
			delete next.build
			next.modes = migrated
		} else {
			next.modes = { ...next.modes }
		}
		return next
	}

	/**
	 * Return the row config with one mode's model replaced.
	 * @param now - the currently loaded row config.
	 * @param key - the mode id to retarget.
	 * @param target - the new `{ provider, model, reasoningEffort? }`.
	 * @returns the new row config.
	 */
	function rowWithPin(now, key, target) {
		const next = namedRow(now)
		const existing = next.modes[key]
		next.modes[key] = { ...(existing !== null && typeof existing === 'object' ? existing : {}), ...target }
		return next
	}

	/**
	 * Return the row config with one mode id renamed, defaults following it.
	 * Key order is preserved so the patch reads the same before and after.
	 * @param now - the currently loaded row config.
	 * @param from - the current id.
	 * @param to - the new id.
	 * @returns the new row config.
	 */
	function rowWithRename(now, from, to) {
		const next = namedRow(now)
		const renamed = {}
		for (const [id, value] of Object.entries(next.modes)) renamed[id === from ? to : id] = value
		next.modes = renamed
		if (next.defaultPlan === from) next.defaultPlan = to
		if (next.defaultBuild === from) next.defaultBuild = to
		return next
	}

	/**
	 * Return the row config with one new mode appended.
	 * @param now - the currently loaded row config.
	 * @param id - the new mode id.
	 * @param plan - whether the mode belongs to plan mode.
	 * @param target - the `{ provider, model, reasoningEffort? }` route.
	 * @returns the new row config.
	 */
	function rowWithMode(now, id, plan, target) {
		const next = namedRow(now)
		next.modes[id] = { plan, ...target }
		return next
	}

	/**
	 * Return the row config with one mode deleted. When the deleted mode was the
	 * default for its flag, the first remaining mode of that flag takes over.
	 * @param now - the currently loaded row config.
	 * @param id - the mode to delete.
	 * @param fallback - the replacement default id, or `undefined`.
	 * @returns the new row config.
	 */
	function rowWithoutMode(now, id, fallback) {
		const next = namedRow(now)
		delete next.modes[id]
		if (next.defaultPlan === id) {
			if (fallback === undefined) delete next.defaultPlan
			else next.defaultPlan = fallback
		}
		if (next.defaultBuild === id) {
			if (fallback === undefined) delete next.defaultBuild
			else next.defaultBuild = fallback
		}
		return next
	}

	/**
	 * Return the row config with one flag's default pointed at a mode.
	 * @param now - the currently loaded row config.
	 * @param plan - the flag whose default changes.
	 * @param id - the mode id that becomes the default.
	 * @returns the new row config.
	 */
	function rowWithDefault(now, plan, id) {
		const next = namedRow(now)
		if (plan) next.defaultPlan = id
		else next.defaultBuild = id
		return next
	}

	/**
	 * Return the row config with one mode's display label set, or cleared.
	 * @param now - the currently loaded row config.
	 * @param key - the mode id.
	 * @param text - the new label, or `null` to clear it.
	 * @returns the new row config.
	 */
	function rowWithLabel(now, key, text) {
		const next = namedRow(now)
		const existing = next.modes[key]
		const entry = { ...(existing !== null && typeof existing === 'object' ? existing : {}) }
		if (text === null) delete entry.label
		else entry.label = text
		next.modes[key] = entry
		return next
	}

	/**
	 * Persist the composer's current model as the default for one mode. The
	 * write goes through `configEditor`, which replaces the row config in the
	 * profile patch and reloads that row in place — no restart, no hand-edited YAML.
	 * @param agent - the receiving Agent; its composer seat is the source.
	 * @param mode - the mode to retarget.
	 * @param signal - cancellation owned by the caller.
	 * @returns the pinned target and the reply text.
	 */
	async function pinTarget(agent, mode, signal) {
		const current = agent.model?.current?.()
		if (current === undefined || current === null) throw new Error('the composer has no model selected yet')
		const target = { provider: current.provider, model: current.model }
		if (current.reasoningEffort !== undefined && current.reasoningEffort !== null && current.reasoningEffort !== '')
			target.reasoningEffort = current.reasoningEffort
		const text = `pinned ${mode.id} · ${target.provider}/${target.model}${target.reasoningEffort === undefined ? '' : ` · ${target.reasoningEffort}`} · saved to the profile patch, applied live`
		// Validate before writing so a dead route can never reach the patch file.
		await ctx.llm.resolveCallConfig({ ...target }, signal)
		const { editor, entry } = editorOf()
		// Return the whole row config: every mode stays explicit in the patch, so
		// the file is self-describing and a bundle default change never silently
		// moves a pinned mode.
		await editor.edit(entry, (now) => rowWithPin(now, mode.id, target))
		return text
	}

	/**
	 * Drop the stored pin. Handing the editor the inherited config makes it
	 * remove the override row entirely, so every mode falls back to the bundle.
	 * @returns the reply text.
	 */
	async function resetPin() {
		const { editor, entry } = editorOf()
		await editor.edit(entry, (_now, inherited) => inherited)
		return 'pin cleared · every mode uses the bundle defaults again'
	}

	/** The mode `/mode pin` applies to when the user named none. */
	function pinTargetMode(agent) {
		const current = modeOf(agent)
		if (current !== undefined) return current
		const wantPlan = effectivePlan(agent.session) === true
		return defaultModeFor(wantPlan)
	}

	/**
	 * Rename a mode id in the profile patch, defaults following it, and mirror the
	 * change in memory so the very next `/mode <new-id>` works without a reload.
	 * @param from - the current mode.
	 * @param to - the new id.
	 * @returns the reply text.
	 */
	async function renameMode(from, to) {
		const { editor, entry } = editorOf()
		await editor.edit(entry, (now) => rowWithRename(now, from.id, to))
		const entries = [...modes.entries()].map(([id, mode]) => id === from.id
			? [to, Object.freeze({ ...mode, id: to })]
			: [id, mode])
		modes.clear()
		for (const [id, mode] of entries) modes.set(id, mode)
		const next = { ...defaults }
		for (const key of ['true', 'false']) if (next[key] === from.id) next[key] = to
		defaults = next
		return `renamed ${from.id} → ${to} · ${labelOf(modes.get(to))} · saved to the profile patch, applied live`
	}

	/**
	 * Set or clear one mode's display label in the profile patch. The id stays the
	 * same, so `/mode <id>`, `pin` and any script keep working.
	 * @param mode - the mode to rename.
	 * @param text - the new label, or `null` to clear it.
	 * @returns the reply text.
	 */
	async function labelMode(mode, text) {
		if (text !== null && text.length > 40) throw new Error('a label may be at most 40 characters')
		const { editor, entry } = editorOf()
		await editor.edit(entry, (now) => rowWithLabel(now, mode.id, text))
		const updated = Object.freeze({ ...mode, label: text ?? undefined })
		modes.set(mode.id, updated)
		return text === null
			? `label cleared · ${labelOf(updated)}`
			: `label set · ${labelOf(updated)} · ${updated.id} still selects it`
	}

	/** `/mode list`: every mode, grouped by flag, with the current one marked. */
	function listText(agent) {
		const current = agent === undefined ? undefined : modeOf(agent)
		const rows = []
		for (const flag of [true, false]) {
			const group = [...modes.values()].filter((mode) => mode.plan === flag)
			if (group.length === 0) {
				rows.push(`${flag ? 'plan' : 'build'}: (none configured)`)
				continue
			}
			const isDefault = defaults[flag ? 'true' : 'false']
			rows.push(`${flag ? 'plan' : 'build'}:`)
			for (const mode of group) {
				const marks = []
				if (mode.id === isDefault) marks.push('default')
				if (current !== undefined && mode.id === current.id) marks.push('current')
				rows.push(`  ${labelOf(mode)}  (id: ${mode.id})${marks.length === 0 ? '' : `  [${marks.join(', ')}]`}`)
			}
		}
		return rows.join('\n')
	}

	// The hint is built from the configured ids so the composer shows the real
	// targets, not just "[<mode-id>]". Kept short enough to read in one line.
	const hint = `[${[...modes.keys()].join('|')}|plan|build|list|help|pin [<mode-id>]|rename <id> <new-id>|label <id> <text|->|reset]`

	ctx.effect(() => ctx.commands.register({
		name: 'mode',
		description: 'Switch plan/build mode and its model by mode id or display name; /mode list shows them all',
		input: { hint },
		handler: async ({ agent, rawInput, signal }) => {
			if (agent === undefined) return { kind: 'error', text: '/mode needs an agent session' }
			const rawParts = String(rawInput ?? '').trim().split(/\s+/).filter((part) => part !== '')
			// Verbs match case-insensitively; a label keeps the case the user typed.
			const parts = rawParts.map((part) => part.toLowerCase())
			const verb = parts[0] ?? ''
			const fail = (message) => ({ kind: 'error', text: message })
			const withList = (message) => ({ kind: 'error', text: `${message}\n\n${listText(agent)}` })

			if (verb === 'rename') {
				const from = findMode(parts[1])
				const to = parts[2]
				if (from === undefined)
					return fail(`/mode rename takes an existing mode id (${[...modes.keys()].join(', ')}) and the new id (got "${rawParts[1] ?? ''}")`)
				if (to === undefined) return fail('/mode rename needs the new id, e.g. /mode rename plan-deep brain')
				if (!MODE_ID.test(to))
					return fail(`/mode rename: "${to}" is not a valid id — letters, digits, ".", "_" and "-" only, and it may not start with punctuation`)
				if (to === from.id) return fail(`/mode rename: "${to}" is already that mode's id`)
				if (findMode(to) !== undefined) return fail(`/mode rename: "${to}" is already taken`)
				if (rawParts.length > 3) return fail('/mode rename takes exactly two arguments: <id> <new-id>')
				try {
					return { kind: 'success', text: await renameMode(from, to) }
				} catch (error) {
					return fail(`/mode rename: ${error instanceof Error ? error.message : String(error)}`)
				}
			}

			if (verb === 'label' || verb === 'label-clear') {
				const mode = findMode(parts[1])
				if (mode === undefined)
					return fail(`/mode label takes a mode id (${[...modes.keys()].join(', ')}) and the display text (got "${rawParts[1] ?? ''}")`)
				const text = rawParts.slice(2).join(' ')
				if (verb === 'label' && text === '') return fail('/mode label needs the display text, or "/mode label <id> -" to clear it')
				try {
					return { kind: 'success', text: await labelMode(mode, verb === 'label-clear' || text === '-' || text === 'clear' ? null : text) }
				} catch (error) {
					return fail(`/mode label: ${error instanceof Error ? error.message : String(error)}`)
				}
			}

			if (verb === 'reset') {
				if (parts.length > 1) return fail('/mode reset takes no argument')
				try {
					return { kind: 'success', text: await resetPin() }
				} catch (error) {
					return fail(`/mode reset: ${error instanceof Error ? error.message : String(error)}`)
				}
			}

			if (verb === 'list' || verb === 'help') {
				if (parts.length > 1) return fail(`/mode ${verb} takes no argument`)
				return { kind: 'success', text: listText(agent) }
			}

			if (verb === 'pin') {
				const requested = parts[1]
				const named = findMode(requested)
				if (requested !== undefined && requested !== 'plan' && requested !== 'build' && named === undefined)
					return fail(`/mode pin takes a mode id (${[...modes.keys()].join(', ')}) or nothing (got "${requested}")`)
				const mode = requested === undefined
					? pinTargetMode(agent)
					: (named ?? defaultModeFor(requested === 'plan'))
				if (mode === undefined)
					return fail(requested === undefined
						? '/mode pin: the plan projection is unavailable here, name the mode to pin'
						: `/mode pin: no ${requested} mode is configured`)
				try {
					return { kind: 'success', text: await pinTarget(agent, mode, signal) }
				} catch (error) {
					return fail(`/mode pin: ${error instanceof Error ? error.message : String(error)}`)
				}
			}

			let mode
			if (verb === '') {
				// No argument: toggle the flag and land in that flag's default mode.
				mode = defaultModeFor(effectivePlan(agent.session) !== true)
				if (mode === undefined) return fail('/mode: no mode is configured for the other flag')
			} else {
				// A display name may contain spaces ("Quick plan") or use `_` in
				// place of them; try the whole input before falling back to verbs.
				const whole = matchMode(rawParts.join(' '))
				const resolved = whole ?? resolveVerb(verb)
				if (resolved.error !== undefined) return withList(resolved.error)
				mode = resolved.mode
			}
			try {
				const applied = await applyMode(agent, mode, signal)
				return { kind: 'success', text: `${applied.plan ? 'plan' : 'build'} mode · ${labelOf(applied)}` }
			} catch (error) {
				return fail(`/mode: ${error instanceof Error ? error.message : String(error)}`)
			}
		},
	}), 'model-per-mode: /mode')

	// Pair the model with every mode change, not only with /mode. The Session is
	// still publishing this event when the listener runs (`append` re-enters
	// otherwise), so defer one microtask before touching the log.
	ctx.on('session/event', (session, event) => {
		if (event?.type !== 'plan/mode') return
		if (session?.header?.parentSession !== undefined) return
		const agent = ctx.agents.get(session.id)
		if (agent === undefined || agent.model === undefined) return
		const wantPlan = event.data?.active === true
		// Already sitting in a mode of the new flag (a named mode of the same
		// flag is a valid landing spot): leave the choice alone.
		if (modeOf(agent)?.plan === wantPlan) return
		const mode = defaultModeFor(wantPlan)
		if (mode === undefined) return
		queueMicrotask(() => {
			applyMode(agent, mode, new AbortController().signal).catch((error) => {
				ctx.logger?.warn?.(`dsh-model-per-mode: ${wantPlan ? 'plan' : 'build'} sync failed: ${error instanceof Error ? error.message : String(error)}`)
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
			// Our own /mode selection already equals a configured route: only a
			// different pick is a manual choice worth persisting.
			const current = modeOf(agent)
			if (current !== undefined) return
			const mode = pinTargetMode(agent)
			if (mode === undefined) return
			pinTarget(agent, mode, new AbortController().signal).catch((error) => {
				ctx.logger?.warn?.(`dsh-model-per-mode: auto-pin failed: ${error instanceof Error ? error.message : String(error)}`)
			})
		})
	}, { global: true })

	// ── Client API ────────────────────────────────────────────────────────────
	// Only registered where a web server exists; the rest of the plugin does not
	// depend on it, so a headless profile loses nothing but the picker.
	if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (scope) => {
		const json = (res, code, body) => {
			const text = JSON.stringify(body)
			res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
			res.end(text)
		}
		const readBody = (req) => new Promise((resolve, reject) => {
			const chunks = []
			let size = 0
			req.on('data', (chunk) => {
				size += chunk.length
				if (size > MAX_BODY) {
					reject(new Error('request body too large'))
					req.destroy()
					return
				}
				chunks.push(chunk)
			})
			req.on('end', () => {
				const raw = Buffer.concat(chunks).toString('utf8')
				if (raw.trim() === '') return resolve({})
				try { resolve(JSON.parse(raw)) } catch { reject(new Error('request body is not JSON')) }
			})
			req.on('error', reject)
		})
		const sessionOf = (req) => {
			try { return new URL(req.url, 'http://x').searchParams.get('session') ?? '' } catch { return '' }
		}

		/** The flag a session is really in; `undefined` when that cannot be known. */
		const planOf = (session) => {
			if (session === undefined || session === null) return undefined
			try { return effectivePlan(session) } catch { return undefined }
		}

		/** Snapshot of every mode, for the client picker and the settings page. */
		const stateRoute = (req, res) => {
			const agent = ctx.agents.get(sessionOf(req))
			const current = agent === undefined ? undefined : modeOf(agent)
			const flag = planOf(agent?.session)
			json(res, 200, {
				chip: normal.chipPlacement,
				modes: [...modes.values()].map((mode) => ({
					id: mode.id,
					name: nameOf(mode),
					plan: mode.plan,
					label: labelOf(mode),
					provider: mode.target.provider,
					model: mode.target.model,
					reasoningEffort: mode.target.reasoningEffort ?? null,
					isDefault: defaults[mode.plan ? 'true' : 'false'] === mode.id,
					current: current !== undefined && current.id === mode.id,
				})),
				defaults: { plan: defaults.true ?? null, build: defaults.false ?? null },
				currentModeId: current === undefined ? null : current.id,
				mode: current === undefined ? (flag === true ? 'plan' : 'build') : (current.plan ? 'plan' : 'build'),
			})
		}

		/** Apply one mode for one session; the client never changes a model itself. */
		const selectRoute = async (req, res) => {
			let body
			try { body = await readBody(req) } catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			const sessionId = typeof body.session === 'string' ? body.session : ''
			const agent = ctx.agents.get(sessionId)
			if (agent === undefined) {
				json(res, 404, { error: 'that session is not live' })
				return
			}
			const mode = modes.get(String(body.mode ?? ''))
			if (mode === undefined) {
				json(res, 400, { error: `unknown mode "${String(body.mode ?? '')}"` })
				return
			}
			try {
				const applied = await applyMode(agent, mode, new AbortController().signal)
				json(res, 200, { ok: true, text: `${applied.plan ? 'plan' : 'build'} mode · ${labelOf(applied)}` })
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
			}
		}

		/** Parse a JSON body, answering 400 itself and returning `undefined`. */
		const bodyOf = async (req, res) => {
			try { return await readBody(req) } catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return undefined
			}
		}

		// The provider/model catalog changes rarely and listing it can be slow on
		// OAuth-backed providers, so one Settings visit pays it at most once.
		let catalog = null
		const catalogRoute = async (req, res) => {
			if (catalog !== null) {
				json(res, 200, { providers: catalog })
				return
			}
			const llm = ctx.llm
			const providers = []
			if (typeof llm?.listProviders === 'function') {
				for (const provider of llm.listProviders() ?? []) {
					if (provider === null || typeof provider !== 'object' || provider.id === undefined) continue
					let models = []
					try {
						models = (await llm.listModels(provider.id)) ?? []
					} catch { models = [] }
					providers.push({
						id: String(provider.id),
						name: typeof provider.name === 'string' && provider.name !== '' ? provider.name : String(provider.id),
						models: models
							.map((model) => (typeof model === 'string' ? model : model?.id))
							.filter((id) => typeof id === 'string' && id !== ''),
					})
				}
			}
			catalog = providers
			json(res, 200, { providers })
		}

		/** Retarget one mode, optionally with a new display label. */
		const saveRoute = async (req, res) => {
			const body = await bodyOf(req, res)
			if (body === undefined) return
			const mode = findMode(String(body.id ?? ''))
			if (mode === undefined) {
				json(res, 400, { error: `unknown mode "${String(body.id ?? '')}"` })
				return
			}
			let target
			try { target = readTarget(body, `mode "${mode.id}"`) } catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			// `label` is tri-state: absent keeps the current one, null clears it.
			let label
			if (body.label === undefined) label = mode.label
			else if (body.label === null || body.label === '') label = null
			else if (typeof body.label === 'string') label = body.label.trim() === '' ? null : body.label.trim()
			else {
				json(res, 400, { error: 'label must be a string or null' })
				return
			}
			if (label !== null && label !== undefined && label.length > 40) {
				json(res, 400, { error: 'a label may be at most 40 characters' })
				return
			}
			// Validate before writing so a dead route can never reach the patch file.
			try {
				await ctx.llm.resolveCallConfig({ ...target }, new AbortController().signal)
			} catch (error) {
				json(res, 400, { error: `cannot use ${target.provider}/${target.model}: ${error instanceof Error ? error.message : String(error)}` })
				return
			}
			try {
				const { editor, entry } = editorOf()
				await editor.edit(entry, (now) => {
					const withTarget = rowWithPin(now, mode.id, target)
					if (label === undefined) return withTarget
					return rowWithLabel(withTarget, mode.id, label)
				})
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			const updated = Object.freeze({ ...mode, target: Object.freeze(target), label: label ?? undefined })
			modes.set(mode.id, updated)
			json(res, 200, { ok: true, id: updated.id, label: labelOf(updated) })
		}

		/** The first free auto-generated id for a flag. */
		const freeId = (plan) => {
			for (let i = 1; ; i += 1) {
				const id = `${plan ? 'plan' : 'build'}-custom-${i}`
				if (!modes.has(id)) return id
			}
		}

		/** Add one mode, using the first catalog model when none is named. */
		const addRoute = async (req, res) => {
			const body = await bodyOf(req, res)
			if (body === undefined) return
			const plan = body.plan === true
			let id = typeof body.id === 'string' ? body.id.trim() : ''
			if (id === '') id = freeId(plan)
			if (!MODE_ID.test(id)) {
				json(res, 400, { error: `"${id}" is not a valid mode id (letters, digits, ".", "_", "-")` })
				return
			}
			if (modes.has(id)) {
				json(res, 400, { error: `a mode called "${id}" already exists` })
				return
			}
			let target
			try {
				const provider = typeof body.provider === 'string' && body.provider.trim() !== '' ? body.provider : undefined
				if (provider === undefined) throw new Error('provider is required')
				target = readTarget({ ...body, provider }, 'new mode')
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			try {
				await ctx.llm.resolveCallConfig({ ...target }, new AbortController().signal)
			} catch (error) {
				json(res, 400, { error: `cannot use ${target.provider}/${target.model}: ${error instanceof Error ? error.message : String(error)}` })
				return
			}
			try {
				const { editor, entry } = editorOf()
				await editor.edit(entry, (now) => rowWithMode(now, id, plan, target))
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			const mode = Object.freeze({ id, plan, target: Object.freeze(target), label: undefined })
			modes.set(id, mode)
			const key = plan ? 'true' : 'false'
			if (defaults[key] === undefined) defaults = { ...defaults, [key]: id }
			json(res, 200, { ok: true, id, label: labelOf(mode) })
		}

		/** Delete one mode, promoting a same-flag replacement when it was the default. */
		const removeRoute = async (req, res) => {
			const body = await bodyOf(req, res)
			if (body === undefined) return
			const mode = findMode(String(body.id ?? ''))
			if (mode === undefined) {
				json(res, 400, { error: `unknown mode "${String(body.id ?? '')}"` })
				return
			}
			const sameFlag = [...modes.values()].filter((candidate) => candidate.plan === mode.plan && candidate.id !== mode.id)
			if (sameFlag.length === 0) {
				json(res, 400, { error: `"${mode.id}" is the last ${mode.plan ? 'plan' : 'build'} mode and cannot be removed` })
				return
			}
			const key = mode.plan ? 'true' : 'false'
			const fallback = defaults[key] === mode.id ? sameFlag[0].id : undefined
			try {
				const { editor, entry } = editorOf()
				await editor.edit(entry, (now) => rowWithoutMode(now, mode.id, fallback))
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			modes.delete(mode.id)
			if (fallback !== undefined) defaults = { ...defaults, [key]: fallback }
			json(res, 200, { ok: true, id: mode.id, fallback: fallback ?? null })
		}

		/** Point one flag's default at a mode. */
		const defaultRoute = async (req, res) => {
			const body = await bodyOf(req, res)
			if (body === undefined) return
			const mode = findMode(String(body.id ?? ''))
			if (mode === undefined) {
				json(res, 400, { error: `unknown mode "${String(body.id ?? '')}"` })
				return
			}
			const plan = body.plan === true || body.plan === 'plan' ? true : mode.plan
			if (plan !== mode.plan) {
				json(res, 400, { error: `"${mode.id}" is a ${mode.plan ? 'plan' : 'build'} mode` })
				return
			}
			try {
				const { editor, entry } = editorOf()
				await editor.edit(entry, (now) => rowWithDefault(now, plan, mode.id))
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : String(error) })
				return
			}
			defaults = { ...defaults, [plan ? 'true' : 'false']: mode.id }
			json(res, 200, { ok: true, id: mode.id })
		}

		for (const [path, handler] of [
			[`${API}state`, stateRoute],
			[`${API}select`, selectRoute],
			[`${API}catalog`, catalogRoute],
			[`${API}save`, saveRoute],
			[`${API}add`, addRoute],
			[`${API}remove`, removeRoute],
			[`${API}default`, defaultRoute],
		]) {
			scope.effect(() => scope.webServer.register({
				kind: 'exact',
				path,
				// Promise.resolve() first so a synchronous throw inside the handler is
				// caught here too; otherwise the server answers with a bare 400.
				handler: (req, res) => Promise.resolve().then(() => handler(req, res)).catch((error) => {
					ctx.logger?.warn?.(`dsh-model-per-mode: ${path} failed: ${error instanceof Error ? error.message : String(error)}`)
					if (!res.headersSent) json(res, 500, { error: 'internal' })
				}),
			}), `model-per-mode: ${path}`)
		}
	})
}
