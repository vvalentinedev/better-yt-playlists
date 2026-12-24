/**
 * One-time sign-in for the live e2e suite: `npm run e2e:login -- chrome|firefox`.
 *
 * Opens the e2e browser build with the dedicated test profile (.e2e/profiles/<browser>),
 * WITHOUT automation, so Google's sign-in works normally. Sign in to the test account,
 * check that youtube.com shows you as signed in, then close the window. The password never
 * leaves the browser; the profile stays on this machine (gitignored).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { browserBinary } from '../tests/e2e/support/binaries.ts';
import { ALL_BROWSERS, PROFILE_DIR, type BrowserKind } from '../tests/e2e/support/env.ts';

const kind = (process.argv[2] ?? '').toLowerCase() as BrowserKind;
if (!ALL_BROWSERS.includes(kind)) {
  console.error(`Usage: npm run e2e:login -- ${ALL_BROWSERS.join('|')}`);
  process.exit(1);
}

const exe = await browserBinary(kind);
const profile = PROFILE_DIR(kind);
mkdirSync(profile, { recursive: true });
const start = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2Ffeed%2Fplaylists';
const args =
  kind === 'chrome'
    ? [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', start]
    : ['-profile', profile, '-no-remote', start];

console.log(`Opening ${kind} with the e2e profile at ${profile}`);
console.log('Sign in to the TEST account, make sure YouTube shows you signed in, then close the browser window.');
const child = spawn(exe, args, { stdio: 'ignore' });
child.on('exit', () => {
  console.log(`${kind} closed. The live suite will reuse this sign-in: npm run e2e:live`);
});
