// Cuts a release locally: checks, bumps the version, dates the changelog, commits and tags.
// It does not push: pushing the tag is what starts the GitHub "Release" workflow (store upload).
//
//   npm run release -- patch|minor|major|<x.y.z>
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { changelogSection } from './release-notes.ts';

function die(msg: string): never {
  console.error(`release: ${msg}`);
  process.exit(1);
}
function run(cmd: string, args: string[], opts: { quiet?: boolean } = {}): string {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    // npm is npm.cmd on Windows, which needs a shell; git must not get one (the shell would
    // split arguments with spaces, like the commit message).
    shell: process.platform === 'win32' && cmd === 'npm',
    stdio: opts.quiet ? 'pipe' : ['inherit', 'pipe', 'inherit'],
  });
  if (r.status !== 0) die(`\`${cmd} ${args.join(' ')}\` failed${opts.quiet ? `:\n${r.stderr}` : ''}`);
  if (!opts.quiet) process.stdout.write(r.stdout);
  return r.stdout.trim();
}
const git = (...args: string[]) => run('git', args, { quiet: true });

function nextVersion(current: string, bump: string): string {
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
  const [maj = 0, min = 0, pat = 0] = current.split('.').map(Number);
  if (bump === 'major') return `${maj + 1}.0.0`;
  if (bump === 'minor') return `${maj}.${min + 1}.0`;
  if (bump === 'patch') return `${maj}.${min}.${pat + 1}`;
  die('usage: npm run release -- patch|minor|major|<x.y.z>');
}
const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return x![i]! > y![i]!;
  return false;
};

const bump = process.argv[2] ?? '';
const current: string = JSON.parse(readFileSync('package.json', 'utf8')).version;
const version = nextVersion(current, bump);
const tag = `v${version}`;
if (!newer(version, current)) die(`${version} is not newer than ${current}`);

// 1. Repository state: on master, clean, up to date with GitHub.
if (git('branch', '--show-current') !== 'master') die('releases are cut from master');
if (git('status', '--porcelain')) die('working tree is not clean: commit or stash first');
git('fetch', '--quiet', 'origin');
if (git('rev-list', '--count', 'HEAD..origin/master') !== '0') die('master is behind origin/master: pull first');
if (git('tag', '--list', tag)) die(`tag ${tag} already exists`);

// 2. Something to release.
const changelog = readFileSync('CHANGELOG.md', 'utf8');
if (!changelogSection(changelog, 'Unreleased')) die('CHANGELOG.md "## [Unreleased]" is empty: describe the changes first');

// 3. Everything passes (typecheck, unit, both builds, fixture e2e in Chrome and Firefox).
console.log(`release: ${current} -> ${version}, running npm run verify...`);
run('npm', ['run', 'verify']);

// 4. Bump (package.json + lockfile), date the changelog, commit, tag.
run('npm', ['version', version, '--no-git-tag-version'], { quiet: true });
const today = new Date().toISOString().slice(0, 10);
writeFileSync('CHANGELOG.md', changelog.replace('## [Unreleased]', `## [Unreleased]\n\n## [${version}] - ${today}`));
git('add', 'package.json', 'package-lock.json', 'CHANGELOG.md');
git('commit', '-m', `Release ${tag}`);
git('tag', '-a', tag, '-m', `Release ${tag}`);

console.log(`
release: committed and tagged ${tag}. Before pushing, you can also run the live suite:
  npm run e2e:live
Push to publish (GitHub Actions tests the exact zips, then uploads them to the stores):
  git push origin master ${tag}`);
