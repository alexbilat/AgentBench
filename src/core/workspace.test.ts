import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BenchmarkTask } from './config'
import { commitFixture, git } from './git-fixture'
import { PatchError, prepareWorkspace, publicUrl } from './workspace'

let temp: string
let repo: string
let sha: string
beforeEach(() => {
  temp = fs.mkdtempSync(join(tmpdir(), 'agentbench-test-'))
  repo = join(temp, 'source')
  fs.mkdirSync(repo)
  sha = commitFixture(repo)
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10 })
})

interface Prepared {
  list: string
  read: (path: string) => string
  /** Runs git on the repository the container would get. */
  git: (...args: string[]) => string
}

async function prepare(task: Partial<BenchmarkTask> = {}, patch?: string): Promise<Prepared> {
  const dir = fs.mkdtempSync(join(temp, 'out-'))
  const input = {
    task: { prompt: 'p', repository: { path: repo, commit: 'HEAD' }, ...task },
    competitor: { id: 'c', adapter: 'docker', model: 'm' },
    limits: { timeoutSeconds: 5 },
    patch
  }
  const chunks: Buffer[] = []
  for await (const chunk of await prepareWorkspace(input, dir, AbortSignal.timeout(60_000))) {
    chunks.push(chunk)
  }
  const tar = (...args: string[]): string =>
    execFileSync('tar', args, { input: Buffer.concat(chunks), encoding: 'utf8', stdio: 'pipe' })
  const gitDir = join(dir, 'root/workspace')
  return {
    list: tar('-tvf', '-'),
    read: (path) => tar('-xOf', '-', path),
    git: (...args) => git(gitDir, args)
  }
}

/** Every file of the source repository with its content's hash, to detect any write. */
const snapshot = (): string[] =>
  fs
    .readdirSync(repo, { recursive: true, encoding: 'utf8' })
    .filter((path) => fs.statSync(join(repo, path)).isFile())
    .map((path) => {
      const hash = createHash('sha1').update(fs.readFileSync(join(repo, path)))
      return `${path} ${hash.digest('hex')}`
    })
    .sort()

it('takes the committed files, not the working copy, and leaves the source untouched', async () => {
  fs.writeFileSync(join(repo, 'sum.sh'), 'dirty\n')
  fs.writeFileSync(join(repo, 'secret.env'), 'untracked\n')
  const before = snapshot()

  const { list, read } = await prepare()
  expect(snapshot()).toEqual(before)
  expect(read('workspace/sum.sh')).toBe('echo 1\n')
  expect(read('workspace/crlf.txt')).toBe('a\r\nb\r\n')
  // Export attributes are meant for release archives and must not hide or change files.
  expect(read('workspace/sub/inner.txt')).toBe('$Format:%H$\n')
  expect(list).toMatch(/^-rwx.* workspace\/sum\.sh$/m)
  expect(list).toMatch(/^l.* workspace\/link -> sum\.sh$/m)
  expect(list).not.toContain('secret.env')
})

it('contains one new commit and none of the original history', async () => {
  fs.writeFileSync(join(repo, 'answer.txt'), 'the answer\n')
  git(repo, ['add', '.'])
  git(repo, ['commit', '--quiet', '--message', 'fix'])
  const answer = git(repo, ['rev-parse', 'HEAD:answer.txt'])

  const prepared = await prepare({ repository: { path: repo, commit: sha } })
  expect(prepared.git('rev-list', '--all', '--count')).toBe('1')
  expect(prepared.git('rev-parse', 'HEAD^{tree}')).toBe(git(repo, ['rev-parse', `${sha}^{tree}`]))
  const objects = prepared.git('cat-file', '--batch-all-objects', '--batch-check')
  expect(objects).not.toContain(sha)
  expect(objects).not.toContain(answer)
  expect(prepared.list).not.toContain('alternates')
  expect(prepared.read('workspace/.git/config')).not.toMatch(/filemode|symlinks|ignorecase/)
})

it('uses only the given subdirectory, also when the process is started by a git hook', async () => {
  vi.stubEnv('GIT_DIR', join(temp, 'elsewhere'))
  const { list, read } = await prepare({ repository: { path: join(repo, 'sub'), commit: 'HEAD' } })
  expect(read('workspace/inner.txt')).toBe('$Format:%H$\n')
  expect(list).not.toContain('sum.sh')
})

it('describes the task without the credentials in the origin URL', async () => {
  git(repo, ['remote', 'add', 'origin', 'https://user:s3cret@example.com/o/r.git'])
  const prompt = 'Say "hi" & $HOME\n\n--flag \'été\' 🙂\r\n' + 'long '.repeat(20_000)
  const { read } = await prepare({ prompt, links: ['https://example.com/issues/1'] })

  expect(read('agentbench/prompt.md')).toBe(prompt)
  const json = read('agentbench/task.json')
  expect(json).not.toContain('s3cret')
  expect(JSON.parse(json)).toEqual({
    prompt,
    repository: { url: 'https://example.com/o/r.git', requestedCommit: 'HEAD', commit: sha },
    links: ['https://example.com/issues/1'],
    model: 'm',
    timeLimitSeconds: 5,
    workspace: '/workspace'
  })
  expect(read('workspace/.git/config')).not.toContain('example.com')
})

it.each([
  ['https://github.com/o/r.git', 'https://github.com/o/r.git'],
  ['https://token@github.com/o/r', 'https://github.com/o/r'],
  ['https://github.com/o/r?access_token=t#t', 'https://github.com/o/r'],
  ['ssh://git:pw@host:22/o/r', 'ssh://host:22/o/r'],
  ['git@github.com:o/r.git', 'git@github.com:o/r.git'],
  ['user:pw@host:o/r', null],
  ['helper::https://token@host/r', null],
  ['C:\\Users\\me\\r', null],
  ['/home/me/r', null],
  ['', null]
])('publicUrl(%j) is %j', (remote, expected) => {
  expect(publicUrl(remote)).toBe(expected)
})

const newFile = (path: string): string =>
  `diff --git a/${path} b/${path}\nnew file mode 100755\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1 @@\n+x\n`

it('applies a patch to the committed files', async () => {
  const before = snapshot()
  const edit = '--- a/sum.sh\n+++ b/sum.sh\n@@ -1 +1 @@\n-echo 1\n+echo 2\n'
  const { list, read, git } = await prepare({}, edit + newFile('new.sh'))
  expect(read('workspace/sum.sh')).toBe('echo 2\n')
  expect(list).toMatch(/^-rwx.* workspace\/new\.sh$/m)
  expect(git('rev-list', '--all', '--count')).toBe('1')
  expect(snapshot()).toEqual(before)
})

it('rejects a patch that does not fit or writes outside the repository', async () => {
  const stale = '--- a/sum.sh\n+++ b/sum.sh\n@@ -1 +1 @@\n-other\n+echo 2\n'
  for (const patch of ['nonsense', stale, newFile('../out'), newFile('.git/hooks/x')]) {
    await expect(prepare({}, patch)).rejects.toThrow(PatchError)
  }
})

it('explains a bad path, folder or commit', async () => {
  const fail = (path: string, commit = 'HEAD'): Promise<unknown> =>
    prepare({ repository: { path, commit } }).then(
      () => 'no error',
      (err: Error) => err.message
    )
  expect(await fail(join(repo, 'missing'))).toMatch(/^Repository path ".*" does not exist$/)
  expect(await fail(temp)).toMatch(/^Cannot read a git repository at .*not a git repository/s)
  fs.mkdirSync(join(repo, 'new'))
  expect(await fail(join(repo, 'new'))).toMatch(/does not exist at commit "HEAD"$/)
  for (const commit of ['nope', '0'.repeat(40), '^HEAD', '--all', '--output=x', 'HEAD:sum.sh']) {
    expect(await fail(repo, commit)).toMatch(/^Commit ".*" was not found in /)
  }
})
