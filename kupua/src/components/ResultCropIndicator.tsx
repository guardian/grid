export function ResultCropIndicator() {
  return <span className="shrink-0 text-grid-text-dim" role="img" title="This image has crops">
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 2v16h16M2 6h16v16" />
    </svg>
  </span>;
}