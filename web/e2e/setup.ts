import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { REPO, SITE } from './app';

/** Publishes the small version of the shared base that the browser tests use. */
export default function setup() {
  // Files of an earlier run have other names, and Python would read both.
  rmSync(SITE, { recursive: true, force: true });
  execFileSync('uv', ['run', 'python', 'pipeline/scripts/make_test_site.py', SITE], { cwd: REPO });
}
