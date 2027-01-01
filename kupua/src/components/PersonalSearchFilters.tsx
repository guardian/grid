import { useEffect, useId, useRef, useState } from "react";
import { PERSONAL_FILTERS, type PersonalFilter } from "@/lib/personal-search-filters";

export interface PersonalSearchFilterProps {
  active: ReadonlySet<PersonalFilter>;
  onToggle: (filter: PersonalFilter, checked: boolean) => void;
  pending?: boolean;
}

const options = Object.keys(PERSONAL_FILTERS) as PersonalFilter[];

export function PersonalSearchFilters({ active, onToggle, pending, inSheet }: PersonalSearchFilterProps & { inSheet: boolean }) {
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionsId = useId();
  const moreActive = options.some(filter => filter !== "uploads" && active.has(filter));
  useEffect(() => {
    if (!open || inSheet) return;
    const closeOutside = (event: PointerEvent) => {
      if (group.current && !event.composedPath().includes(group.current)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [inSheet, open]);

  const checkbox = (filter: PersonalFilter) => (
    <label key={filter} title={!inSheet && filter === "uploads" ? PERSONAL_FILTERS[filter].label : undefined} className={`flex items-center gap-1.5 ${pending ? "" : "cursor-pointer"} select-none text-sm text-grid-text-muted ${inSheet ? "gap-3" : filter === "uploads" ? "whitespace-nowrap" : "whitespace-nowrap px-3 py-1 hover:bg-grid-hover/50"}`}>
      <input type="checkbox" aria-label={PERSONAL_FILTERS[filter].label} disabled={pending}
        checked={active.has(filter)} onChange={event => onToggle(filter, event.currentTarget.checked)}
        className={`rounded border-grid-border bg-grid-bg text-grid-accent focus:ring-grid-accent focus:ring-offset-0 ${inSheet ? "w-5 h-5" : "w-3.5 h-3.5"}`} />
      {!inSheet && filter === "uploads" && <span className="lg:hidden">My</span>}
      <span className={!inSheet && filter === "uploads" ? "hidden lg:inline" : undefined}>{PERSONAL_FILTERS[filter].label}</span>
    </label>
  );

  return (
    <div ref={group} className={`results-personal relative shrink-0 ${pending ? "opacity-50" : ""}`} onKeyDown={event => {
      if (event.key !== "Escape" || !open) return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }}>
      <div className="flex items-center gap-0.5">
        {checkbox("uploads")}
        <button ref={trigger} type="button" aria-label="More personal filters" aria-expanded={open} aria-controls={open ? optionsId : undefined}
          disabled={pending} title={moreActive ? "More personal filters (active)" : "More personal filters"}
          onClick={() => setOpen(!open)}
          className={`relative grid place-items-center text-grid-text-muted enabled:hover:text-grid-text-bright enabled:cursor-pointer ${inSheet ? "w-11 h-9" : "w-7 h-7"}`}>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" /></svg>
          {moreActive && <span role="status" aria-label="Additional personal filters active" className="absolute right-0 top-0 w-2 h-2 rounded-full bg-grid-accent" />}
        </button>
      </div>
      {open && (
        <div id={optionsId} role="group" aria-label="Personal filters" className={inSheet
          ? "mt-2 flex flex-col gap-4 border-l border-grid-separator pl-3 py-1"
          : "absolute right-0 top-full z-[53] mt-1 popup-menu flex flex-col rounded-md"}>
          {options.filter(filter => filter !== "uploads").map(checkbox)}
        </div>
      )}
    </div>
  );
}