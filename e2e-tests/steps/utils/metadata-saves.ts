import { expect } from '@playwright/test';
import type { Page, Response } from '@playwright/test';

export interface MetadataSave {
  imageId: string;
  /** The metadata the request saved, as Kahuna sent it. */
  metadata: Record<string, unknown>;
  status: number;
  response: Response;
}

const SAVE_PATH = /^\/metadata\/([^/]+)\/metadata$/;
const FAILED_SAVE_STATUS = 500;
/**
 * Real time for a save Kahuna started to reach the network, where the request listener sees it.
 * Proving no save was made needs this long after whatever could have made one.
 */
export const SAVE_SEND_MS = 250;

const isSaveUrl = (url: URL): boolean => url.hostname.startsWith('media-metadata.') && SAVE_PATH.test(url.pathname);

/**
 * Records each metadata save Kahuna sends the metadata editor, so steps can check a save was
 * made, and what it sent, or that none was. It can also make every save fail.
 *
 * Backs the `metadataSaves` fixture. bddgen sets up every fixture a scenario's steps use before
 * its first step, so a scenario with any step that uses `metadataSaves` records from the start.
 */
export class MetadataSaves {
  /** Saves in the order the metadata editor answered them. */
  readonly saves: MetadataSave[] = [];
  /** The metadata of each save as Kahuna sent it, whether or not it has been answered yet. */
  private readonly sent: Record<string, unknown>[] = [];
  private failing = false;

  constructor(private readonly page: Page) {
    page.on('request', (request) => {
      if (request.method() !== 'PUT' || !isSaveUrl(new URL(request.url()))) return;
      const body = request.postDataJSON() as { data?: Record<string, unknown> } | null;
      this.sent.push(body?.data ?? {});
    });
    page.on('response', (response) => {
      const request = response.request();
      const url = new URL(request.url());
      if (request.method() !== 'PUT' || !isSaveUrl(url)) return;
      const imageId = url.pathname.match(SAVE_PATH)![1];
      const body = request.postDataJSON() as { data?: Record<string, unknown> } | null;
      this.saves.push({ imageId, metadata: body?.data ?? {}, status: response.status(), response });
    });
  }

  /** Answer every metadata save from now on with a server error, without sending it on. */
  async failAll(): Promise<void> {
    this.failing = true;
    await this.page.route(isSaveUrl, async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({ status: FAILED_SAVE_STATUS, body: 'Simulated metadata save failure' });
      } else {
        await route.fallback();
      }
    });
  }

  /** Wait for the metadata editor to accept a save for `imageId`, and return what it saved. */
  async expectSaved(imageId: string): Promise<Record<string, unknown>> {
    const last = await this.lastSave(imageId);
    expect(last.status, `the metadata editor's answer to saving ${imageId}`).toBeLessThan(400);
    return last.metadata;
  }

  /**
   * Wait for the metadata editor to answer a save for `imageId` as the scenario set it up to:
   * accepting it, or failing it after `failAll`. Return its response when it accepted the save.
   */
  async expectAnswered(imageId: string): Promise<Response | undefined> {
    const last = await this.lastSave(imageId);
    const message = `the metadata editor's answer to saving ${imageId}`;
    if (this.failing) {
      expect(last.status, message).toBe(FAILED_SAVE_STATUS);
      return undefined;
    }
    expect(last.status, message).toBeLessThan(400);
    return last.response;
  }

  private async lastSave(imageId: string): Promise<MetadataSave> {
    const saved = () => this.saves.filter((save) => save.imageId === imageId);
    await expect.poll(() => saved().length, { message: `a metadata save for ${imageId}` }).toBeGreaterThan(0);
    return saved().at(-1)!;
  }

  /** No metadata save has been made. */
  expectNone(): void {
    expect(this.saves, 'metadata saves').toEqual([]);
  }

  /** No save that changes `field` is sent, even given time for one Kahuna had just started. */
  async expectNoneSentOf(field: string): Promise<void> {
    await this.page.waitForTimeout(SAVE_SEND_MS);
    expect(this.sent.filter((metadata) => field in metadata), `metadata saves that change ${field}`).toEqual([]);
  }
}
