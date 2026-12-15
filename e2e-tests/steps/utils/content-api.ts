import type { Page } from '@playwright/test';
import { DOMAIN } from '../../setup/constants.ts';

// setup.ts imports this module, so build its URLs here rather than read setup.ts's at load time.
const KAHUNA_APP_URL = `https://media.${DOMAIN}`;
const MEDIA_API_APP_URL = `https://api.media.${DOMAIN}`;

/** A web article as media-api's `capiUsages` endpoint describes it (media-api models/UsagesInContent). */
export interface WebArticle {
  contentId: string;
  webTitle: string;
  webUrl: string;
  composerUrl?: string;
  isLive?: boolean;
}

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': KAHUNA_APP_URL,
  'Access-Control-Allow-Credentials': 'true',
};

/** theseus only reads an argo response's body as a resource, see search-results-count.steps.ts. */
export const ARGO_CONTENT_TYPE = 'application/vnd.argo+json';

/**
 * Answers media-api's `capiUsages` endpoint, which lists the web articles an image is used in.
 * In DEV, media-api answers with no articles rather than querying CAPI, so steps choose the
 * articles here. Backs the `contentApi` fixture, which routes the endpoint when it is created.
 */
export class ContentApi {
  private articles: WebArticle[] = [];

  constructor(private readonly page: Page) {}

  async install(): Promise<void> {
    await this.page.route(`${MEDIA_API_APP_URL}/capiUsages/*`, (route) =>
      route.fulfill({
        status: 200,
        contentType: ARGO_CONTENT_TYPE,
        headers: CORS_HEADERS,
        body: JSON.stringify({ data: this.articles }),
      }),
    );
  }

  /** Report the image as used in a web article titled `webTitle` (empty for one with no title). */
  useIn(webTitle: string, { published }: { published: boolean }): void {
    const contentId = `e2e/${this.articles.length + 1}`;
    this.articles.push({
      contentId,
      webTitle,
      webUrl: `https://www.theguardian.com/${contentId}`,
      composerUrl: `https://composer.local.dev-gutools.co.uk/content/${this.articles.length + 1}`,
      isLive: published,
    });
  }

  /** Stop reporting the image as used in the article titled `webTitle`. */
  removeFrom(webTitle: string): void {
    const remaining = this.articles.filter((article) => article.webTitle !== webTitle);
    if (remaining.length === this.articles.length) {
      throw new Error(`the image is not used in an article titled "${webTitle}"`);
    }
    this.articles = remaining;
  }
}
