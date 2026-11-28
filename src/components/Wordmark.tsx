/** BillFlow wordmark: Instrument Serif with an italic "Flow" and a voice-wave mark. */
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const text = size === 'lg' ? 'text-[3.25rem]' : 'text-[1.85rem]';
  const mark = size === 'lg' ? 34 : 22;
  return (
    <span className={`inline-flex items-center gap-2 font-serif leading-none text-ink ${text}`}>
      <svg width={mark} height={mark} viewBox="0 0 24 24" aria-hidden className="text-emerald">
        <rect x="2" y="9" width="3" height="6" rx="1.5" fill="currentColor" />
        <rect x="7" y="5" width="3" height="14" rx="1.5" fill="currentColor" />
        <rect x="12" y="2" width="3" height="20" rx="1.5" fill="currentColor" />
        <rect x="17" y="7" width="3" height="10" rx="1.5" fill="currentColor" />
      </svg>
      <span>
        Bill<span className="italic text-emerald">Flow</span>
      </span>
    </span>
  );
}
