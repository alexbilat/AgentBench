import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Test helper: runs git in `repo` as a fixed user, with the host's other settings. */
export function git(repo: string, args: string[], input?: string): string {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false']
  const options = { encoding: 'utf8', input, stdio: 'pipe' } as const
  return execFileSync('git', ['-C', repo, ...identity, ...args], options).trim()
}

/** Test helper: makes `repo` a git repository with one commit, whose id it returns. */
export function commitFixture(repo: string): string {
  git(repo, ['init', '--quiet'])
  mkdirSync(join(repo, 'sub'))
  writeFileSync(
    join(repo, '.gitattributes'),
    'sub export-ignore\n*.sh text export-subst\ncrlf.txt text eol=crlf\n'
  )
  writeFileSync(join(repo, 'sum.sh'), 'echo 1\n')
  writeFileSync(join(repo, 'crlf.txt'), 'a\r\nb\r\n')
  writeFileSync(join(repo, 'sub/inner.txt'), '$Format:%H$\n')
  git(repo, ['add', '.'])
  git(repo, ['update-index', '--chmod=+x', 'sum.sh'])
  // Through the index, because creating symlinks on Windows needs extra rights.
  for (const [path, target] of [
    ['link', 'sum.sh'],
    ['outside', '../../../etc/hostname']
  ]) {
    const blob = git(repo, ['hash-object', '-w', '--stdin'], target)
    git(repo, ['update-index', '--add', '--cacheinfo', `120000,${blob},${path}`])
  }
  git(repo, ['commit', '--quiet', '--message', 'original'])
  return git(repo, ['rev-parse', 'HEAD'])
}
