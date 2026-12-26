import { expect, it, vi } from "vitest";
import type { Image } from "@/types/image";
import { BY_ID_CONFIRMATION_MAX, readConfirmations } from "./confirmation-read";

const image = (id: string) => ({ id }) as Image;

it("reads small rounds by ID, streaming each result, and larger rounds in one grouped read", async () => {
  const grouped = vi.fn(async (ids: string[]) => ids.map(image));
  const failure = new Error("one read failed");
  const byId = vi.fn(async (id: string) => { if (id === "lost") throw failure; return id === "absent" ? undefined : image(id); });
  const streamed: string[] = [];
  const small = await readConfirmations(["a", "absent", "lost", "b"], AbortSignal.timeout(1000), { grouped, byId },
    { onImages: images => streamed.push(...images.map(item => item.id)) });
  expect(grouped).not.toHaveBeenCalled();
  expect(small).toMatchObject({ byId: true, errors: [failure] });
  expect(small.images.map(item => item.id)).toEqual(["a", "b"]);
  expect(streamed).toEqual(["a", "b"]);

  const ids = Array.from({ length: BY_ID_CONFIRMATION_MAX + 1 }, (_, index) => `id-${index}`);
  const large = await readConfirmations(ids, AbortSignal.timeout(1000), { grouped, byId });
  expect(large).toMatchObject({ byId: false });
  expect(grouped).toHaveBeenCalledExactlyOnceWith(ids, expect.anything());
  expect(byId).toHaveBeenCalledTimes(4);
});
