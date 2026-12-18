import type { MetadataSave } from "@/stores/metadata-editor-store";
import { isNotSaved, labelStepStatus, sessionStopReason } from "@/lib/metadata-edit-execution";

/** What one image's finished edit says, for the field signal beside the field it changed. */
export function editIssue(imageId: string, field: string, item?: MetadataSave["items"][number], missingNotSent = false) {
  const result = item?.result;
  const notSaved = item ? isNotSaved(item) : missingNotSent;
  const reload = item?.reloadRequired === true || sessionStopReason(result) === "reload-required";
  const steps = labelStepStatus(result);
  return { imageId, field, notSaved, reload, ...(steps && { steps }) };
}
export type EditIssue = ReturnType<typeof editIssue>;
