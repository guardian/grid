/** Step definitions tagged @kupua beat Kahuna's untagged ones for every scenario here. */
import { createBdd } from '../../../e2e-tests/node_modules/playwright-bdd/dist/index.js';
import { test } from '../../../e2e-tests/steps/setup.ts';

export const { Given, When, Then } = createBdd(test, { tags: '@kupua' });
