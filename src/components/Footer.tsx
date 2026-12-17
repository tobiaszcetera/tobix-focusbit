import type { FocusBitTranslations } from '../i18n';

interface FooterProps {
  t: FocusBitTranslations;
}

export function Footer({ t }: FooterProps) {
  return (
    <footer className="mt-auto border-t-2 border-[#2A3548] bg-[#0D1117]/95 py-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 px-3 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-pixel text-xs tracking-wider text-[#E6EDF3]">
            <svg
              viewBox="0 0 16 16"
              shapeRendering="crispEdges"
              className="h-4 w-4 shrink-0"
              aria-hidden="true"
            >
              <rect width="16" height="16" fill="#0D1117" />
              <rect x="6" y="1" width="4" height="1" fill="#FBBF24" />
              <rect x="7" y="2" width="2" height="1" fill="#FBBF24" />
              <rect x="5" y="3" width="6" height="1" fill="#22D3EE" />
              <rect x="3" y="4" width="2" height="1" fill="#22D3EE" />
              <rect x="11" y="4" width="2" height="1" fill="#22D3EE" />
              <rect x="2" y="5" width="1" height="8" fill="#22D3EE" />
              <rect x="13" y="5" width="1" height="8" fill="#22D3EE" />
              <rect x="3" y="13" width="2" height="1" fill="#22D3EE" />
              <rect x="11" y="13" width="2" height="1" fill="#22D3EE" />
              <rect x="5" y="14" width="6" height="1" fill="#22D3EE" />
              <rect x="7" y="5" width="2" height="3" fill="#34D399" />
              <rect x="9" y="8" width="3" height="2" fill="#34D399" />
              <rect x="7" y="8" width="2" height="2" fill="#FBBF24" />
            </svg>
            <span>{t.header.brand}</span>
            <span className="text-[#3B4B66]">·</span>
            <span className="font-mono text-[11px] text-[#8B98AD]">focusbit.tobix.app</span>
          </div>
          <p className="mt-1.5 text-xs text-[#8B98AD]">
            © {new Date().getFullYear()} {t.footer.tobixApp} · {t.footer.tagline}
          </p>
        </div>

        <nav aria-label="Footer links" className="flex flex-wrap items-center gap-3 sm:gap-4">
          <a
            href="https://tobix.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 border-2 border-[#2A3548] bg-[#141923] px-2.5 py-1.5 font-pixel text-[11px] text-[#22D3EE] transition-colors hover:border-[#22D3EE] hover:bg-[#1A2230]"
          >
            <span>{t.footer.tobixApp}</span>
            <span aria-hidden="true">↗</span>
          </a>
          <a
            href="https://tobix.app/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="px-1.5 py-1 font-mono text-xs text-[#9BA8BC] underline decoration-[#3B4B66] underline-offset-4 transition-colors hover:text-[#22D3EE] hover:decoration-[#22D3EE]"
          >
            {t.footer.privacy}
          </a>
          <a
            href="https://tobix.app/cookies"
            target="_blank"
            rel="noopener noreferrer"
            className="px-1.5 py-1 font-mono text-xs text-[#9BA8BC] underline decoration-[#3B4B66] underline-offset-4 transition-colors hover:text-[#22D3EE] hover:decoration-[#22D3EE]"
          >
            {t.footer.cookies}
          </a>
        </nav>
      </div>
    </footer>
  );
}
