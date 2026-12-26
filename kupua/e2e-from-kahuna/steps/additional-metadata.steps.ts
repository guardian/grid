import { fieldValue } from '../../../e2e-tests/steps/additional-metadata/helpers.ts';
import { When } from '../lib/bdd.ts';

// Kupua searches with a button where Kahuna uses a link.
When('I search by the {string} additional metadata value', async ({ page }, label: string) => {
  await fieldValue(page, label).getByRole('button').click();
});
