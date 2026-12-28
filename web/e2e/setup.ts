import { execFileSync } from 'node:child_process';
import { REPO, SITE } from './app';

/** Publishes the small version of the shared base that the browser tests use. */
export default function setup() {
  execFileSync('uv', ['run', 'python', 'pipeline/scripts/make_test_site.py', SITE], { cwd: REPO });
}
