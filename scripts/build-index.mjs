#!/usr/bin/env node
/**
 * Build `index.json` — the DeepSeek Harness plugin-market index for this repo.
 *
 * The index is the only thing another DSH instance has to learn about this
 * package: it carries the localized title/description and the EXACT release
 * commit an install may use (`source.git.commit`). Nothing is hand-edited here:
 * the commit and the publish timestamp are read from git, and the whole file is
 * validated with the same parser DSH itself runs (`parseMarketIndex`).
 *
 *   node scripts/build-index.mjs           # (re)write index.json from git HEAD
 *   node scripts/build-index.mjs --check   # validate the committed index.json only
 *   node scripts/build-index.mjs --verify  # --check, and require it to pin HEAD
 *
 * Run it right before tagging a release; commit the result.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { marketInstallTarget, parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const INDEX_FILE = join(ROOT, 'index.json')

const args = new Set(process.argv.slice(2))
const checkOnly = args.has('--check')
const verifyHead = args.has('--verify')

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** `git <args>` in the repo root, trimmed. */
function git(...argv) {
	return execFileSync('git', argv, { cwd: ROOT, encoding: 'utf8' }).trim()
}

/** The repository URL without the `git+` scheme or a `.git` suffix. */
function repoUrl(pkg) {
	const url = typeof pkg.repository === 'object' ? pkg.repository?.url ?? '' : String(pkg.repository ?? '')
	return url.replace(/^git\+/, '').replace(/\.git$/, '')
}

/** The raw index URL this file is served from (validated against, and used as the base). */
function indexUrl(pkg) {
	const match = /github\.com[/:]([^/]+)\/([^/#?]+)$/.exec(repoUrl(pkg))
	if (match === null) throw new Error(`package.json repository.url is not a GitHub URL: ${JSON.stringify(pkg.repository)}`)
	return `https://raw.githubusercontent.com/${match[1]}/${match[2]}/main/index.json`
}

/** One validated version entry for the current HEAD. */
function currentVersion(pkg, commit, publishTimestamp) {
	const entry = {
		version: pkg.version,
		publishTimestamp,
		source: { type: 'git', url: repoUrl(pkg), commit },
	}
	if (typeof pkg.engines?.dsh === 'string') entry.engines = { dsh: pkg.engines.dsh }
	return entry
}

const pkg = readJson(join(ROOT, 'package.json'))
const market = readJson(join(ROOT, 'market.json'))
const url = indexUrl(pkg)

if (checkOnly || verifyHead) {
	if (!existsSync(INDEX_FILE)) throw new Error('index.json is missing — run `node scripts/build-index.mjs`')
	const parsed = parseMarketIndex(readJson(INDEX_FILE), url)
	const pinned = parsed.plugins[0].versions[0]
	const target = marketInstallTarget(parsed.plugins[0].name, pinned)
	process.stdout.write(`index ok: ${parsed.plugins.length} plugin(s), latest ${pinned.version} @ ${pinned.source.commit.slice(0, 12)}\n`)
	process.stdout.write(`install spec: ${target.spec}\n`)
	if (verifyHead) {
		const head = git('rev-parse', 'HEAD')
		if (pinned.source.commit !== head)
			throw new Error(`index.json pins ${pinned.source.commit} but HEAD is ${head} — rerun the build and commit`)
		process.stdout.write(`head ok: index.json pins HEAD (${head.slice(0, 12)})\n`)
	}
	process.exit(0)
}

const commit = git('rev-parse', 'HEAD')
const publishTimestamp = Number(git('log', '-1', '--format=%ct'))
if (!Number.isInteger(publishTimestamp) || publishTimestamp <= 0) throw new Error('could not read the HEAD commit time from git')

/** Keep previously released versions so an old pin stays installable. */
function previousVersions() {
	if (!existsSync(INDEX_FILE)) return []
	try {
		const parsed = parseMarketIndex(readJson(INDEX_FILE), url)
		return parsed.plugins[0].versions.filter((entry) => entry.version !== pkg.version)
	} catch (error) {
		process.stderr.write(`build-index: ignoring the unreadable previous index (${error instanceof Error ? error.message : String(error)})\n`)
		return []
	}
}

const index = {
	format: 1,
	title: market.index.title,
	description: market.index.description,
	plugins: [
		{
			name: pkg.name,
			title: market.plugin.title,
			description: market.plugin.description,
			author: typeof pkg.author === 'string' ? pkg.author : pkg.author?.name,
			homepage: pkg.homepage,
			repository: { url: repoUrl(pkg) },
			versions: [currentVersion(pkg, commit, publishTimestamp), ...previousVersions()],
		},
	],
}

const text = `${JSON.stringify(index, null, 2)}\n`
const validated = parseMarketIndex(JSON.parse(text), url)
writeFileSync(INDEX_FILE, text, 'utf8')

const target = marketInstallTarget(validated.plugins[0].name, validated.plugins[0].versions[0])
process.stdout.write(`wrote index.json: ${pkg.name}@${pkg.version} @ ${commit.slice(0, 12)}\n`)
process.stdout.write(`install spec: ${target.spec}\n`)
