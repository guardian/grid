import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface MetadataSave {
  imageId: string;
  /** The metadata the request saved, as Kahuna sent it. */
  metadata: Record<string, unknown>;
  status: number;
}

const SAVE_PATH = /^\/metadata\/([^/]+)\/metadata$/;

/**
 * Records each metadata save Kahuna sends the metadata editor, so steps can check a save was
 * made, and what it sent, or that none was.
 *
 * Backs the `metadataSaves` fixture. bddgen sets up every fixture a scenario's steps use before
 * its first step, so a scenario with any step that uses `metadataSaves` records from the start.
 */
export class MetadataSaves {
  /** Saves in the order the metadata editor answered them. */
  readonly saves: MetadataSave[] = [];

  constructor(page: Page) {
    page.on('response', (response) => {
      const request = response.request();
      const url = new URL(request.url());
      const imageId = url.pathname.match(SAVE_PATH)?.[1];
      if (request.method() !== 'PUT' || !url.hostname.startsWith('media-metadata.') || !imageId) return;
      const body = request.postDataJSON() as { data?: Record<string, unknown> } | null;
      this.saves.push({ imageId, metadata: body?.data ?? {}, status: response.status() });
    });
  }

  /** Wait for the metadata editor to accept a save for `imageId`, and return what it saved. */
  async expectSaved(imageId: string): Promise<Record<string, unknown>> {
    const saved = () => this.saves.filter((save) => save.imageId === imageId);
    await expect.poll(() => saved().length, { message: `a metadata save for ${imageId}` }).toBeGreaterThan(0);
    const last = saved().at(-1)!;
    expect(last.status, `the metadata editor's answer to saving ${imageId}`).toBeLessThan(400);
    return last.metadata;
  }

  /** No metadata save has been made. */
  expectNone(): void {
    expect(this.saves, 'metadata saves').toEqual([]);
  }
}
