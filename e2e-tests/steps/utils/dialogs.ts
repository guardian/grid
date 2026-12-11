import { expect } from '@playwright/test';
import type { Dialog, Page } from '@playwright/test';

/**
 * Records every alert and confirm the page raises and dismisses it, which answers "no" to a
 * confirm. A listener that leaves a dialog unanswered stalls the page, so each one is answered
 * straight away, except a confirm raised inside `holdingConfirms`.
 *
 * Backs the `dialogs` fixture. bddgen sets up every fixture a scenario's steps use before its
 * first step, so a scenario with any step that uses `dialogs` records dialogs from the start.
 */
export class Dialogs {
  /** Messages from alerts and confirms, in the order the page raised them. */
  readonly messages: string[] = [];
  private holding = false;
  private heldConfirm?: Dialog;
  private heldAction?: Promise<unknown>;

  constructor(private readonly page: Page) {
    page.on('dialog', (dialog) => {
      this.messages.push(dialog.message());
      if (dialog.type() === 'confirm' && this.holding) {
        this.heldConfirm = dialog;
        return;
      }
      void dialog.dismiss();
    });
  }

  /** The page raised an alert or confirm whose message contains `text`. */
  async expect(text: string): Promise<void> {
    await expect
      .poll(() => this.messages.join('\n'), { message: 'the alerts and confirms the page raised' })
      .toContain(text);
  }

  /**
   * Run `action`, leaving any confirm it raises unanswered so a later step can answer it with
   * `answerHeldConfirm`. The page, and so `action`, stalls until then, so this resolves as soon
   * as `action` finishes or raises a confirm.
   */
  async holdingConfirms(action: () => Promise<unknown>): Promise<void> {
    this.holding = true;
    const raised = this.page.waitForEvent('dialog', (dialog) => dialog.type() === 'confirm');
    const done = action();
    // Whichever loses the race may never settle before the page closes.
    done.catch(() => {});
    raised.catch(() => {});
    this.heldAction = done;
    try {
      await Promise.race([done, raised]);
    } finally {
      this.holding = false;
    }
  }

  /** Answer the confirm `holdingConfirms` held, and let the action that raised it finish. */
  async answerHeldConfirm(accept: boolean): Promise<void> {
    const confirm = this.heldConfirm;
    if (!confirm) throw new Error('no confirm was held by an earlier step');
    this.heldConfirm = undefined;
    await (accept ? confirm.accept() : confirm.dismiss());
    await this.heldAction;
  }

  /** Dismiss any confirm still held: it would stall the page, and with it the fixtures' teardown. */
  async release(): Promise<void> {
    await this.heldConfirm?.dismiss().catch(() => {});
    this.heldConfirm = undefined;
  }
}
