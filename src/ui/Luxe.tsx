import { Butterfly } from './Butterfly';

/** One corner of the page frame: two fine gold lines that turn inward in a quarter-circle notch, as on the journal artwork. */
function Corner({ pos }: { pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  return (
    <svg className={`corner ${pos}`} width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <rect width="30" height="30" fill="var(--bg)" />
      <g fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="butt">
        <path d="M.5 30V14A13.5 13.5 0 0 0 14 .5H30" />
        <path d="M6.5 30V16.5A10 10 0 0 0 16.5 6.5H30" opacity=".75" />
      </g>
    </svg>
  );
}

/** Thin double gold border with notched corners around the page, plus a butterfly low on the left. Decoration only. */
export function SheetFrame() {
  return (
    <div className="sheet" aria-hidden="true">
      <Corner pos="tl" /><Corner pos="tr" /><Corner pos="bl" /><Corner pos="br" />
      <Butterfly className="bf-sheet" size={86} rotate={-14} swoosh />
    </div>
  );
}

/** A thin swoosh with a small curl, drawn under page titles. */
export function Flourish() {
  return (
    <svg className="flourish" width="260" height="26" viewBox="0 0 260 26" aria-hidden="true" focusable="false">
      <path d="M6 15C40 6 74 5 108 12C132 17 150 20 176 14C200 9 226 8 254 13" fill="none" stroke="currentColor" strokeWidth=".9" strokeLinecap="round" opacity=".85" />
      <path d="M96 11C110 5 126 6 132 12C124 11 112 13 106 19" fill="none" stroke="currentColor" strokeWidth=".7" strokeLinecap="round" opacity=".6" />
    </svg>
  );
}
