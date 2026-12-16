// Push a tested source revision and its static output. No GitHub secret is sent to EC2.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const capture = (file, args, options = {}) =>
  execFileSync(file, args, { encoding: 'utf8', ...options }).trim()
const git = (...args) => capture('git', args)
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' })
if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain'))
  throw Error('Commit changes on main before deploying.')
const origin = git('remote', 'get-url', '--push', 'origin')
if (origin !== 'https://github.com/kratin01/transformer-playground.git')
  throw Error('Check the origin remote before publishing.')
const remote = git('remote', 'get-url', '--push', 'ec2')
const host = /^([a-z_][a-z0-9_-]*@[a-zA-Z0-9.-]+):transformer-playground\.git$/.exec(remote)?.[1]
if (!host || git('remote', 'get-url', 'ec2') !== remote)
  throw Error('Expected the ec2 remote to be user@host:transformer-playground.git')
const main = git('rev-parse', 'HEAD')
const dist = resolve('dist')
const repo = git('rev-parse', '--absolute-git-dir')
const index = JSON.parse(readFileSync('dist/model/index.json', 'utf8'))
const parts = index.chunks.map(({ file }) => file)
if (!parts.length || !parts.every((name) => /^[0-9a-f]{16}\.bin$/.test(name)))
  throw Error('Invalid model index.')
const list = ['index.json', 'tokenizer.json', 'dot.wasm', ...parts].map((name) => {
  const hash = createHash('sha256')
    .update(readFileSync(join(dist, 'model', name)))
    .digest('hex')
  if (name.endsWith('.bin') && !hash.startsWith(name.slice(0, 16))) throw Error('Corrupt ' + name)
  return hash + '  model/' + name + '\n'
})
const bertIndex = JSON.parse(readFileSync('dist/bert/index.json', 'utf8'))
const bertParts = bertIndex.chunks.map((c) => c.file)
if (!bertParts.length || !bertParts.every((name) => /^[0-9a-f]{16}\.bin$/.test(name)))
  throw Error('Invalid BERT model index')
for (const name of ['index.json', 'vocab.txt', ...bertParts]) {
  const hash = createHash('sha256')
    .update(readFileSync(join(dist, 'bert', name)))
    .digest('hex')
  if (name.endsWith('.bin') && !hash.startsWith(name.slice(0, 16))) throw Error('Corrupt ' + name)
  list.push(hash + '  bert/' + name + '\n')
}
writeFileSync(join(dist, 'model.sha256'), list.join(''))

// Use a temporary Git index so the release branch never stages files in the source checkout.
const tmp = mkdtempSync(join(tmpdir(), 'playground-git-'))
const key = join(tmp, 'identity')
const tempIndex = join(tmp, 'index')
try {
  const buildGit = (...args) =>
    capture('git', ['-c', 'core.autocrlf=false', ...args], {
      cwd: dist,
      env: { ...process.env, GIT_DIR: repo, GIT_WORK_TREE: dist, GIT_INDEX_FILE: tempIndex },
    })
  buildGit('read-tree', '--empty')
  buildGit(
    'add',
    '-f',
    '--',
    'index.html',
    'assets',
    'model.sha256',
    'mark.svg',
    'GPT2-LICENSE.txt',
    'BERT-LICENSE.txt',
    'THIRD-PARTY.txt',
  )
  const tree = buildGit('write-tree')
  const ssh = process.platform === 'win32' ? 'C:/Windows/System32/OpenSSH/ssh.exe' : 'ssh'
  const opts = ['-o', 'StrictHostKeyChecking=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20']
  const identity = git('config', '--local', '--default', '', '--get', 'playground.identityFile')
  if (identity) {
    // Windows OpenSSH needs a user-only ACL. Leave the original Downloads file untouched.
    if (process.platform === 'win32') {
      const sid = capture('whoami.exe', ['/user', '/fo', 'csv', '/nh']).match(/S-1-[\d-]+/)?.[0]
      if (!sid) throw Error('Cannot determine the Windows user SID.')
      capture('icacls.exe', [tmp, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F'])
    }
    writeFileSync(key, readFileSync(identity), { mode: 0o600, flag: 'wx' })
    opts.push('-o', 'IdentitiesOnly=yes', '-i', key.replaceAll('\\', '/'))
  }
  run('git', ['push', '-u', 'origin', 'main'])
  process.env.GIT_SSH_COMMAND = [ssh, ...opts]
    .map((s) => "'" + s.replaceAll("'", "'\\''") + "'")
    .join(' ')
  run('git', ['fetch', '--no-tags', 'ec2'])
  const previous = git('branch', '-r', '--list', 'ec2/site')
  const parents = previous ? ['-p', 'refs/remotes/ec2/site'] : []
  const release = git('commit-tree', tree, '-p', main, ...parents, '-m', 'Build ' + main)
  run('git', ['push', '--atomic', 'ec2', 'main:refs/heads/main', release + ':refs/heads/site'])
  const command =
    'set -o pipefail; cd "$HOME/transformer-playground.git" && git show ' +
    main +
    ':scripts/publish.sh | bash -s -- ' +
    main +
    ' ' +
    release
  run(ssh, [...opts, host, "bash -c '" + command + "'"])
} finally {
  for (const file of [key, tempIndex, tempIndex + '.lock']) rmSync(file, { force: true })
  rmdirSync(tmp)
}
