import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startGridUploadFixture } from "../../../e2e/shared/grid-mutation-plugin";

// Stock Chrome, not a Playwright-managed Chrome page: no focus emulation.
test("separate tab and window returns: draft, minimize and expired-session observations", async ({}, info) => {
  test.setTimeout(300_000);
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
    await send("Network.enable", {}, sessionId);
    const network: { method: string; path: string; time: number }[] = [];
    const pending = new Map<string, string>();
    ws.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.sessionId !== sessionId) return;
      if (message.method === "Network.responseReceived" && message.params.response.status >= 400) {
        console.log("PROBE_HTTP_ERROR", JSON.stringify({ path: new URL(message.params.response.url).pathname, status: message.params.response.status }));
      }
      if (message.method === "Network.loadingFailed") {
        const url = pending.get(message.params.requestId);
        console.log("PROBE_NETWORK_ERROR", JSON.stringify({ path: url && new URL(url).pathname, error: message.params.errorText, canceled: message.params.canceled }));
      }
      if (message.method !== "Network.requestWillBeSent") return;
      pending.set(message.params.requestId, message.params.request.url);
      const url = new URL(message.params.request.url);
      if (url.origin === origin && (url.pathname.startsWith("/api/images") || url.pathname === "/grid-auth/session")) {
        network.push({ method: message.params.request.method, path: url.pathname, time: message.params.timestamp });
      }
    });
    const evaluate = async (expression: string) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
      return result.value;
    };
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      localStorage.setItem('kupua-allow-editing', 'true');
      window.tabVisibility = [];
      window.tabEvents = [];
      const record = type => window.tabEvents.push({ type, visibility: document.visibilityState, hasFocus: document.hasFocus(), time: Date.now() });
      document.addEventListener('visibilitychange', () => { window.tabVisibility.push(document.visibilityState); record('visibilitychange'); });
      window.addEventListener('focus', () => record('focus'));
      window.addEventListener('blur', () => record('blur'));
      window.probeClicks = [];
      document.addEventListener('click', event => window.probeClicks.push({
        id: event.target.closest('[data-grid-cell]')?.getAttribute('data-cell-id'),
        trusted: event.isTrusted, focused: document.hasFocus(), time: Date.now()
      }), true);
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
    const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const byId = (requests: typeof network) => requests.filter(item => item.method === "GET" && item.path === `/api/images/${imageId}`);
    const mget = (requests: typeof network) => requests.filter(item => item.path === "/api/images/mget");
    const session = (requests: typeof network) => requests.filter(item => item.path === "/grid-auth/session");
    const notice = () => evaluate("Boolean(document.querySelector('[data-testid=session-notice]'))");
    const events = () => evaluate("window.tabEvents");
    const clearEvents = () => evaluate("window.tabVisibility.length = 0; window.tabEvents.length = 0");
    const awaySeconds = async () => {
      const changes = (await events()).filter((event: { type: string }) => event.type === "visibilitychange");
      expect(changes.map((event: { visibility: string }) => event.visibility)).toEqual(["hidden", "visible"]);
      return (changes[1].time - changes[0].time) / 1000;
    };
    const leave = async () => {
      await clearEvents();
      await send("Target.activateTarget", { targetId: other });
      await expect.poll(active).toBe("hidden");
    };
    const comeBack = async (ms: number) => {
      await pause(ms);
      const start = network.length;
      await send("Target.activateTarget", { targetId: target });
      await expect.poll(active).toBe("visible");
      return { start, seconds: await awaySeconds() };
    };
    const expectOneRead = async (start: number) => {
      await expect.poll(() => byId(network.slice(start)).length).toBe(1);
      await pause(1_200);
      const requests = network.slice(start);
      expect(byId(requests)).toHaveLength(1);
      expect(mget(requests)).toHaveLength(0);
      return requests;
    };
    for (const { withDraft, expiredSession } of [
      { withDraft: false, expiredSession: false },
      { withDraft: true, expiredSession: false },
      { withDraft: false, expiredSession: true },
    ]) {
      await request("/__upload-control", "POST", { reset: true, editing: true });
      await request("/__readback-control", "POST", { action: "reset", total: 10 });
      await send("Target.activateTarget", { targetId: target });
      const start = network.length;
      await send("Page.navigate", { url: app }, sessionId);
      await expect.poll(() => evaluate(`Boolean(document.querySelector('[data-grid-cell][data-cell-id="${imageId}"]'))`)).toBe(true);
      const detailStart = network.length;
      await evaluate(`document.querySelector('[data-grid-cell][data-cell-id="${imageId}"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
      await expect.poll(windowState).toMatchObject({ original: true, deny: false });
      await expect.poll(async () => ({
        requested: network.slice(detailStart).some(item => item.method === "GET" && item.path === `/api/images/${imageId}`),
        published: await evaluate(`(async () => {
          const { useSearchStore } = await import('/src/stores/search-store.ts');
          return useSearchStore.getState().results.find(image => image?.id === ${JSON.stringify(imageId)})?.originalMetadata?.title;
        })()`),
      })).toEqual({ requested: true, published: "Original camera local-0" });
      if (withDraft) {
        await evaluate("window.probeClick('Edit Description')");
        await expect.poll(() => evaluate(`Boolean(document.querySelector('${selector} textarea'))`)).toBe(true);
        await evaluate(`(() => { const input = document.querySelector('${selector} textarea'); input.focus(); input.select(); })()`);
        await send("Input.insertText", { text: draft }, sessionId);
        await expect.poll(windowState).toMatchObject({ draft, focused: true });
      }
      expect(await active()).toBe("visible");
      const initialRequests = network.slice(start);
      await leave();
      await request(`/grid-metadata/metadata/${imageId}/metadata`, "PUT", { data: { description: outside } });
      await request("/grid-leases/leases", "POST", { mediaId: imageId, access: "deny-syndication" });
      if (expiredSession) {
        await request("/__upload-control", "POST", { sessionRefused: true });
        expect((await fetch(`${origin}/grid-auth/session`)).status).toBe(419);
      }
      const imageResponse = await request(`/api/images/${imageId}`);
      const { data } = await imageResponse.json();
      expect(data.metadata.description).toBe(outside);
      expect(data.leases.data.leases).toEqual([expect.objectContaining({ access: "deny-syndication" })]);
      const { start: returnStart, seconds } = await comeBack(10_700);
      expect(seconds).toBeGreaterThanOrEqual(10.5);
      if (expiredSession) await pause(10_000);
      else if (withDraft) await pause(2_000);
      else await expectOneRead(returnStart);
      const shown = await windowState();
      const returnRequests = network.slice(returnStart);
      const sessionNotice = await notice();
      console.log("TAB_RETURN_EVIDENCE", JSON.stringify({ withDraft, expiredSession, visibility: await evaluate("window.tabVisibility"),
        events: await events(), secondsAway: seconds, initialRequests, returnRequests, shown, notice: sessionNotice,
        imageStatusWhileSessionRefused: expiredSession ? imageResponse.status : undefined,
        authoritative: { description: outside, leases: ["deny-syndication"] } }));
      expect(mget(returnRequests)).toHaveLength(0);
      if (withDraft) {
        expect(byId(returnRequests)).toHaveLength(0);
        expect(shown).toMatchObject({ updated: false, deny: false, draft, focused: true });
        const cancelStart = network.length;
        await evaluate("window.probeClick('Cancel Description')");
        const requests = await expectOneRead(cancelStart);
        await expect.poll(windowState).toMatchObject({ updated: true, deny: true, draft: null });
        console.log("DRAFT_CANCEL_EVIDENCE", JSON.stringify({ requests, shown: await windowState(), notice: await notice() }));
      } else {
        expect(byId(returnRequests)).toHaveLength(1);
        expect(shown).toMatchObject({ updated: true, deny: true });
      }
      if (!withDraft && !expiredSession) {
        await leave();
        const flick = await comeBack(2_000);
        await pause(1_500);
        const flickRequests = network.slice(flick.start);
        console.log("QUICK_FLICK_EVIDENCE", JSON.stringify({ secondsAway: flick.seconds, events: await events(),
          requests: flickRequests, shown: await windowState(), notice: await notice() }));
        expect(flick.seconds).toBeLessThan(10);
        expect(byId(flickRequests)).toHaveLength(0);
        expect(mget(flickRequests)).toHaveLength(0);

        const { windowId } = await send("Browser.getWindowForTarget", { targetId: target });
        await clearEvents();
        const before = await evaluate("({ visibility: document.visibilityState, hasFocus: document.hasFocus() })");
        let minimizeStart = network.length;
        try {
          await send("Browser.setWindowBounds", { windowId, bounds: { windowState: "minimized" } });
          await expect.poll(active).toBe("hidden");
          await pause(10_700);
        } finally {
          minimizeStart = network.length;
          await send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
        }
        await expect.poll(active).toBe("visible");
        const minimizeSeconds = await awaySeconds();
        expect(minimizeSeconds).toBeGreaterThanOrEqual(10.5);
        const requests = await expectOneRead(minimizeStart);
        console.log("MINIMIZE_RETURN_EVIDENCE", JSON.stringify({ before, events: await events(), secondsAway: minimizeSeconds,
          after: await evaluate("({ visibility: document.visibilityState, hasFocus: document.hasFocus() })"),
          requests, shown: await windowState(), notice: await notice() }));
      }
      if (expiredSession) {
        expect(byId(returnRequests)).toHaveLength(1);
        expect(session(returnRequests)).toHaveLength(0);
        expect(sessionNotice).toBe(false);
        // Model a previously failed silent renewal to avoid contacting a sign-in host in this local probe.
        const refusedAt = network.length;
        const status = await evaluate(`(async () => {
          localStorage.setItem('kupua-silent-reauth-failed', String(Date.now()));
          return (await fetch('/grid-auth/session', { credentials: 'include' })).status;
        })()`);
        expect(status).toBe(419);
        await expect.poll(() => evaluate("Boolean(document.querySelector('[data-testid=session-notice]'))")).toBe(true);
        const refusalRequests = network.slice(refusedAt);
        await leave();
        const known = await comeBack(10_700);
        expect(known.seconds).toBeGreaterThanOrEqual(10.5);
        await expect.poll(() => session(network.slice(known.start)).length).toBe(1);
        await pause(1_200);
        const requests = network.slice(known.start);
        const knownNotice = await notice();
        console.log("KNOWN_SESSION_LOSS_EVIDENCE", JSON.stringify({ secondsAway: known.seconds, events: await events(),
          refusalRequests, requests, notice: knownNotice, shown: await windowState() }));
        expect(knownNotice).toBe(true);
        expect(session(requests)).toHaveLength(1);
        expect(byId(requests)).toHaveLength(0);
        expect(mget(requests)).toHaveLength(0);

        await leave();
        await request("/__upload-control", "POST", { sessionRefused: false });
        const recovered = await comeBack(10_700);
        expect(recovered.seconds).toBeGreaterThanOrEqual(10.5);
        const recoveryRequests = await expectOneRead(recovered.start);
        const recoveredNotice = await notice();
        console.log("SESSION_RECOVERY_EVIDENCE", JSON.stringify({ secondsAway: recovered.seconds, events: await events(),
          requests: recoveryRequests, notice: recoveredNotice, shown: await windowState() }));
        expect(session(recoveryRequests)).toHaveLength(1);
        expect(recoveredNotice).toBe(false);
      }
    }

    const { targetId: otherWindow } = await send("Target.createTarget", { url: "about:blank", newWindow: true });
    const { windowId: appWindowId } = await send("Browser.getWindowForTarget", { targetId: target });
    const { windowId: otherWindowId } = await send("Browser.getWindowForTarget", { targetId: otherWindow });
    expect(otherWindowId).not.toBe(appWindowId);
    await send("Target.activateTarget", { targetId: target });
    const screen = await evaluate("({ width: screen.availWidth, height: screen.availHeight })");
    const width = Math.floor((screen.width - 80) / 2);
    const height = Math.min(800, screen.height - 100);
    expect(width).toBeGreaterThanOrEqual(500);
    expect(height).toBeGreaterThanOrEqual(500);
    const appBounds = { left: 20, top: 50, width, height };
    const sideBounds = { left: 40 + width, top: 50, width, height };
    const coverBounds = { left: 10, top: 40, width: width + 20, height: height + 20 };
    const setBounds = (windowId: number, bounds: object) => send("Browser.setWindowBounds", { windowId, bounds });
    const focusState = () => evaluate("({ visibility: document.visibilityState, focused: document.hasFocus() })");
    const observe = async (ms: number) => {
      const start = Date.now();
      const samples = [];
      do {
        samples.push({ time: Date.now(), ...await focusState() });
        await pause(Math.min(500, Math.max(1, ms - (Date.now() - start))));
      } while (Date.now() - start < ms);
      samples.push({ time: Date.now(), ...await focusState() });
      return samples;
    };
    const selected = () => evaluate(`(() => {
      const input = document.querySelector(${JSON.stringify(selector)} + ' textarea');
      return input && { start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection };
    })()`);
    // Uncovering without focusing remained "hidden" in Chrome here, so that transition is not observable.
    for (const kind of ["side", "quick", "cover", "draft"] as const) {
      await request("/__upload-control", "POST", { reset: true, editing: true });
      await request("/__readback-control", "POST", { action: "reset", total: 10 });
      await setBounds(appWindowId, appBounds);
      await setBounds(otherWindowId, sideBounds);
      await send("Target.activateTarget", { targetId: target });
      await expect.poll(focusState).toEqual({ visibility: "visible", focused: true });
      await send("Page.navigate", { url: app }, sessionId);
      await expect.poll(() => evaluate(`Boolean(document.querySelector('[data-grid-cell][data-cell-id="${imageId}"]'))`)).toBe(true);
      const detailStart = network.length;
      await evaluate(`document.querySelector('[data-grid-cell][data-cell-id="${imageId}"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
      await expect.poll(windowState).toMatchObject({ original: true, deny: false });
      await expect.poll(() => byId(network.slice(detailStart)).length).toBe(1);
      if (kind === "draft") {
        await evaluate("window.probeClick('Edit Description')");
        await expect.poll(() => evaluate(`Boolean(document.querySelector('${selector} textarea'))`)).toBe(true);
        await evaluate(`(() => { const input = document.querySelector('${selector} textarea'); input.focus(); input.select(); })()`);
        await send("Input.insertText", { text: draft }, sessionId);
        await evaluate(`document.querySelector('${selector} textarea').setSelectionRange(3, 11, 'forward')`);
        await expect.poll(windowState).toMatchObject({ draft, focused: true });
        expect(await selected()).toEqual({ start: 3, end: 11, direction: "forward" });
      }
      await clearEvents();
      const awayStart = network.length;
      const awayAt = Date.now();
      if (kind === "cover") await setBounds(otherWindowId, coverBounds);
      await send("Target.activateTarget", { targetId: otherWindow });
      await expect.poll(async () => !(await focusState()).focused).toBe(true);
      const actualAppBounds = (await send("Browser.getWindowBounds", { windowId: appWindowId })).bounds;
      const actualOtherBounds = (await send("Browser.getWindowBounds", { windowId: otherWindowId })).bounds;
      if (kind === "cover") {
        expect(actualOtherBounds.left).toBeLessThanOrEqual(actualAppBounds.left);
        expect(actualOtherBounds.top).toBeLessThanOrEqual(actualAppBounds.top);
        expect(actualOtherBounds.left + actualOtherBounds.width).toBeGreaterThanOrEqual(actualAppBounds.left + actualAppBounds.width);
        expect(actualOtherBounds.top + actualOtherBounds.height).toBeGreaterThanOrEqual(actualAppBounds.top + actualAppBounds.height);
      } else {
        expect(actualOtherBounds.left).toBeGreaterThanOrEqual(actualAppBounds.left + actualAppBounds.width);
      }
      await request(`/grid-metadata/metadata/${imageId}/metadata`, "PUT", { data: { description: outside } });
      await request("/grid-leases/leases", "POST", { mediaId: imageId, access: "deny-syndication" });
      const samples = await observe(kind === "quick" ? 2_000 : 10_700);
      const beforeReturnRequests = network.slice(awayStart);
      const returnStart = network.length;
      await send("Target.activateTarget", { targetId: target });
      await expect.poll(focusState).toEqual({ visibility: "visible", focused: true });
      const secondsAway = (Date.now() - awayAt) / 1000;
      if (kind === "quick" || kind === "draft") await pause(2_000);
      else await expectOneRead(returnStart);
      const requests = network.slice(returnStart);
      const shown = await windowState();
      const eventLog = await events();
      const selection = kind === "draft" ? await selected() : null;
      console.log("WINDOW_RETURN_EVIDENCE", JSON.stringify({ kind, secondsAway, samples, events: eventLog,
        appBounds: actualAppBounds, otherBounds: actualOtherBounds, beforeReturnRequests, requests, shown, selection }));
      if (kind === "side" || kind === "quick" || kind === "draft") {
        expect(samples.every(sample => sample.visibility === "visible" && !sample.focused)).toBe(true);
        expect(eventLog.filter((event: { type: string }) => event.type === "visibilitychange")).toEqual([]);
        expect(eventLog.filter((event: { type: string }) => event.type === "blur").length).toBeGreaterThanOrEqual(1);
        expect(eventLog.filter((event: { type: string }) => event.type === "focus").length).toBeGreaterThanOrEqual(1);
      }
      expect(byId(beforeReturnRequests)).toHaveLength(0);
      expect(mget(requests)).toHaveLength(0);
      if (kind === "quick") {
        expect(secondsAway).toBeLessThan(10);
        expect(byId(requests)).toHaveLength(0);
        expect(shown).toMatchObject({ original: true, updated: false, deny: false });
      } else if (kind === "draft") {
        expect(secondsAway).toBeGreaterThanOrEqual(10.5);
        expect(byId(requests)).toHaveLength(0);
        expect(shown).toMatchObject({ draft, focused: true, updated: false, deny: false });
        expect(selection).toEqual({ start: 3, end: 11, direction: "forward" });
        const cancelStart = network.length;
        await evaluate("window.probeClick('Cancel Description')");
        const cancelRequests = await expectOneRead(cancelStart);
        await expect.poll(windowState).toMatchObject({ updated: true, deny: true, draft: null });
        console.log("WINDOW_DRAFT_CANCEL_EVIDENCE", JSON.stringify({ requests: cancelRequests, shown: await windowState() }));
      } else {
        expect(secondsAway).toBeGreaterThanOrEqual(10.5);
        expect(byId(requests)).toHaveLength(1);
        expect(shown).toMatchObject({ updated: true, deny: true });
      }
    }

    await request("/__upload-control", "POST", { reset: true, editing: true });
    await request("/__readback-control", "POST", { action: "reset", total: 10 });
    await setBounds(appWindowId, appBounds);
    await setBounds(otherWindowId, sideBounds);
    await send("Target.activateTarget", { targetId: target });
    await send("Page.navigate", { url: app }, sessionId);
    await expect.poll(() => evaluate("Boolean(document.querySelector('[data-grid-cell][data-cell-id=\"local-2\"]'))")).toBe(true);
    await evaluate(`(() => {
      const show = document.querySelector('button[aria-label="Show Details panel"]');
      if (show) show.click();
    })()`);
    const cellPoint = (id: string) => evaluate(`(() => {
      const cell = document.querySelector('[data-grid-cell][data-cell-id="${id}"]');
      const bounds = cell.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
      return { x, y, hit: document.elementFromPoint(x, y)?.closest('[data-grid-cell]')?.getAttribute('data-cell-id') };
    })()`);
    const revealCell = async (id: string) => {
      await evaluate(`document.querySelector('[data-grid-cell][data-cell-id="${id}"]').scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })`);
      await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      const point = await cellPoint(id);
      expect(point.hit).toBe(id);
      return point;
    };
    const clickCell = async (id: string, existingPoint?: { x: number; y: number; hit: string }) => {
      const point = existingPoint ?? await revealCell(id);
      expect(point.hit).toBe(id);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y }, sessionId);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 }, sessionId);
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 }, sessionId);
    };
    const panelState = () => evaluate(`(async () => {
      const { useSearchStore } = await import('/src/stores/search-store.ts');
      const { useSelectionStore } = await import('/src/stores/selection-store.ts');
      const panel = document.querySelector('[aria-label^="Resize right panel"]')?.nextElementSibling;
      return { focus: useSearchStore.getState().focusedImageId, selected: [...useSelectionStore.getState().selectedIds],
        original: panel?.textContent.includes('Original local-0') ?? false,
        updated: panel?.textContent.includes(${JSON.stringify(outside)}) ?? false,
        deny: panel?.textContent.includes('Deny syndication') ?? false };
    })()`);
    await send("Target.activateTarget", { targetId: otherWindow });
    await expect.poll(async () => !(await focusState()).focused).toBe(true);
    await clickCell("local-2");
    const clickFocusesWindow = (await focusState()).focused;
    await send("Target.activateTarget", { targetId: target });
    await clickCell("local-0");
    await expect.poll(panelState).toMatchObject({ focus: "local-0", selected: [], original: true });
    const returningPoint = await revealCell("local-1");
    await expect.poll(panelState).toMatchObject({ focus: "local-0", selected: [], original: true });
    await evaluate("window.probeClicks.length = 0");
    await clearEvents();
    const panelAwayStart = network.length;
    await send("Target.activateTarget", { targetId: otherWindow });
    await expect.poll(focusState).toEqual({ visibility: "visible", focused: false });
    await request("/grid-metadata/metadata/local-1/metadata", "PUT", { data: { description: outside } });
    await request("/grid-leases/leases", "POST", { mediaId: "local-1", access: "deny-syndication" });
    const panelSamples = await observe(10_700);
    const panelReturnStart = network.length;
    if (!clickFocusesWindow) await send("Target.activateTarget", { targetId: target });
    await clickCell("local-1", returningPoint);
    await expect.poll(focusState).toEqual({ visibility: "visible", focused: true });
    const clickEvents = await events();
    const blur = clickEvents.find((event: { type: string }) => event.type === "blur");
    const focus = clickEvents.find((event: { type: string }) => event.type === "focus");
    const panelSecondsAway = (focus.time - blur.time) / 1000;
    const imageReads = (items: typeof network) => items.filter(item => item.method === "GET" && /^\/api\/images\/local-\d+$/.test(item.path));
    await expect.poll(() => imageReads(network.slice(panelReturnStart)).map(item => item.path)).toEqual(["/api/images/local-1"]);
    await expect.poll(panelState).toMatchObject({ focus: "local-1", selected: [], updated: true, deny: true });
    await pause(1_200);
    const panelReturnRequests = network.slice(panelReturnStart);
    const panelShown = await panelState();
    const clicks = await evaluate("window.probeClicks");
    console.log("PANEL_CLICK_RETURN_EVIDENCE", JSON.stringify({ secondsAway: panelSecondsAway, clickFocusesWindow,
      activationImmediatelyBeforeClick: !clickFocusesWindow, samples: panelSamples, events: clickEvents,
      clicks, awayRequests: network.slice(panelAwayStart, panelReturnStart), requests: panelReturnRequests, shown: panelShown }));
    expect(panelSecondsAway).toBeGreaterThanOrEqual(10.5);
    expect(panelSamples.every(sample => sample.visibility === "visible" && !sample.focused)).toBe(true);
    expect(clickEvents.filter((event: { type: string }) => event.type === "visibilitychange")).toEqual([]);
    expect(imageReads(network.slice(panelAwayStart, panelReturnStart))).toHaveLength(0);
    expect(imageReads(panelReturnRequests).map(item => item.path)).toEqual(["/api/images/local-1"]);
    expect(mget(panelReturnRequests)).toHaveLength(0);
    expect(clicks).toEqual([expect.objectContaining({ id: "local-1", trusted: true })]);
    const nextStart = network.length;
    await clickCell("local-2");
    await expect.poll(panelState).toMatchObject({ focus: "local-2", selected: [], updated: false });
    await pause(1_200);
    const nextRequests = network.slice(nextStart);
    console.log("PANEL_NEXT_CLICK_EVIDENCE", JSON.stringify({ requests: nextRequests, shown: await panelState(), clicks: await evaluate("window.probeClicks") }));
    expect(imageReads(nextRequests)).toHaveLength(0);
    expect(mget(nextRequests)).toHaveLength(0);
  } finally {
    socket?.close();
    if (chrome.pid && chrome.exitCode === null) chrome.kill();
    await fixture.close();
    await exited;
  }
});
