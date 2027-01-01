import { ALT_CLICK } from "@/lib/keyboard-shortcuts";
import { DEFAULT_SEARCH } from "@/lib/home-defaults";
import { pushNavigate } from "@/lib/orchestration/search";
import { Link, useNavigate } from "@tanstack/react-router";

export interface ValueLinkProps {
  cqlKey: string;
  value: string;
  label?: string;
  suffix?: string;
  onSearch: (cqlKey: string, value: string, e: React.MouseEvent) => void;
  className?: string;
}

const valueLinkUnderline = "underline decoration-[#999] underline-offset-2 group-hover/value-link:decoration-grid-accent";
const graphemeSegmenter = new Intl.Segmenter();

export function ValueLink({ cqlKey, value, label, suffix, onSearch, className }: ValueLinkProps) {
  const display = label ?? value;
  const visibleLabel = cqlKey === "uploader" ? display.replace(/@.+/, "") : display;
  const endingIndex = suffix ? graphemeSegmenter.segment(visibleLabel).containing(visibleLabel.length - 1)?.index ?? visibleLabel.length : visibleLabel.length;
  return (
    <button
      type="button"
      className={`group/value-link max-w-full wrap-anywhere select-text text-grid-text hover:text-grid-accent cursor-pointer bg-transparent border-none p-0 font-inherit text-left ${className ?? ""}`}
      onClick={(e) => onSearch(cqlKey, value, e)}
      data-cql-key={cqlKey}
      data-cql-value={value}
      aria-label={visibleLabel !== display ? display : undefined}
      title={`${display}\nShift+click to add, ${ALT_CLICK} to exclude`}
    >
      <span className={valueLinkUnderline}>{visibleLabel.slice(0, endingIndex)}</span>
      {suffix && <span className="whitespace-nowrap">
        <span className={valueLinkUnderline}>{visibleLabel.slice(endingIndex)}</span>
        <span aria-hidden="true">{suffix}</span>
      </span>}
    </button>
  );
}

export function ImageReferenceLinks({ ids, compact = false }: { ids: readonly string[]; compact?: boolean }) {
  const navigate = useNavigate();
  return <span className={compact ? "min-w-0 truncate" : "wrap-anywhere"}>{ids.map((id, index) => <span key={id}>
    {index > 0 && ", "}
    <Link to="/search" search={{ ...DEFAULT_SEARCH, image: id }} title={`Open image ${id}`}
      className="underline decoration-[#999] underline-offset-2 hover:text-grid-accent"
      onClick={(event: React.MouseEvent<HTMLAnchorElement>) => {
        event.stopPropagation();
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        pushNavigate(navigate, { to: "/search", search: { ...DEFAULT_SEARCH, image: id },
          state: { _detailEntryImageId: id, _restoreDetailOriginFocus: true } });
      }}>{id}</Link>
  </span>)}</span>;
}