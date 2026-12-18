import { expect } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';
import { DOMAIN } from '../setup/constants.ts';
import type { ImageSource } from '../setup/image-fixtures.ts';
import { deleteImageCopies, indexImageCopy } from '../setup/seed-image.ts';
import type { ImageOverrides } from '../setup/seed-image.ts';
import { addCoverage } from '../setup/mcr.config.ts';
import { Dialogs } from './utils/dialogs.ts';
import { HeldRequests } from './utils/routes.ts';
import { LabelSaves } from './utils/label-saves.ts';
import { MetadataSaves } from './utils/metadata-saves.ts';
import { PhotoshootSaves } from './utils/photoshoot-saves.ts';
import { ContentApi } from './utils/content-api.ts';
import { UsageService } from './utils/usage-service.ts';
import { removeCollection } from '../setup/seed-collections.ts';
import type { CollectionPath } from '../setup/seed-collections.ts';
import type { AdditionalMetadataContext } from './additional-metadata/context.ts';
import type { CollectionsContext } from './collections/context.ts';
import type { DomainMetadataContext } from './domain-metadata/context.ts';
import type { HealthcheckContext } from './healthcheck/context.ts';
import type { ImageTitleAndDescriptionContext } from './image-title-and-description/context.ts';
import type { ImageMetadataContext } from './image-metadata/context.ts';
import type { ImageUsagesContext } from './image-usages/context.ts';
import type { LeasesContext } from './leases/context.ts';
import type { RightsAndRestrictionsContext } from './rights-and-restrictions/context.ts';
import type { SearchContext } from './search/context.ts';
import type { SpecialInstructionsContext } from './special-instructions/context.ts';
import type { UploadContext } from './upload/context.ts';

export const KAHUNA_APP_URL = `https://media.${DOMAIN}`;
/** media-api on its Grid domain, where requests from the page's context carry the Panda cookie. */
export const MEDIA_API_APP_URL = `https://api.media.${DOMAIN}`;

/**
 * Mutable per-scenario state shared between steps (e.g. the image seeded in a `Given` step and
 * opened in a `When` step). State only one feature uses lives on a property named after the
 * feature, typed in that feature's `context.ts`.
 */
export interface TestContext {
  /** The disposable image copy that "the image" steps refer to. */
  imageId?: string;
  /**
   * Ids of the images a `Given` showed in search results, in order, for the selection steps
   * to select and later steps to act on. Set by showForSelection; read with selectedImageIds.
   */
  selectedImages?: string[];
  /** The page region a `Then` found, for later steps to assert on its contents. */
  region?: Locator;
  /**
   * Ids of the images a scenario uploaded on the upload page, in page order. Set by the lease
   * and photoshoot upload steps; read with uploadedImageIds.
   */
  uploadedImageIds?: string[];
  additionalMetadata: AdditionalMetadataContext;
  collections: CollectionsContext;
  domainMetadata: DomainMetadataContext;
  healthcheck: HealthcheckContext;
  imageTitleAndDescription: ImageTitleAndDescriptionContext;
  imageMetadata: ImageMetadataContext;
  imageUsages: ImageUsagesContext;
  leases: LeasesContext;
  rightsAndRestrictions: RightsAndRestrictionsContext;
  search: SearchContext;
  specialInstructions: SpecialInstructionsContext;
  upload: UploadContext;
  /** The metadata template a `Given` chose, for a later step to select or apply. */
  metadataTemplate?: string;
}

/** Index a disposable copy of `source`, with `overrides` applied, and return its id. */
export type SeedImage = (source: ImageSource, overrides?: ImageOverrides) => Promise<string>;

export interface TestImage {
  fileName: string;
  path: string;
  bytes: number;
}

/**
 * Browser steps should navigate to `KAHUNA_APP_URL` so the page origin is a real Grid
 * domain (required for the services' CORS origins to match). API-level `request` tests
 * use `baseURL` from the Playwright config, which points at Kahuna's fixed host port.
 */
export const test = base.extend<{
  testContext: TestContext;
  /** Indexes disposable image copies, deleted once the scenario ends, even if it failed. */
  seedImage: SeedImage;
  /**
   * Collections a scenario creates through Kahuna, removed once the scenario ends, even if it
   * failed, so the next run starts without them. Call it with each one before creating it.
   */
  createdCollections: (path: CollectionPath) => void;
  dialogs: Dialogs;
  heldRequests: HeldRequests;
  /** Records the label changes Kahuna makes, for steps to wait on or check. */
  labelSaves: LabelSaves;
  /** Records the metadata saves Kahuna makes, for steps to check. */
  metadataSaves: MetadataSaves;
  /** Records the photoshoot changes Kahuna makes, for steps to wait on. */
  photoshootSaves: PhotoshootSaves;
  /** Answers media-api's `capiUsages` endpoint with the web articles steps choose. */
  contentApi: ContentApi;
  /** Stands in for the usage service, which isn't in the stack. */
  usageService: UsageService;
  coverage: void;
}>({
  page: async ({ page }, use) => {
    await use(page);
    if (page.video() && !page.isClosed()) {
      await page.waitForTimeout(1_500);
    }
  },
  testContext: async ({ }, use) => {
    await use({
      additionalMetadata: {},
      collections: {},
      domainMetadata: {},
      healthcheck: {},
      imageTitleAndDescription: {},
      imageMetadata: {},
      imageUsages: {},
      leases: {},
      rightsAndRestrictions: {},
      search: {},
      specialInstructions: {},
      upload: {},
    });
  },
  seedImage: async ({ }, use) => {
    const ids: string[] = [];
    try {
      await use(async (source, overrides) => {
        const id = await indexImageCopy(source, overrides);
        ids.push(id);
        return id;
      });
    } finally {
      await deleteImageCopies(ids);
    }
  },
  createdCollections: async ({ }, use) => {
    const paths: CollectionPath[] = [];
    try {
      await use((path) => {
        paths.push(path);
      });
    } finally {
      // Deepest first, as a collection with sub-collections cannot be removed.
      for (const path of paths.reverse()) await removeCollection(path);
    }
  },
  dialogs: async ({ page }, use) => {
    const dialogs = new Dialogs(page);
    await use(dialogs);
    await dialogs.release();
  },
  heldRequests: async ({ page }, use) => {
    const held = new HeldRequests(page);
    await use(held);
    held.releaseAll();
  },
  labelSaves: async ({ page }, use) => {
    await use(new LabelSaves(page));
  },
  metadataSaves: async ({ page }, use) => {
    await use(new MetadataSaves(page));
  },
  photoshootSaves: async ({ page }, use) => {
    await use(new PhotoshootSaves(page));
  },
  contentApi: async ({ page }, use) => {
    const contentApi = new ContentApi(page);
    await contentApi.install();
    await use(contentApi);
  },
  usageService: async ({ page }, use) => {
    const usageService = new UsageService(page);
    await usageService.install();
    await use(usageService);
  },
  coverage: [async ({ page, browserName }, use, testInfo) => {
    if (process.env.GRID_ENABLE_COVERAGE !== 'true') {
      await use();
      return;
    }
    if (browserName !== 'chromium') {
      throw new Error('Native JS/CSS coverage requires Chromium');
    }

    // Start before beforeEach/test navigation executes application code.
    await Promise.all([
      page.coverage.startJSCoverage({
        resetOnNavigation: false
      }),
      page.coverage.startCSSCoverage({
        resetOnNavigation: false
      })
    ]);
    try {
      await use();
    } finally {
      // Persist data before Playwright closes the page, even if an assertion fails.
      const [js, css] = await Promise.all([
        page.coverage.stopJSCoverage(),
        page.coverage.stopCSSCoverage()
      ]);
      await addCoverage(testInfo.titlePath, [...js, ...css]);
    }
  }, {
    auto: true
  }]
});

export const { Given, When, Then, Before, After, AfterStep } = createBdd(test);
export { expect };

const stepDelayMs = Number(process.env.STEP_DELAY ?? 0);
if (Number.isFinite(stepDelayMs) && stepDelayMs > 0) {
  AfterStep(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, stepDelayMs));
  });
}
