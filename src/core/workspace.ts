import { execFile } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { join, posix, sep } from 'node:path'
import { promisify } from 'node:util'
import type { AgentRunInput } from './adapter'
import type { BenchmarkTask } from './config'

const exec = promisify(execFile)

/** Where `prepareWorkspace` leaves the baseline's git folder, within its `dir`. */
export const BASELINE_GIT_DIR = 'root/workspace/.git'

export type WorkspaceInput = Pick<AgentRunInput, 'task'> &
  Partial<AgentRunInput> & {
    /** Changes to apply to the repository first. */
    patch?: string
  }

/** The patch does not fit the repository, as opposed to a problem with the setup. */
export class PatchError extends Error {}

async function runGit(
  args: string[],
  extraEnv: Record<string, string>,
  signal: AbortSignal
): Promise<string> {
  // Inherited GIT_* variables, such as GIT_DIR inside a git hook, would redirect these commands.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  const options = { env: { ...env, ...extraEnv }, signal, killSignal: 'SIGKILL' as const }
  return (await exec('git', args, options)).stdout.replace(/\n$/, '')
}

// Replacement refs would swap in other content, and a lazy fetch would write to the source.
const READ_ONLY = { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' }

/** Returns the full id of `commit`, which can be a name that moves, such as HEAD. */
export async function resolveCommit(
  { path, commit }: BenchmarkTask['repository'],
  signal: AbortSignal
): Promise<string> {
  const args = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${commit}^{commit}`]
  const sha = await runGit(['-C', path, ...args], READ_ONLY, signal).catch(() => '')
  // A commit such as "^HEAD" resolves to "^<sha>".
  if (!/^[0-9a-f]+$/.test(sha)) throw new Error(`Commit "${commit}" was not found in "${path}"`)
  return sha
}

/**
 * Prepares the task's files in the empty folder `dir` and returns them as a tar stream to unpack at
 * the container's root: the repository in /workspace, and the task details in /agentbench.
 * Only reads the source repository. `dir` must exist until the stream has been consumed.
 */
export async function prepareWorkspace(
  { task, competitor, limits, patch }: WorkspaceInput,
  dir: string,
  signal: AbortSignal
): Promise<AsyncIterable<Buffer>> {
  const { path, commit } = task.repository
  const source = await realpath(path).catch(() => {
    throw new Error(`Repository path "${path}" does not exist`)
  })
  const inSource = (...args: string[]): Promise<string> =>
    runGit(['-C', source, ...args], READ_ONLY, signal)

  const [objects, folder] = (
    await inSource(
      'rev-parse',
      '--path-format=absolute',
      '--git-path',
      'objects',
      '--show-prefix'
    ).catch((err: Error & { stderr?: string }) => {
      throw new Error(`Cannot read a git repository at "${path}": ${err.stderr || err.message}`)
    })
  ).split('\n')
  const sha = await resolveCommit(task.repository, signal)
  const origin = await inSource('config', '--get', 'remote.origin.url').catch(() => '')

  const root = join(dir, 'root')
  const repo = join(root, 'workspace')
  const gitDir = join(dir, BASELINE_GIT_DIR)
  // The user's git settings, such as autocrlf, hooks and signing, must not affect the result.
  const isolated = {
    HOME: dir,
    XDG_CONFIG_HOME: dir,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ATTR_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'AgentBench',
    GIT_AUTHOR_EMAIL: 'agentbench@localhost',
    GIT_COMMITTER_NAME: 'AgentBench',
    GIT_COMMITTER_EMAIL: 'agentbench@localhost'
  }
  const inRepo = (...args: string[]): Promise<string> =>
    runGit(['-C', repo, ...args], isolated, signal)

  await mkdir(repo, { recursive: true })
  const format = `--object-format=${sha.length === 64 ? 'sha256' : 'sha1'}`
  await inRepo('init', '--quiet', '--template=', '--initial-branch=main', format)
  // Borrow the source's objects, then repack to copy only those the baseline commit needs.
  const alternates = join(gitDir, 'objects/info/alternates')
  await mkdir(join(gitDir, 'objects/info'), { recursive: true })
  await writeFile(alternates, `${objects}\n`)
  let tree = await inRepo('rev-parse', '--verify', '--quiet', `${sha}:${folder}`).catch(() => {
    throw new Error(`Repository path "${path}" does not exist at commit "${commit}"`)
  })
  if (patch) {
    const patchFile = join(dir, 'changes.patch')
    await writeFile(patchFile, patch)
    await inRepo('read-tree', tree)
    // shortcut: git on Windows refuses names such as `a:b`, apply the patch in a container when a
    // benchmark needs them.
    await inRepo('apply', '--cached', patchFile).catch((err: Error & { stderr?: string }) => {
      if (signal.aborted) throw err
      throw new PatchError(`The patch could not be applied: ${err.stderr || err.message}`)
    })
    tree = await inRepo('write-tree')
  }
  await inRepo('update-ref', 'HEAD', await inRepo('commit-tree', tree, '-m', 'Benchmark baseline'))
  await inRepo('repack', '-a', '-d', '--quiet')
  await rm(alternates)
  // shortcut: submodules stay empty, with changes in them left out of the patch, and LFS files stay
  // pointers; fetch them when a benchmark needs it.
  // shortcut: CRLF files committed despite a `text` attribute show as modified, as in any fresh clone,
  // and so appear in every patch; renormalize the baseline when a benchmark needs it.
  await inRepo('read-tree', 'HEAD')

  // `git archive` keeps executable bits and symlinks, which a checkout on Windows would lose.
  const files = join(dir, 'files.tar')
  await mkdir(join(gitDir, 'info'), { recursive: true })
  await writeFile(join(gitDir, 'info/attributes'), '* -export-ignore -export-subst\n')
  await inRepo('-c', 'core.eol=lf', 'archive', '--prefix=workspace/', '-o', files, 'HEAD^{tree}')
  await rm(join(gitDir, 'info'), { recursive: true })

  // These describe the host's file system; without them git uses the Linux defaults.
  const config = await readFile(join(gitDir, 'config'), 'utf8')
  const hostSettings = /^\s*(filemode|symlinks|ignorecase|precomposeunicode) = .*\n/gm
  await writeFile(join(gitDir, 'config'), config.replace(hostSettings, ''))

  const info = {
    prompt: task.prompt,
    repository: { url: publicUrl(origin), requestedCommit: commit, commit: sha },
    links: task.links ?? [],
    model: competitor?.model,
    timeLimitSeconds: limits?.timeoutSeconds,
    workspace: '/workspace'
  }
  await mkdir(join(root, 'agentbench'))
  await writeFile(join(root, 'agentbench/prompt.md'), task.prompt)
  await writeFile(join(root, 'agentbench/task.json'), JSON.stringify(info, null, 2) + '\n')

  return tar(root, files)
}

/** The remote's address without credentials, or null if it is a local path or not recognised. */
export function publicUrl(remote: string): string | null {
  // SSH shorthand such as git@github.com:owner/repo.git, which cannot hold a password.
  if (/^[\w.-]+@[\w.-]+:[^:@]+$/.test(remote)) return remote
  if (!/^(https?|ssh|git):\/\//i.test(remote) || !URL.canParse(remote)) return null
  const url = new URL(remote)
  url.username = url.password = url.search = url.hash = ''
  return url.href
}

/** Streams the contents of `root`, followed by the existing archive `rest`, as one tar. */
async function* tar(root: string, rest: string): AsyncGenerator<Buffer> {
  for (const path of await readdir(root, { recursive: true })) {
    const info = await stat(join(root, path))
    yield tarHeader(path.replaceAll(sep, '/'), info.isDirectory() ? null : info.size)
    if (info.isDirectory()) continue
    yield* createReadStream(join(root, path))
    yield Buffer.alloc((512 - (info.size % 512)) % 512)
  }
  yield* createReadStream(rest)
}

/** A tar header owned by root, as `git archive` writes. `size` is null for a folder. */
function tarHeader(path: string, size: number | null): Buffer {
  const octal = (value: number, length: number): string => value.toString(8).padStart(length, '0')
  const header = Buffer.alloc(512)
  header.write(posix.basename(path), 0)
  header.write(size === null ? '0000755' : '0000644', 100)
  header.write(octal(0, 7), 108)
  header.write(octal(0, 7), 116)
  // shortcut: this field holds sizes below 8 GiB, use a pax header when a repository exceeds it.
  header.write(octal(size ?? 0, 11), 124)
  header.write(octal(Math.floor(Date.now() / 1000), 11), 136)
  header.write(' '.repeat(8), 148)
  header.write(size === null ? '5' : '0', 156)
  header.write('ustar\x0000', 257)
  header.write(posix.dirname(path), 345)
  const checksum = header.reduce((sum, byte) => sum + byte, 0)
  header.write(`${octal(checksum, 6)}\0 `, 148)
  return header
}
