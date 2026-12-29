/**
 * Reads the one image the results panel shows again when the user comes back to the tab: the single selected
 * image, or with no selection the focused one. Renders nothing.
 */

import { useImageRecheck } from "@/hooks/useImageRecheck";
import { isGridSessionInvalidated } from "@/lib/grid-api-instance";
import { getImageAvailability } from "@/lib/image-read-freshness";
import { usePanelStore } from "@/stores/panel-store";
import { useSearchStore } from "@/stores/search-store";
import { useSelectionStore } from "@/stores/selection-store";
import { useEffectiveFocusMode } from "@/stores/ui-prefs-store";

export function PanelImageRecheck() {
  const panelShown = usePanelStore(state => state.config.right.visible);
  const selectedCount = useSelectionStore(state => state.selectedIds.size);
  const selectedId = useSelectionStore(state => state.selectedIds.size === 1 ? state.selectedIds.values().next().value! : null);
  const focusedId = useSearchStore(state => state.focusedImageId);
  const phantom = useEffectiveFocusMode() === "phantom";
  const imageId = !panelShown ? null : selectedCount ? selectedId : phantom ? null : focusedId;

  useImageRecheck({
    imageId,
    image: null,
    fullUrlOf: () => undefined,
    whenSettled: false,
    onReturn: true,
    canRead: () => {
      if (!imageId || import.meta.env.VITE_USE_MEDIA_API !== "true" || isGridSessionInvalidated() || getImageAvailability(imageId)) return false;
      const { imagePositions, bufferOffset, results } = useSearchStore.getState();
      const position = imagePositions.get(imageId);
      const shown = (position === undefined ? undefined : results[position - bufferOffset])
        ?? (selectedId ? useSelectionStore.getState().metadataCache.get(selectedId) : undefined);
      return !!shown && !shown.__availability;
    },
  });
  return null;
}
