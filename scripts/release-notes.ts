// Prints the CHANGELOG.md section of one version, for store release notes and GitHub releases.
//
//   node scripts/release-notes.ts 1.2.0              -> markdown section body
//   node scripts/release-notes.ts 1.2.0 --amo out.json -> AMO metadata file for `wxt submit`
//                                                        (release notes + reviewer build notes)
import { readFileSync, writeFileSync } from 'node:fs';

export function changelogSection(changelog: string, version: string): string {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return '';
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}

/** AMO renders release notes as plain text with limited HTML: drop markdown emphasis and links. */
function plain(md: string): string {
  return md
    .replace(/\n[ \t]+/g, ' ') // join wrapped list items
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\[(.+?)\]\((.+?)\)/g, '$1 ($2)');
}

const BUILD_NOTES = `Source code: the attached sources zip (also https://github.com/vvalentinedev/better-yt-playlists, tag v{version}).

Build: Node.js 24 and npm 11, any OS.
  1. npm ci
  2. npm run zip:firefox
The built extension is .output/firefox-mv3/ (zipped as .output/better-yt-playlists-{version}-firefox.zip).

WXT (Vite) bundles the TypeScript and Preact sources from src/. No remote code; the extension makes no network requests of its own. The addons-linter innerHTML warnings come from Preact's runtime, not our code.`;

if (import.meta.main) {
  const [version, flag, out] = process.argv.slice(2);
  if (!version) {
    console.error('usage: node scripts/release-notes.ts <version> [--amo <out.json>]');
    process.exit(2);
  }
  const notes = changelogSection(readFileSync('CHANGELOG.md', 'utf8'), version);
  if (!notes) {
    console.error(`CHANGELOG.md has no non-empty "## [${version}]" section.`);
    process.exit(1);
  }
  if (flag === '--amo' && out) {
    const metadata = {
      version: {
        release_notes: { 'en-US': plain(notes) },
        approval_notes: BUILD_NOTES.replaceAll('{version}', version),
      },
    };
    writeFileSync(out, JSON.stringify(metadata, null, 2) + '\n');
    console.log(`wrote ${out}`);
  } else {
    console.log(notes);
  }
}
