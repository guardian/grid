/** User-facing outcome phrases shared by every editing, upload, crop and collection message. */
export const NOT_SAVED = "Not saved";
export const NOT_CONFIRMED = "Not confirmed";
export const NO_PERMISSION = "Not saved: no permission";
export const SESSION_EXPIRED = "Not saved: session expired";
export const TOO_MANY_EDITS = "Not saved: too many edits in this tab. Reload to continue.";
export const MAY_HAVE_SAVED = "It may have saved.";

/** Plain wording for an edit refused before anything was sent. */
export function blockedWording(blocked?: string) {
  switch (blocked) {
    case "capabilities": return NO_PERMISSION;
    case "target-limit": return "Not saved: too many images selected";
    case "freshness-capacity": return TOO_MANY_EDITS;
    default: return NOT_SAVED;
  }
}
