import { writeSync } from 'node:fs';
import {
  ANSI_ESCAPE_CODES, color, DefaultRenderer, figures,
  type ListrDefaultRendererOptions, type ListrDefaultRendererTask, type ListrEventManager,
} from 'listr2';

type StackRendererOptions = ListrDefaultRendererOptions & { shutdownSignal?: AbortSignal };

function hasFailedTask(task: ListrDefaultRendererTask): boolean {
  return task.hasFailed() || (task.subtasks?.some(hasFailedTask) ?? false);
}

export class StackRenderer extends DefaultRenderer {
  static override rendererOptions: StackRendererOptions = DefaultRenderer.rendererOptions;
  private shutdownSignal?: AbortSignal;

  constructor(tasks: ListrDefaultRendererTask[], options: StackRendererOptions, events: ListrEventManager) {
    super(tasks, options, events);
    // A signal received before this list starts has already been acknowledged.
    this.shutdownSignal = options.shutdownSignal?.aborted ? undefined : options.shutdownSignal;
  }

  override async render(): Promise<void> {
    await super.render();
    process.once('exit', this.restoreCursorOnExit);
  }

  override end(): void {
    this.shutdownSignal = undefined;
    super.end();
    process.off('exit', this.restoreCursorOnExit);
  }

  override create(options?: Parameters<DefaultRenderer['create']>[0]): string {
    const tree = super.create(options);
    if (this.shutdownSignal?.aborted) {
      return tree ? `${tree}\n\nStopping stack…` : 'Stopping stack…';
    }
    return tree;
  }

  protected override style(task: ListrDefaultRendererTask, output = false): string {
    if (!output && task.isCompleted() && task.subtasks?.some(hasFailedTask)) {
      return color.yellow(figures.warning);
    }
    return super.style(task, output);
  }

  private restoreCursorOnExit = (): void => {
    try {
      // A forced exit can leave Listr2 buffering writes to process.stdout.
      writeSync(process.stdout.fd, ANSI_ESCAPE_CODES.CURSOR_SHOW);
    } catch {
      // The terminal may already have closed.
    }
  };
}
