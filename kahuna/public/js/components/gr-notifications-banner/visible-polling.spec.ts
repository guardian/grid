import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { pollWhileVisible } from "./visible-polling";

describe("notification polling visibility", () => {
  let visibility: jest.SpiedGetter<DocumentVisibilityState>;

  beforeEach(() => {
    jest.useFakeTimers();
    visibility = jest.spyOn(document, "visibilityState", "get");
  });

  afterEach(() => {
    visibility.mockRestore();
    jest.useRealTimers();
  });

  function setVisibility(state: DocumentVisibilityState) {
    visibility.mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  }

  it("pauses while hidden, refreshes on return and stops on cleanup", () => {
    visibility.mockReturnValue("visible");
    const poll = jest.fn();
    const stop = pollWhileVisible(poll, 60000);

    jest.advanceTimersByTime(60000);
    expect(poll).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    jest.advanceTimersByTime(180000);
    expect(poll).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    expect(poll).toHaveBeenCalledTimes(2);
    setVisibility("visible");
    expect(poll).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(60000);
    expect(poll).toHaveBeenCalledTimes(3);

    stop();
    setVisibility("hidden");
    setVisibility("visible");
    jest.advanceTimersByTime(60000);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it("waits until visible when initially hidden", () => {
    visibility.mockReturnValue("hidden");
    const poll = jest.fn();
    const stop = pollWhileVisible(poll, 60000);

    jest.advanceTimersByTime(60000);
    expect(poll).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(poll).toHaveBeenCalledTimes(1);
    stop();
  });
});
