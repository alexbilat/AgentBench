import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { AgentAdapter, AgentRunOutput } from './adapter'
import { imageName } from './config'
import { runContainer, withContainer, type PreparedContainer } from './container'
import { BASELINE_GIT_DIR } from './workspace'

const exec = promisify(execFile)

const COLLECT_LIMIT_MINUTES = 5

const GIT_IMAGE = 'alpine/git:2.56.1'

/**
 * Prints the changes since the baseline. Uses our own copy of the baseline's git folder, because the
 * agent may have committed to, or damaged, the one in /workspace. Git folders in /workspace are
 * deleted first, because git would leave out the files of a repository inside another one.
 * The image's volumes are shared too, so nothing here may depend on what the agent left in them.
 */
const DIFF_SCRIPT = `export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null &&
export GIT_DIR="$(mktemp -d)" GIT_WORK_TREE=/workspace &&
cp -r /baseline/. "$GIT_DIR" &&
find /workspace -name .git -prune -exec rm -rf {} + &&
git read-tree HEAD && git add --all /workspace && git diff --cached --binary HEAD`

const optionsSchema = z.strictObject({
  image: imageName,
  command: z.array(z.string()).min(1)
})

/**
 * Runs `options.command` in a fresh `options.image` container that holds the task's repository in
 * /workspace and its details in /agentbench. Returns the changes made to /workspace as a patch, then
 * removes the container.
 */
export const dockerAgent: AgentAdapter = {
  id: 'docker',
  kind: 'real',
  async run(input) {
    const { image, command } = optionsSchema.parse(input.competitor.options)
    try {
      return await withContainer('agent', input, [image, ...command], async (container) => {
        const diffName = await createDiffContainer(container)
        const { logs, error } = await runContainer(container.name, input.limits.timeoutSeconds)
        const output: AgentRunOutput = { status: error ? 'failed' : 'succeeded', logs, error }
        try {
          output.patch = await collectPatch(container.name, diffName)
        } catch (err) {
          const problem = `Could not collect the changes: ${(err as Error).message}`
          output.status = 'failed'
          output.error = error ? `${error}\n${problem}` : problem
        }
        return output
      })
    } catch (err) {
      return { status: 'failed', logs: [], error: `Setup failed: ${(err as Error).message}` }
    }
  }
}

/** Created before the agent runs, so a missing image can't cost us its changes. */
async function createDiffContainer(container: PreparedContainer): Promise<string> {
  const { name, dir, setup, toRemove } = container
  const diffName = `${name}-diff`
  toRemove.unshift(diffName)
  const baseline = `type=bind,src=${join(dir, BASELINE_GIT_DIR)},dst=/baseline,readonly`
  const mounts = ['--volumes-from', name, '--mount', baseline]
  await exec(
    'docker',
    [
      ...['create', '--quiet', '--name', diffName, ...mounts],
      ...['--entrypoint', 'sh', GIT_IMAGE, '-c', DIFF_SCRIPT]
    ],
    setup
  )
  return diffName
}

/** Returns the changes in the container's /workspace since the baseline. */
async function collectPatch(name: string, diffName: string): Promise<string> {
  const options = { timeout: COLLECT_LIMIT_MINUTES * 60_000, killSignal: 'SIGKILL' as const }
  // After a timeout the command is still running, and could change files while we read them.
  await exec('docker', ['stop', '--time', '0', name], options)
  const { stdout } = await exec('docker', ['start', '--attach', diffName], {
    ...options,
    encoding: 'buffer',
    maxBuffer: 100 * 1024 ** 2
  })
  // shortcut: changes to text files that aren't UTF-8 are rejected rather than garbled, return the
  // patch as bytes when a benchmark needs them.
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(stdout)
}
