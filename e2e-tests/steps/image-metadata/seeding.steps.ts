/** Steps that describe the image a scenario opens, and the images it relies on existing. */
import type { DataTable } from 'playwright-bdd';
import { Given } from '../setup.ts';
import { PLAIN_IMAGE, openSeededImage } from '../utils/single-image.ts';
import { LOCATION_PARTS, fieldNamed, metadataWith, seedTheImage } from './helpers.ts';
import type { MetadataField } from './helpers.ts';

const plainUploadInfo = (PLAIN_IMAGE._source.uploadInfo ?? {}) as Record<string, unknown>;

Given('the image has no {metadataFields}( metadata)', async ({ seedImage, testContext }, fields: MetadataField[]) => {
  const metadata = Object.assign({}, ...fields.map((field) => metadataWith(field, undefined)));
  await seedTheImage({ seedImage, testContext }, { metadata });
});

Given(
  'the image has the {metadataField} {string}',
  async ({ seedImage, testContext }, field: MetadataField, value: string) => {
    await seedTheImage({ seedImage, testContext }, { metadata: metadataWith(field, value) });
  },
);

Given(
  'the image has the {metadataField} {string} and {string}',
  async ({ seedImage, testContext }, field: MetadataField, first: string, second: string) => {
    await seedTheImage({ seedImage, testContext }, { metadata: metadataWith(field, [first, second]) });
  },
);

Given('the image was taken at {string}', async ({ seedImage, testContext }, dateTaken: string) => {
  await seedTheImage({ seedImage, testContext }, { metadata: { dateTaken } });
});

// Only the parts in the table, so a part the fixture has doesn't show up in the location.
Given('the image was taken in:', async ({ seedImage, testContext }, table: DataTable) => {
  const location = Object.fromEntries(LOCATION_PARTS.map((part) => [part.keys[0], undefined]));
  for (const [part, value] of table.raw()) {
    Object.assign(location, metadataWith(fieldNamed(part), value));
  }
  await seedTheImage({ seedImage, testContext }, { metadata: location });
});

Given('the image was uploaded at {string}', async ({ seedImage, testContext }, uploadTime: string) => {
  await seedTheImage({ seedImage, testContext }, { uploadTime });
});

// Scoped, as the rights feature's step of the same name opens a seeded fixture instead.
Given(
  'the image was uploaded by {string}',
  { tags: '@image-metadata' },
  async ({ seedImage, testContext }, uploadedBy: string) => {
    await seedTheImage({ seedImage, testContext }, { uploadedBy });
  },
);

Given('the image was uploaded from the file {string}', async ({ seedImage, testContext }, filename: string) => {
  await seedTheImage({ seedImage, testContext }, { uploadInfo: { ...plainUploadInfo, filename } });
});

Given('the image has no recorded upload filename', async ({ seedImage, testContext }) => {
  const { filename: _, ...uploadInfo } = plainUploadInfo;
  await seedTheImage({ seedImage, testContext }, { uploadInfo });
});

Given(
  'images with the credits {string} and {string} exist',
  async ({ seedImage }, first: string, second: string) => {
    const credit = fieldNamed('credit');
    for (const value of [first, second]) {
      await seedImage(PLAIN_IMAGE._source, { metadata: metadataWith(credit, value) });
    }
  },
);

Given('I( have) open(ed) the single image view of another image', async ({ page, seedImage, testContext }) => {
  await seedTheImage({ seedImage, testContext }, {});
  await openSeededImage(page, testContext);
});
