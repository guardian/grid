// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { usePanelStore } from "./panel-store";

afterEach(() => {
  usePanelStore.setState(usePanelStore.getInitialState());
  localStorage.clear();
});

it("prefers saved Search choices and falls back to saved detail choices", async () => {
  localStorage.setItem("kupua-panel-config", JSON.stringify({
    state: { config: { sections: {
      "right-metadata": true,
      "detail-metadata": false,
      "detail-usages": true,
    } } },
    version: 0,
  }));
  await usePanelStore.persist.rehydrate();

  const panel = usePanelStore.getState();
  expect(panel.isSectionOpen("right-metadata")).toBe(true);
  expect(panel.isSectionOpen("right-usages")).toBe(true);
  expect(panel.isSectionOpen("right-additional-metadata")).toBe(false);

  panel.toggleSection("right-additional-metadata");
  expect(JSON.parse(localStorage.getItem("kupua-panel-config")!).state.config.sections)
    .toMatchObject({ "right-additional-metadata": true });
});