import {describe, expect, it} from "@jest/globals";
import {removeExpiredConfigAnnouncements, removeStaleConfigAnnouncements} from "./reconcile-config-announcements";

describe("config announcement reconciliation", () => {
  it("removes expired or replaced config announcements without removing other notifications", () => {
    const previous = [
      {announceId: "config-information-old"},
      {announceId: "config-information-current"},
      {announceId: "other-notification"}
    ];

    expect(removeStaleConfigAnnouncements(previous, [{announceId: "config-information-current"}]))
      .toEqual([{announceId: "config-information-current"}, {announceId: "other-notification"}]);
  });

  it("expires the message at the start of the day after its last display day", () => {
    const previous = [
      {announceId: "config-information-current", endDate: "2026-12-10"},
      {announceId: "other-notification", endDate: "2026-12-10"}
    ];

    expect(removeExpiredConfigAnnouncements(previous, "2026-12-09")).toEqual(previous);
    expect(removeExpiredConfigAnnouncements(previous, "2026-12-10")).toEqual([previous[1]]);
  });
});
