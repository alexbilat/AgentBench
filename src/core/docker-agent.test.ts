import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { AgentRunOutput } from './adapter'
import { dockerAgent } from './docker-agent'
import { commitFixture, git } from './git-fixture'

const docker = (...args: string[]): string =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' })

function dockerIsRunning(): boolean {
  try {
    return docker('info', '--format', '{{.OSType}}').trim() === 'linux'
  } catch {
    return false
  }
}

let repo: string
beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'agentbench-test-'))
  commitFixture(repo)
})
afterAll(() => rmSync(repo, { recursive: true, force: true, maxRetries: 10 }))

const PROMPT = 'Fix "it" & $HOME `now`\n\n--flag \'été\' 🙂'
const runImage = (
  image: string,
  command: string[],
  timeoutSeconds = 60,
  commit = 'HEAD'
): Promise<AgentRunOutput> =>
  dockerAgent.run({
    task: { prompt: PROMPT, repository: { path: repo, commit } },
    competitor: { id: 'c', adapter: 'docker', model: 'm', options: { image, command } },
    limits: { timeoutSeconds }
  })
const run = (script: string, timeoutSeconds?: number): Promise<AgentRunOutput> =>
  runImage('alpine', ['sh', '-c', script], timeoutSeconds)

const itDocker = it.skipIf(!dockerIsRunning())
const leftovers = (): string =>
  docker('ps', '--all', '--quiet', '--filter', 'name=agentbench-agent-')

itDocker(
  'gives each run its own container, returns its output and removes it',
  async () => {
    docker('pull', '--quiet', 'alpine')

    const [a, b] = await Promise.all([run('hostname'), run('hostname')])
    expect(a.status).toBe('succeeded')
    expect(a.logs).toHaveLength(1)
    expect(a.logs).not.toEqual(b.logs)

    expect(await run('echo out; echo err >&2; exit 3')).toMatchObject({
      status: 'failed',
      logs: ['out', 'err']
    })
    expect(await run('sleep 60', 3)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/^Stopped/)
    })

    expect(leftovers()).toBe('')
  },
  120_000
)

itDocker(
  'removes a container that is still running after its output overflows',
  async () => {
    const result = await run('head -c 11000000 /dev/zero; sleep 20')
    expect(leftovers()).toBe('')
    expect(result).toMatchObject({ status: 'failed', error: expect.stringContaining('maxBuffer') })
  },
  60_000
)

itDocker(
  'reports a timeout that hits before the command has started',
  async () => {
    expect(await run('sleep 20', 0.001)).toEqual({
      status: 'failed',
      logs: [],
      patch: '',
      error: 'Stopped: exceeded the time limit'
    })
  },
  60_000
)

itDocker(
  'keeps unterminated stdout and stderr lines apart',
  async () => {
    expect((await run('printf out; printf err >&2')).logs).toEqual(['out', 'err'])
  },
  60_000
)

itDocker(
  'puts the repository and the task in the container before the command starts',
  async () => {
    const result = await run(
      `pwd; ls -A; cat sum.sh; test -x sum.sh && echo executable; readlink link; readlink outside
      cat /agentbench/prompt.md; echo; grep -c timeLimitSeconds /agentbench/task.json`
    )
    expect(result).toEqual({
      status: 'succeeded',
      logs: [
        ...['/workspace', '.git', '.gitattributes', 'crlf.txt', 'link', 'outside', 'sub', 'sum.sh'],
        ...['echo 1', 'executable', 'sum.sh', '../../../etc/hostname'],
        ...PROMPT.split('\n').filter(Boolean),
        '1'
      ],
      patch: ''
    })
  },
  60_000
)

itDocker(
  'gives a clean git repository, whatever the image user or its own /workspace content',
  async () => {
    // The image's entrypoint is git, so an alias is the way to run several commands.
    const script = [
      ...['id -un', 'git status --porcelain', 'git log --format=%s --all', 'git fsck --full'],
      ...['git config user.name a', 'git config user.email a@a', 'echo 2 >>sum.sh', 'touch new'],
      'mkdir /tmp/git',
      ...['git add .', 'git commit --quiet --message change', 'git diff --name-status HEAD~']
    ].join(' && ')
    // This image has a non-root user, and another repository where the workspace goes.
    const tag = 'agentbench-test-image'
    const dockerfile = [
      'FROM alpine/git',
      'RUN adduser -D -u 4321 tester && mkdir /workspace && cd /workspace && git init',
      'RUN cd /workspace && echo old >answer && echo old >stale && git add answer',
      'RUN cd /workspace && git -c user.name=a -c user.email=a@a commit -m old && git tag old',
      'VOLUME /tmp',
      'USER tester'
    ].join('\n')
    execFileSync('docker', ['build', '--quiet', '--tag', tag, '-'], {
      input: dockerfile,
      stdio: 'pipe'
    })
    try {
      for (const [image, user] of [
        ['alpine/git', 'root'],
        [tag, 'tester']
      ]) {
        expect(await runImage(image, ['-c', `alias.check=!${script}`, 'check'])).toEqual({
          status: 'succeeded',
          logs: [user, 'Benchmark baseline', 'A\tnew', 'M\tsum.sh'],
          patch: expect.stringMatching(/b\/new\n[^]*\+2\n/)
        })
      }
    } finally {
      docker('rmi', tag)
    }
  },
  180_000
)

itDocker(
  'reports a setup problem and leaves no container behind',
  async () => {
    expect(await runImage('alpine', ['true'], 60, 'nope')).toEqual({
      status: 'failed',
      logs: [],
      error: `Setup failed: Commit "nope" was not found in "${repo}"`
    })
    const badImage = await runImage('agentbench.invalid/none', ['true'])
    expect(badImage).toMatchObject({ status: 'failed', logs: [] })
    expect(badImage.error).toMatch(/^Setup failed: .*docker create/)
    expect(leftovers()).toBe('')
  },
  60_000
)

itDocker(
  'returns a patch that recreates every kind of change',
  async () => {
    const { status, patch } = await run(`
      echo 'echo été 🙂' >>sum.sh; chmod -x sum.sh; rm -r sub .git; mkdir 'a dir'; ln -s ../sum.sh 'a dir/ln'
      printf 'no newline' >'a dir/new'; chmod +x 'a dir/new'; printf '\\000\\377' >binary; : >empty
      echo '*.big filter=lfs' >>.gitattributes; echo real >lfs.big
      apk add --quiet git; git init --quiet empty-repo; echo x >empty-repo/file
      git init --quiet repo; cd repo; echo x >file; git add .
      git -c user.name=a -c user.email=a@a commit --quiet --message nested`)
    expect(status).toBe('succeeded')

    const file = join(repo, '.git/changes.patch')
    writeFileSync(file, patch!)
    git(repo, ['apply', '--cached', file])
    try {
      // `git` trims its output, so the content checks below ignore a final newline.
      expect(
        git(repo, ['diff', '--cached', '--no-renames', '--raw', '--abbrev=4']).split('\n')
      ).toEqual(
        [
          /^:100644 100644 .* M\t.gitattributes$/,
          /^:000000 120000 .* A\ta dir\/ln$/,
          /^:000000 100755 .* A\ta dir\/new$/,
          /^:000000 100644 .* A\tbinary$/,
          /^:000000 100644 .* A\tempty$/,
          /^:000000 100644 .* A\tempty-repo\/file$/,
          /^:000000 100644 .* A\tlfs.big$/,
          /^:000000 100644 .* A\trepo\/file$/,
          /^:100644 000000 .* D\tsub\/inner.txt$/,
          /^:100755 100644 .* M\tsum.sh$/
        ].map((line) => expect.stringMatching(line))
      )
      expect(git(repo, ['show', ':sum.sh'])).toBe('echo 1\necho été 🙂')
      expect(git(repo, ['show', ':lfs.big'])).toBe('real')
      expect(git(repo, ['show', ':a dir/ln'])).toBe('../sum.sh')
      expect(git(repo, ['cat-file', '-s', ':binary'])).toBe('2')
    } finally {
      git(repo, ['reset', '--quiet'])
    }
  },
  60_000
)

itDocker(
  'returns the changes made before a failure or timeout, and an empty patch without changes',
  async () => {
    const [failed, stopped, unchanged] = await Promise.all([
      run('echo x >new; exit 3'),
      run('echo x >new; sleep 60', 3),
      run('true')
    ])
    for (const result of [failed, stopped]) {
      expect(result).toMatchObject({ status: 'failed', patch: expect.stringContaining('+x\n') })
    }
    expect(unchanged).toEqual({ status: 'succeeded', logs: [], patch: '' })
  },
  60_000
)

itDocker(
  'refuses to return a garbled patch',
  async () => {
    expect(await run(`printf 'caf\\351\\n' >latin1`)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/^Could not collect the changes: .*utf-8/)
    })
  },
  60_000
)
