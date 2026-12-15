import type { Page, Route } from '@playwright/test';
import { DOMAIN } from '../../setup/constants.ts';
import { readImageCopy, updateImageCopy } from '../../setup/seed-image.ts';
import { ARGO_CONTENT_TYPE, CORS_HEADERS } from './content-api.ts';

const USAGE_SERVICE_URL = `https://media-usage.${DOMAIN}`;

interface StoredUsage {
  id: string;
  [field: string]: unknown;
}

/**
 * Stands in for the usage service, which isn't in the stack, on the requests Kahuna makes to it
 * for an image copy's usages (usage conf/routes). It reads the usages stored on the copy and
 * removes them as the service and thrall would, so media-api then offers to delete the image.
 * Backs the `usageService` fixture, which routes the service when it is created.
 */
export class UsageService {
  constructor(private readonly page: Page) {}

  async install(): Promise<void> {
    await this.page.route(`${USAGE_SERVICE_URL}/usages/media/**`, (route) => this.handle(route));
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    // /usages/media/<mediaId>[/delete]
    const [, , , mediaId, action] = new URL(request.url()).pathname.split('/');
    const usages = ((await readImageCopy(mediaId))?.usages ?? []) as StoredUsage[];

    if (request.method() === 'GET') {
      if (usages.length === 0) {
        return route.fulfill({ status: 404, headers: CORS_HEADERS, json: { errorKey: 'not-found' } });
      }
      return route.fulfill({
        status: 200,
        contentType: ARGO_CONTENT_TYPE,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          uri: request.url(),
          data: usages.map((usage) => ({ uri: `${USAGE_SERVICE_URL}/usages/${usage.id}`, data: usage })),
        }),
      });
    }

    if (request.method() === 'DELETE' && action === undefined) {
      await updateImageCopy(mediaId, { usages: [] });
      return route.fulfill({ status: 200, headers: CORS_HEADERS });
    }

    if (request.method() === 'POST' && action === 'delete') {
      const { usageIds } = (request.postDataJSON() as { data: { usageIds: string[] } }).data;
      await updateImageCopy(mediaId, { usages: usages.filter((usage) => !usageIds.includes(usage.id)) });
      return route.fulfill({ status: 200, headers: CORS_HEADERS });
    }

    return route.fallback();
  }
}
