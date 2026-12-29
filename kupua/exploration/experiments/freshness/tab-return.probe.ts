import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startGridUploadFixture } from "../../../e2e/shared/grid-mutation-plugin";

// Stock Chrome, not a Playwright-managed Chrome page: no focus emulation.
test("separate tab-return baseline: with and without an unsaved draft", async ({}, info) => {
  const profile = info.outputPath("chrome-profile");
  const fixture = await startGridUploadFixture(info.outputPath("vite-cache"));
  const { origin } = fixture;
  const chrome = spawn(process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
    `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "about:blank",
  ], { stdio: "ignore" });
  const exited = once(chrome, "exit");
  void exited.catch(() => {});
  let socket: WebSocket | undefined;
  try {
    expect(new URL(origin).hostname).toBe("127.0.0.1");
    let address = "";
    await expect.poll(async () => {
      try {
        const [port, path] = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).trim().split("\n");
        address = `ws://127.0.0.1:${port}${path}`;
        return Boolean(port && path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw error;
      }
    }).toBe(true);
    const ws = socket = new WebSocket(address);
    await new Promise<void>((resolve, reject) => { ws.addEventListener("open", () => resolve(), { once: true }); ws.addEventListener("error", reject, { once: true }); });
    let index = 0;
    const send = (method: string, params: object = {}, sessionId?: string) => new Promise<Record<string, any>>((resolve, reject) => {
      const id = ++index;
      const handler = (event: MessageEvent) => {
        const message = JSON.parse(event.data);
        if (message.id !== id) return;
        ws.removeEventListener("message", handler);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`)); else resolve(message.result);
      };
      ws.addEventListener("message", handler);
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const { targetInfos } = await send("Target.getTargets");
    const target = targetInfos.find((entry: { type: string; url: string }) => entry.type === "page" && entry.url === "about:blank").targetId;
    const { sessionId } = await send("Target.attachToTarget", { targetId: target, flatten: true });
    await send("Page.enable", {}, sessionId);
    const evaluate = async (expression: string) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
      return result.value;
    };
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      localStorage.setItem('kupua-allow-editing', 'true');
      window.tabVisibility = [];
      document.addEventListener('visibilitychange', () => window.tabVisibility.push(document.visibilityState));
      window.probeClick = name => {
        const button = [...document.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === name);
        if (!button) throw Error('Missing button: ' + name);
        button.click();
      };
    ` }, sessionId);
    const { targetId: other } = await send("Target.createTarget", { url: "about:blank", background: true });
    const app = `${origin}/__readback?density=grid`;
    const imageId = "local-0";
    const selector = `[data-detail-image-id="${imageId}"]`;
    const original = "Original local-0", outside = "Description changed while away", draft = "An unsaved local description";
    const request = async (path: string, method = "GET", data?: object) => {
      const response = await fetch(origin + path, { method, ...(data && { body: JSON.stringify(data), headers: { "content-type": "application/json" } }) });
      expect(response.ok, `${method} ${path}`).toBe(true);
      return response;
    };
    const active = () => evaluate("document.visibilityState");
    const windowState = () => evaluate(`(() => {
      const detail = document.querySelector(${JSON.stringify(selector)});
      const input = detail?.querySelector('textarea');
      return { original: detail?.textContent.includes(${JSON.stringify(original)}) ?? false,
        updated: detail?.textContent.includes(${JSON.stringify(outside)}) ?? false,
        deny: Boolean(detail?.querySelector('[aria-label="Delete Deny syndication lease"]')) || (detail?.textContent.includes('Deny syndication') ?? false),
        draft: input?.value ?? null, focused: Boolean(input && document.activeElement === input) };
    })()`);
    for (const withDraft of [false, true]) {
      await request("/__upload-control", "POST", { reset: true, editing: true });
      await request("/__readback-control", "POST", { action: "reset", total: 10 });
      await send("Target.activateTarget", { targetId: target });
      await send("Page.navigate", { url: app }, sessionId);
      await expect.poll(() => evaluate(`Boolean(document.querySelector('[data-grid-cell][data-cell-id="${imageId}"]'))`)).toBe(true);
      await evaluate(`document.querySelector('[data-grid-cell][data-cell-id="${imageId}"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
      await expect.poll(windowState).toMatchObject({ original: true, deny: false });
      if (withDraft) {
        await evaluate("window.probeClick('Edit Description')");
        await expect.poll(() => evaluate(`Boolean(document.querySelector('${selector} textarea'))`)).toBe(true);
        await evaluate(`(() => { const input = document.querySelector('${selector} textarea'); input.focus(); input.select(); })()`);
        await send("Input.insertText", { text: draft }, sessionId);
        await expect.poll(windowState).toMatchObject({ draft, focused: true });
      }
      expect(await active()).toBe("visible");
      await evaluate("window.tabVisibility.length = 0; performance.clearResourceTimings()");
      await send("Target.activateTarget", { targetId: other });
      await expect.poll(active).toBe("hidden");
      await request(`/grid-metadata/metadata/${imageId}/metadata`, "PUT", { data: { description: outside } });
      await request("/grid-leases/leases", "POST", { mediaId: imageId, access: "deny-syndication" });
      const { data } = await (await request(`/api/images/${imageId}`)).json();
      expect(data.metadata.description).toBe(outside);
      expect(data.leases.data.leases).toEqual([expect.objectContaining({ access: "deny-syndication" })]);
      await send("Target.activateTarget", { targetId: target });
      await expect.poll(active).toBe("visible");
      expect(await evaluate("window.tabVisibility")).toEqual(["hidden", "visible"]);
      // Bounded observation of automatic refresh, not a readiness delay.
      await new Promise(resolve => setTimeout(resolve, 1_200));
      const shown = await windowState();
      expect(shown).toMatchObject({ updated: false, deny: false, ...(withDraft ? { draft, focused: true } : { original: true }) });
      if (withDraft) {
        await evaluate("window.probeClick('Cancel Description')");
        await expect.poll(windowState).toMatchObject({ original: true, draft: null });
      }
      const paths = await evaluate("performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname).filter(path => path.startsWith('/api/images/'))");
      expect(paths).not.toContain(`/api/images/${imageId}`);
      expect(paths).not.toContain("/api/images/mget");
      console.log("TAB_RETURN_EVIDENCE", JSON.stringify({ withDraft, visibility: await evaluate("window.tabVisibility"), paths, shown,
        authoritative: { description: outside, leases: ["deny-syndication"] } }));
    }
  } finally {
    socket?.close();
    if (chrome.pid && chrome.exitCode === null) chrome.kill();
    await fixture.close();
    await exited;
  }
});
