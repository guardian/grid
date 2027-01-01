/** Kupua runs keep their logs and saved sessions out of the repository and away from Kahuna's. */
import { join } from 'node:path';
import { TEST_ACCOUNTS } from '../../../../e2e-tests/setup/constants.ts';
import type { TestAccount } from '../../../../e2e-tests/setup/constants.ts';

export * from '../../../../e2e-tests/setup/constants.ts';

function privatePath(name: 'GRID_E2E_LOG_DIR' | 'GRID_E2E_AUTH_DIR'): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; use npm run test:e2e:kahuna`);
  return value;
}

export const E2E_LOG_ROOT = privatePath('GRID_E2E_LOG_DIR');
export const authStatePath = (account: TestAccount) => join(privatePath('GRID_E2E_AUTH_DIR'), `${account}.json`);
export const AUTH_STATE_PATH = authStatePath(TEST_ACCOUNTS.fullAccess);
