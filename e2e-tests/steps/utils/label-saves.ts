import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SAVE_SEND_MS } from './metadata-saves.ts';

export interface LabelSave {
  imageId: string;
  /** POST to add labels, DELETE to remove one. */
  method: string;
  status: number;
}

/** Adding labels posts to `/labels`; removing one deletes `/labels/<label>`. */
const SAVE_PATH = /^\/metadata\/([^/]+)\/labels(?:\/.*)?$/;

/** Label changes Kahuna sends the metadata editor, for routes that hold or fail them. */
export const isLabelSaveUrl = (url: URL): boolean =>
  url.hostname.startsWith('media-metadata.') && SAVE_PATH.test(url.pathname);

/**
 * Records each label change Kahuna sends the metadata editor, so steps can wait for a change to
 * be answered before checking what it left, or check that none was made.
 *
 * Backs the `labelSaves` fixture. bddgen sets up every fixture a scenario's steps use before its
 * first step, so a scenario with any step that uses `labelSaves` records from the start.
 */
export class LabelSaves {
  /** Changes in the order the metadata editor answered them. */
  readonly saves: LabelSave[] = [];
  /** How many changes Kahuna has sent, whether or not they have been answered yet. */
  private sentCount = 0;

  constructor(private readonly page: Page) {
    page.on('request', (request) => {
      if (request.method() !== 'POST' && request.method() !== 'DELETE') return;
      if (isLabelSaveUrl(new URL(request.url()))) this.sentCount++;
    });
    page.on('response', (response) => {
      const request = response.request();
      const url = new URL(request.url());
      if (!isLabelSaveUrl(url)) return;
      if (request.method() !== 'POST' && request.method() !== 'DELETE') return;
      const imageId = url.pathname.match(SAVE_PATH)![1];
      this.saves.push({ imageId, method: request.method(), status: response.status() });
    });
  }

  /** Wait for the metadata editor to answer a label change for `imageId`, and return its status. */
  async expectAnswered(imageId: string): Promise<number> {
    const answered = () => this.saves.filter((save) => save.imageId === imageId);
    await expect.poll(() => answered().length, { message: `a label change for ${imageId}` }).toBeGreaterThan(0);
    return answered().at(-1)!.status;
  }

  /** No label change is sent, even given time for one Kahuna had just started to go out. */
  async expectNone(): Promise<void> {
    await this.page.waitForTimeout(SAVE_SEND_MS);
    expect(this.sentCount, 'label changes sent').toBe(0);
  }
}
