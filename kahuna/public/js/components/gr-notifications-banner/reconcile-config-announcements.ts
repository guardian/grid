const CONFIG_ANNOUNCEMENT_PREFIX = "config-information-";

export function removeExpiredConfigAnnouncements<T extends {announceId: string, endDate: string}>(previous: T[], today: string): T[] {
  return previous.filter(notification =>
    !notification.announceId.startsWith(CONFIG_ANNOUNCEMENT_PREFIX) || notification.endDate > today
  );
}

export function removeStaleConfigAnnouncements<T extends {announceId: string}>(previous: T[], current: T[]): T[] {
  const currentIds = new Set(current.map(notification => notification.announceId));
  return previous.filter(notification =>
    !notification.announceId.startsWith(CONFIG_ANNOUNCEMENT_PREFIX) || currentIds.has(notification.announceId)
  );
}
