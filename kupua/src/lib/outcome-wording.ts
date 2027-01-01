/** User-facing outcome phrases shared by every editing, upload, crop and collection message. */
export const NOT_SAVED = "Not saved";
export const NOT_CONFIRMED = "Not confirmed";
export const NO_PERMISSION = "Not saved: no permission";
export const SESSION_EXPIRED = "Not saved: session expired";
export const TOO_MANY_EDITS = "Not saved: too many edits in this tab. Reload to continue.";
export const MAY_HAVE_SAVED = "It may have saved.";
export const SYNDICATION_LEASE_CHANGED = "syndication lease changed";

export function syndicationLeaseChanged(count: number) {
  return `Syndication lease changed on ${count.toLocaleString()} ${count === 1 ? "image" : "images"}`;
}

/** Plain wording for an edit refused before anything was sent. */
export function blockedWording(blocked?: string) {
  switch (blocked) {
    case "capabilities": return NO_PERMISSION;
    case "target-limit": return "Not saved: too many images selected";
    case "freshness-capacity": return TOO_MANY_EDITS;
    default: return NOT_SAVED;
  }
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const NOT_DOWNLOADED = "Not downloaded";

/** One short line for an Activity row; `of` is the true total when it is known and larger than `count`. */
export function activityState(outcomeClass: string, count: number, of?: number, sessionLost = false): string {
  const on = of && of > count ? `${count.toLocaleString()} of ${of.toLocaleString()}` : count.toLocaleString();
  if (outcomeClass === "uncertain" || outcomeClass === "not-visible") return `${NOT_CONFIRMED} on ${on}`;
  return sessionLost ? `${SESSION_EXPIRED} on ${on}` : `${NOT_SAVED} on ${on}`;
}

export function downloadState(count: number, of?: number) {
  return `${NOT_DOWNLOADED}: ${activityState("failed", count, of).replace(`${NOT_SAVED} on `, "")}`;
}

/** An upload attempt label as the tail of a count, for example "2 not uploaded: file damaged". */
export function countedLabel(count: number, label: string) {
  return `${count.toLocaleString()} ${lowerFirst(label)}`;
}
