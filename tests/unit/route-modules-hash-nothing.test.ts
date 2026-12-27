/** No route hashes or compares a password itself. That has one place, `app/services/auth.server.ts`. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

describe('route modules', () => {
  /** Every route module, walked rather than listed: a list stops covering new routes the moment one is added. */
  function collectRoutes(directory: string): string[] {
    const found: string[] = [];
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        found.push(...collectRoutes(full));
        continue;
      }
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
      found.push(relative(REPO_ROOT, full));
    }
    return found.toSorted();
  }

  const routeFiles = collectRoutes(join(REPO_ROOT, 'app/routes'));

  /**
   * Packages a route file must not reach for.
   *
   * A route that hashes or compares a password itself has grown a second
   * authentication path beside the one place that knows the work factor and the
   * non-disclosure rules, and the second path is where the rules get forgotten.
   */
  const FORBIDDEN_PACKAGES = ['bcryptjs', 'remix-auth-form', 'remix-auth'];

  it('walks a non-trivial number of route files', () => {
    assert.ok(routeFiles.length >= 20, `walked only ${routeFiles.length} route files`);
  });

  it('imports no password-hashing or form-auth package', () => {
    const hits: string[] = [];
    for (const file of routeFiles) {
      const source = readFileSync(join(REPO_ROOT, file), 'utf8');
      for (const packageName of FORBIDDEN_PACKAGES) {
        const pattern = new RegExp(`(?:from|import|require\\()\\s*['"]${packageName}['"]`);
        if (pattern.test(source)) hits.push(`${file}: ${packageName}`);
      }
    }
    assert.deepEqual(
      hits,
      [],
      `route files must not import ${FORBIDDEN_PACKAGES.join(', ')}, hashing belongs in auth.server.ts:\n${hits.join('\n')}`,
    );
  });

  it('detects a forbidden import when one is present (guards against a vacuous check)', () => {
    const pattern = new RegExp(`(?:from|import|require\\()\\s*['"]bcryptjs['"]`);
    assert.ok(pattern.test("import bcrypt from 'bcryptjs';"));
    assert.ok(pattern.test('const b = require("bcryptjs");'));
    assert.ok(!pattern.test("// bcryptjs is deliberately not imported here"));
  });
});
