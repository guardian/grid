import type { GridCommandResult, LabelCommand } from "./grid-commands";
import { createMetadataOperation, type EditorCommand } from "./metadata-operation";
import type { MetadataEditObservation, MetadataEditTarget } from "./metadata-edit-execution";

export interface LabelIntent {
  action: "add" | "remove";
  label: string;
  additionalLabels?: readonly string[];
  targetIds: readonly string[];
}

type Execution = Parameters<typeof createMetadataOperation>[2];

/** Test-only: drives the production label path (metadata operation) with the label vocabulary of the executor-level tests. */
export function createLabelOperation(
  simulate: (command: LabelCommand, observeRights?: undefined, onDerivedDispatch?: undefined, cropDispatch?: undefined, canSend?: () => boolean) => Promise<GridCommandResult>,
  observation?: MetadataEditObservation,
  _mode?: "simulated" | "connected",
  execution?: Execution,
) {
  const operation = createMetadataOperation(simulate as unknown as (command: EditorCommand) => Promise<GridCommandResult>, observation as MetadataEditObservation,
    { dispatchConcurrency: 8, pacing: { nextStart: 0 }, rightsReadback: async () => false, ...execution });
  return {
    ...operation,
    confirm(intent: LabelIntent, targets: ReadonlyMap<string, MetadataEditTarget>) {
      const labels = [intent.label, ...intent.additionalLabels ?? []];
      return operation.confirm({ fieldId: "labels", action: intent.action,
        value: intent.action === "remove" || labels.length === 1 ? labels[0] : labels, targetIds: intent.targetIds }, targets);
    },
  };
}
