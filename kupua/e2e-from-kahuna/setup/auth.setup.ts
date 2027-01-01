import { createRequire } from 'node:module';
import { authStatePath, TEST_ACCOUNTS } from '../../../e2e-tests/setup/constants.ts';
import { KAHUNA_APP_URL } from '../../../e2e-tests/steps/setup.ts';
import { signIn } from '../../../e2e-tests/steps/utils/auth.ts';
import { EDITING_PREFERENCE_KEY } from '../../src/lib/editing-preference.ts';
import { UPLOAD_PREFERENCE_KEY } from '../../src/lib/upload-preference.ts';

const fromGrid = createRequire(new URL('../../../e2e-tests/package.json', import.meta.url));
const { test } = fromGrid('@playwright/test') as typeof import('@playwright/test');

for (const [role, account] of Object.entries(TEST_ACCOUNTS)) {
  test(`sign in as ${role}`, async ({ page }) => {
    await page.addInitScript(({ origin, keys }) => {
      if (location.origin === origin) {
        for (const key of keys) localStorage.setItem(key, 'true');
        localStorage.setItem('kupua-ui-prefs', JSON.stringify({ state: { focusMode: 'phantom' }, version: 0 }));
      }
    }, { origin: KAHUNA_APP_URL, keys: [EDITING_PREFERENCE_KEY, UPLOAD_PREFERENCE_KEY] });
    await signIn(page, account);
    await page.context().storageState({ path: authStatePath(account) });
  });
}
