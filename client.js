/**
 * dsh-model-per-mode — client half.
 *
 * Two surfaces, one Host plugin behind them:
 * - a mode picker chip showing the mode the session is in, with a popover listing
 *   every configured mode together with the provider/model/effort behind it. It
 *   sits at the left of the chat composer tool row by default (`chipPlacement:
 *   composer`), away from header widgets owned by skins like dsh-claude-style;
 *   `chipPlacement: header` / `both` opt into the old session-header slot;
 * - a "Mode & model" page in Settings, where the modes can be retargeted,
 *   renamed, added, removed and marked as the default — the model is chosen
 *   from the provider catalog instead of hand-editing YAML.
 *
 * The browser never changes a model on its own: both surfaces POST to the Host
 * plugin, which validates the route and writes it through `configEditor`.
 *
 * Loaded only when the profile composes the client bundle (`dsh.client` in
 * package.json). A profile without it keeps `/mode` and loses only these views.
 */

window.__ModuleLoader__.load({
	id: 'dsh-model-per-mode',
	factory: (require) => {
		const module = { exports: {} }
		const exports = module.exports
		const React = require('react')
		const h = React.createElement

		const API = '/dsh-model-per-mode/api/'
		const POLL_MS = 5000
		const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh']

		const CSS = {
			// ── mode picker chip ──
			wrap: { position: 'relative', display: 'inline-flex', alignItems: 'center' },
			chip: {
				display: 'inline-flex', alignItems: 'center', gap: '6px', maxWidth: '260px',
				padding: '0 8px', height: '26px', borderRadius: '6px', cursor: 'pointer',
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.28))',
				background: 'transparent',
				color: 'var(--dsw-alias-text-secondary, inherit)',
				font: 'inherit', fontSize: '12px', lineHeight: '1.2',
			},
			dot: { width: '7px', height: '7px', borderRadius: '50%', flex: '0 0 auto' },
			name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
			caret: { opacity: '.55', fontSize: '9px', flex: '0 0 auto' },
			pop: {
				position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 60,
				minWidth: '320px', maxHeight: '60vh', overflowY: 'auto', padding: '6px',
				borderRadius: '10px',
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.28))',
				background: 'var(--dsw-alias-bg-elevated, Canvas)',
				boxShadow: '0 10px 30px rgba(0,0,0,.18)',
			},
			group: { padding: '6px 8px 2px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '.06em', opacity: '.55' },
			item: {
				display: 'flex', alignItems: 'center', gap: '8px', width: '100%',
				padding: '6px 8px', borderRadius: '7px', border: '0', cursor: 'pointer',
				background: 'transparent', color: 'inherit', font: 'inherit',
				fontSize: '12px', textAlign: 'left',
			},
			itemCurrent: { background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,.12))' },
			itemLabel: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
			itemBody: { flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1px' },
			sub: { fontSize: '11px', opacity: '.62', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
			check: { flex: '0 0 12px', fontSize: '11px', opacity: '.85', textAlign: 'center' },
			badge: { flex: '0 0 auto', fontSize: '10px', opacity: '.55' },
			note: { padding: '6px 8px', fontSize: '11.5px', opacity: '.6' },

			// ── settings page ──
			page: { display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '760px', padding: '2px 0 18px' },
			hint: { margin: 0, fontSize: '12px', lineHeight: '1.55', opacity: '.68' },
			section: { display: 'flex', flexDirection: 'column', gap: '6px' },
			groupTitle: { fontSize: '11px', textTransform: 'uppercase', letterSpacing: '.06em', opacity: '.55' },
			card: {
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.24))',
				borderRadius: '10px', overflow: 'hidden',
				background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,.05))',
			},
			row: {
				display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px',
				padding: '9px 11px', borderTop: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.16))',
			},
			rowFirst: { borderTop: '0' },
			nameInput: {
				flex: '0 1 150px', minWidth: '110px', height: '28px', padding: '0 8px',
				borderRadius: '7px', font: 'inherit', fontSize: '12px',
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.28))',
				background: 'var(--dsw-alias-bg-elevated, Canvas)', color: 'inherit',
			},
			select: {
				height: '28px', maxWidth: '190px', borderRadius: '7px', padding: '0 6px',
				font: 'inherit', fontSize: '12px',
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.28))',
				background: 'var(--dsw-alias-bg-elevated, Canvas)', color: 'inherit',
			},
			spacer: { flex: '1 1 8px' },
			button: {
				height: '28px', padding: '0 9px', borderRadius: '7px', cursor: 'pointer',
				font: 'inherit', fontSize: '12px',
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.28))',
				background: 'transparent', color: 'inherit',
			},
			buttonOn: {
				height: '28px', padding: '0 9px', borderRadius: '7px', cursor: 'default',
				font: 'inherit', fontSize: '11px', opacity: '.7',
				border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,.28))',
				background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,.12))', color: 'inherit',
			},
			error: { fontSize: '12px', color: 'var(--dsw-alias-state-danger-primary, #d33)' },
			ok: { fontSize: '12px', opacity: '.6' },

			// In the composer the popover must open upward, above the input box.
			popComposer: { bottom: 'calc(100% + 6px)', top: 'auto', left: 0, right: 'auto' },
			chipComposer: { marginRight: '6px' },
		}

		function groupOf(modes) {
			const out = { plan: [], build: [] }
			for (const mode of modes) (mode.plan ? out.plan : out.build).push(mode)
			return out
		}

		/** The model line under a mode's name, e.g. `opencode-go/deepseek-v4-pro · high`. */
		function targetText(mode) {
			const effort = typeof mode.reasoningEffort === 'string' && mode.reasoningEffort !== ''
				? ` · ${mode.reasoningEffort}`
				: ''
			return `${mode.provider}/${mode.model}${effort}`
		}

		const visibleName = (mode) => (typeof mode.name === 'string' && mode.name !== '' ? mode.name : mode.id)

		/** Shared JSON helpers; both surfaces talk to the Host plugin this way. */
		function readJson(path) {
			if (typeof fetch !== 'function') return Promise.resolve(null)
			return fetch(`${API}${path}`, { headers: { accept: 'application/json' } })
				.then((res) => (res.ok ? res.json() : null))
				.catch(() => null)
		}

		function postJson(path, body) {
			if (typeof fetch !== 'function') return Promise.reject(new Error('fetch is unavailable'))
			return fetch(`${API}${path}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
			}).then((res) => res.json().then((payload) => ({ ok: res.ok, body: payload })).catch(() => ({ ok: res.ok, body: null })))
		}

		function ModePicker(props) {
			const sid = props.sid
			const placement = props.placement === 'composer' ? 'composer' : 'header'
			const [state, setState] = React.useState(null)
			const [open, setOpen] = React.useState(false)
			const [busy, setBusy] = React.useState(false)
			const [error, setError] = React.useState('')
			const boxRef = React.useRef(null)

			React.useEffect(() => {
				if (!sid) return undefined
				let live = true
				const read = () => {
					readJson(`state?session=${encodeURIComponent(sid)}`)
						.then((next) => { if (live && next !== null) setState(next) })
				}
				read()
				const timer = setInterval(read, POLL_MS)
				return () => { live = false; clearInterval(timer) }
			}, [sid])

			React.useEffect(() => {
				if (!open) return undefined
				const away = (event) => {
					const box = boxRef.current
					if (box !== null && typeof box.contains === 'function' && box.contains(event.target)) return
					setOpen(false)
				}
				const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
				document.addEventListener('mousedown', away)
				document.addEventListener('keydown', onKey)
				return () => {
					document.removeEventListener('mousedown', away)
					document.removeEventListener('keydown', onKey)
				}
			}, [open])

			const modes = state !== null && Array.isArray(state.modes) ? state.modes : []
			const current = modes.find((mode) => mode.current === true) ?? null
			const label = current !== null
				? visibleName(current)
				: (state !== null && typeof state.mode === 'string' ? state.mode : 'mode')
			const isPlan = current !== null ? current.plan === true : (state !== null && state.mode === 'plan')

			// Only render in the slots the profile opted into. `chip` comes from the
			// Host `state` route; default to 'both' until it loads so a one-slot
			// profile never loses its chip during the first poll.
			const chipPlacement = state !== null && typeof state.chip === 'string' ? state.chip : 'both'
			if (placement === 'composer' && chipPlacement !== 'composer' && chipPlacement !== 'both') return null
			if (placement === 'header' && chipPlacement !== 'header' && chipPlacement !== 'both') return null

			const pick = (id) => {
				if (busy) return
				setBusy(true)
				setError('')
				postJson('select', { session: sid, mode: id })
					.then((result) => {
						if (!result.ok) setError(result.body?.error ?? 'could not switch mode')
						else setOpen(false)
					})
					.catch(() => setError('could not reach the mode plugin'))
					.finally(() => setBusy(false))
			}

			const grouped = groupOf(modes)
			// Must be [] rather than null: the popover spreads both sections, and
			// spreading null throws when a profile declares modes of only one flag.
			const section = (title, items) => items.length === 0 ? [] : [
				h('div', { key: `g-${title}`, style: CSS.group }, title),
				...items.map((mode) => h('button', {
					key: mode.id,
					type: 'button',
					style: { ...CSS.item, ...(mode.current === true ? CSS.itemCurrent : {}) },
					onClick: () => pick(mode.id),
					title: mode.label,
					'data-dsh-model-per-mode': `mode-${mode.id}`,
				}, [
					h('span', { key: 'c', style: CSS.check }, mode.current === true ? '✓' : ''),
					h('span', { key: 'body', style: CSS.itemBody }, [
						h('span', { key: 'n', style: CSS.itemLabel }, visibleName(mode)),
						h('span', { key: 's', style: CSS.sub }, targetText(mode)),
					]),
					h('span', { key: 'b', style: CSS.badge }, mode.isDefault === true ? 'default' : ''),
				])),
			]

			return h('div', { ref: boxRef, style: CSS.wrap, 'data-dsh-model-per-mode': placement === 'composer' ? 'composer-wrap' : 'wrap' }, [
				h('button', {
					key: 'chip',
					type: 'button',
					style: placement === 'composer' ? { ...CSS.chip, ...CSS.chipComposer } : CSS.chip,
					onClick: () => setOpen((was) => !was),
					title: current !== null ? current.label : 'Switch mode',
					'aria-haspopup': 'listbox',
					'aria-expanded': open ? 'true' : 'false',
					'data-dsh-model-per-mode': placement === 'composer' ? 'composer-chip' : 'chip',
				}, [
					h('span', { key: 'd', style: { ...CSS.dot, background: isPlan ? 'var(--dsw-alias-state-business-primary, #4f7cff)' : 'var(--dsw-alias-state-success-primary, #2e9e5b)' } }),
					h('span', { key: 'n', style: CSS.name }, label),
					h('span', { key: 'c', style: CSS.caret }, '▾'),
				]),
				open ? h('div', { key: 'pop', style: placement === 'composer' ? { ...CSS.pop, ...CSS.popComposer } : CSS.pop, role: 'listbox', 'data-dsh-model-per-mode': 'popover' }, [
					...section('plan', grouped.plan),
					...section('build', grouped.build),
					error === '' ? null : h('div', { key: 'err', style: { ...CSS.note, color: 'var(--dsw-alias-state-danger-primary, #d33)' } }, error),
					modes.length === 0 ? h('div', { key: 'none', style: CSS.note }, 'No modes configured in the profile patch.') : null,
				]) : null,
			])
		}

		/**
		 * Settings → Mode & model. Every control saves through the Host plugin and
		 * the page re-reads the state, so what is on screen is what the patch holds.
		 */
		function ModeSettings() {
			const [state, setState] = React.useState(null)
			const [catalog, setCatalog] = React.useState([])
			const [error, setError] = React.useState('')
			const [busy, setBusy] = React.useState(false)

			React.useEffect(() => {
				let live = true
				readJson('state').then((next) => { if (live && next !== null) setState(next) })
				readJson('catalog').then((next) => {
					if (live && next !== null && Array.isArray(next.providers)) setCatalog(next.providers)
				})
				return () => { live = false }
			}, [])

			const reload = () => readJson('state').then((next) => {
				if (next !== null) setState(next)
			})

			const send = (path, body) => {
				if (busy) return
				setBusy(true)
				setError('')
				postJson(path, body)
					.then((result) => {
						if (!result.ok) {
							setError(result.body?.error ?? `the plugin refused ${path}`)
							return undefined
						}
						return reload()
					})
					.catch(() => setError('could not reach the mode plugin'))
					.finally(() => setBusy(false))
			}

			const save = (mode, patch) => send('save', {
				id: mode.id,
				provider: patch.provider ?? mode.provider,
				model: patch.model ?? mode.model,
				reasoningEffort: 'reasoningEffort' in patch ? patch.reasoningEffort : (mode.reasoningEffort ?? null),
				...(('label' in patch) ? { label: patch.label } : {}),
			})

			const modelsFor = (provider) => {
				const hit = catalog.find((candidate) => candidate.id === provider)
				return hit !== undefined && Array.isArray(hit.models) ? hit.models : []
			}

			// `name` falls back to the id, so an empty input means "no label set".
			const labelOfMode = (mode) => (mode.name === mode.id ? null : (mode.name ?? null))

			const rowFor = (mode, first) => {
				const providers = catalog.map((candidate) => candidate.id)
				if (providers.indexOf(mode.provider) === -1) providers.push(mode.provider)
				const models = modelsFor(mode.provider).slice()
				if (models.indexOf(mode.model) === -1) models.push(mode.model)
				const isDefault = state !== null && state.defaults !== null && state.defaults !== undefined
					&& (mode.plan ? state.defaults.plan : state.defaults.build) === mode.id
				return h('div', {
					key: mode.id,
					style: { ...CSS.row, ...(first === true ? CSS.rowFirst : {}) },
					'data-dsh-model-per-mode': `row-${mode.id}`,
				}, [
					h('input', {
						key: 'title',
						type: 'text',
						defaultValue: labelOfMode(mode) ?? '',
						placeholder: mode.id,
						title: 'Display name (empty = show the id)',
						style: CSS.nameInput,
						onBlur: (event) => {
							const next = event.target.value.trim()
							if ((next === '' ? null : next) === labelOfMode(mode)) return
							save(mode, { label: next === '' ? null : next })
						},
						onKeyDown: (event) => { if (event.key === 'Enter') event.target.blur() },
					}),
					h('select', {
						key: 'provider',
						style: CSS.select,
						value: mode.provider,
						title: 'Provider',
						onChange: (event) => {
							const provider = event.target.value
							const list = modelsFor(provider)
							save(mode, { provider, model: list.length > 0 ? list[0] : mode.model })
						},
					}, (providers.length === 0 ? [mode.provider] : providers).map((id) => h('option', { key: id, value: id }, id))),
					h('select', {
						key: 'model',
						style: CSS.select,
						value: mode.model,
						title: 'Model',
						onChange: (event) => save(mode, { model: event.target.value }),
					}, (models.length === 0 ? [mode.model] : models).map((id) => h('option', { key: id, value: id }, id))),
					h('select', {
						key: 'effort',
						style: CSS.select,
						value: mode.reasoningEffort ?? '',
						title: 'Reasoning effort',
						onChange: (event) => save(mode, { reasoningEffort: event.target.value === '' ? null : event.target.value }),
					}, EFFORTS.map((effort) => h('option', { key: effort === '' ? 'default' : effort, value: effort }, effort === '' ? 'effort: default' : effort))),
					h('span', { key: 'spacer', style: CSS.spacer }),
					h('button', {
						key: 'default',
						type: 'button',
						style: isDefault ? CSS.buttonOn : CSS.button,
						disabled: busy || isDefault,
						title: 'Use this mode when this flag is on',
						onClick: () => send('default', { id: mode.id, plan: mode.plan }),
						'data-dsh-model-per-mode': `default-${mode.id}`,
					}, isDefault ? 'default' : 'set default'),
					h('button', {
						key: 'remove',
						type: 'button',
						style: CSS.button,
						disabled: busy,
						title: 'Remove this mode',
						onClick: () => {
							if (typeof confirm === 'function' && !confirm(`Remove the mode "${visibleName(mode)}"?`)) return
							send('remove', { id: mode.id })
						},
						'data-dsh-model-per-mode': `remove-${mode.id}`,
					}, '✕'),
				])
			}

			const group = (title, plan) => {
				const modes = state !== null && Array.isArray(state.modes) ? state.modes.filter((mode) => mode.plan === plan) : []
				return h('div', { key: `group-${plan}`, style: CSS.section }, [
					h('div', { key: 'title', style: CSS.groupTitle }, title),
					h('div', { key: 'card', style: CSS.card }, modes.length === 0
						? h('div', { key: 'none', style: CSS.note }, 'No mode in this group yet — add one below.')
						: modes.map((mode, index) => rowFor(mode, index === 0))),
				])
			}

			const add = (plan) => {
				const provider = catalog[0]
				if (provider === undefined) {
					setError('no provider is configured in this profile')
					return
				}
				send('add', { plan, provider: provider.id, model: provider.models[0] })
			}

			return h('div', { style: CSS.page, 'data-dsh-model-per-mode': 'settings' }, [
				h('p', { key: 'hint', style: CSS.hint },
					'Pick the model behind each mode. A change is saved to the profile patch and applied live — no restart. '
					+ 'The "default" mode of a group is the one selected when you toggle plan mode on or off.'),
				state === null ? h('div', { key: 'loading', style: CSS.note }, 'Loading…') : [
					h('div', { key: 'plan', style: CSS.section }, group('Plan', true)),
					h('div', { key: 'build', style: CSS.section }, group('Build', false)),
				],
				h('div', { key: 'add-row', style: CSS.section }, [
					h('div', { key: 'buttons', style: { display: 'flex', gap: '8px' } }, [
						h('button', { key: 'ap', type: 'button', style: CSS.button, disabled: busy, onClick: () => add(true), 'data-dsh-model-per-mode': 'add-plan' }, '+ Plan mode'),
						h('button', { key: 'ab', type: 'button', style: CSS.button, disabled: busy, onClick: () => add(false), 'data-dsh-model-per-mode': 'add-build' }, '+ Build mode'),
						busy ? h('span', { key: 'busy', style: CSS.ok }, 'saving…') : null,
					]),
				]),
				error === '' ? null : h('div', { key: 'err', style: CSS.error }, error),
			])
		}

		exports.inject = ['slots']

		exports.apply = function apply(ctx) {
			// Default home: the left end of the composer tool row. The popover
			// opens upward, so nothing is clipped by the composer/input dock.
			//
			// Do NOT register into `conversation.composer.bar`: that slot is
			// `kind: "single"` and already owned by the shipped InputBar (priority
			// 0). A second priority-0 registration makes ui-conversation's own
			// registration throw, so the client boot fails with
			// "web boot: N entries did not activate" and the whole Web GUI is
			// unusable. `conversation.input.left` is the list slot for compact
			// controls in the composer tool row — additive and collision-free.
			ctx.effect(() => ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
				name: 'conversation.input.left',
				id: 'dsh-model-per-mode-composer',
				order: -30,
				inject: (sessionId) => ({ sid: sessionId, placement: 'composer' }),
			}, ModePicker)), 'dsh-model-per-mode: composer mode picker')

			// Opt-in legacy home. Skins like dsh-claude-style own part of this header
			// band, so a chip here is only shown when the profile asks for it.
			ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
				name: 'conversation.session.header.utilities',
				id: 'dsh-model-per-mode',
				order: -20,
				inject: (sessionId) => ({ sid: sessionId, placement: 'header' }),
			}, ModePicker)), 'dsh-model-per-mode: header mode picker')

			// A host without the Settings slot simply never calls this factory, so
			// the picker above is unaffected when the page cannot be contributed.
			ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
				name: 'settings.section',
				id: 'dsh-model-per-mode',
				order: 46,
				label: () => 'Mode & model',
			}, ModeSettings)), 'dsh-model-per-mode: settings page')
		}

		// Test hook: the views are plain React, so a test can render them without slots.
		exports._test = { ModePicker, ModeSettings, groupOf, targetText }

		return module.exports
	},
})
