import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface PhotoshootSave {
  imageId: string;
  /** PUT to set the photoshoot, DELETE to remove it. */
  method: string;
  status: number;
}

const SAVE_PATH = /^\/metadata\/([^/]+)\/photoshoot$/;

/**
 * Records each photoshoot change Kahuna sends the metadata editor, so a step that checks an
 * image has no photoshoot can first wait for the change a scenario made to be answered, rather
 * than finding none simply because the request had not been sent yet.
 *
 * Backs the `photoshootSaves` fixture. bddgen sets up every fixture a scenario's steps use before
 * its first step, so a scenario with any step that uses `photoshootSaves` records from the start.
 */
export class PhotoshootSaves {
  /** Saves in the order the metadata editor answered them. */
  readonly saves: PhotoshootSave[] = [];

  constructor(page: Page) {
    page.on('response', (response) => {
      const request = response.request();
      const url = new URL(request.url());
      const match = url.pathname.match(SAVE_PATH);
      if (!url.hostname.startsWith('media-metadata.') || !match) return;
      if (request.method() !== 'PUT' && request.method() !== 'DELETE') return;
      this.saves.push({ imageId: match[1], method: request.method(), status: response.status() });
    });
  }

  /** Wait for the metadata editor to answer a photoshoot change for `imageId`, and return the last. */
  async expectAnswered(imageId: string): Promise<PhotoshootSave> {
    const saved = () => this.saves.filter((save) => save.imageId === imageId);
    await expect.poll(() => saved().length, { message: `a photoshoot change for ${imageId}` }).toBeGreaterThan(0);
    return saved().at(-1)!;
  }
}
