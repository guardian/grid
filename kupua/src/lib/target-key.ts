/** Identity of a set of target images, independent of order and repeats. */
export function labelTargetKey(targetIds: readonly string[]): string {
  return JSON.stringify([...new Set(targetIds)].sort());
}
