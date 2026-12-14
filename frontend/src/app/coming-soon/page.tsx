import type { Metadata } from 'next';
import DebitinfoLogo from '@/components/DebitinfoLogo';

export const metadata: Metadata = {
  title: 'Debitinfo.GE — მზადების პროცესშია',
  description: 'Debitinfo.ge მზადების პროცესშია და მალე გაეშვება.',
};

export default function ComingSoonPage() {
  return (
    <div className="relative min-h-screen flex flex-col justify-between bg-gradient-to-b from-surface-card via-surface-bg to-surface-bg text-text-primary antialiased overflow-hidden selection:bg-primary selection:text-white">
      {/* Subtle brand dot grid and ambient glow */}
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(#0D45FC 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />
      <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-[#0D45FC]/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 right-1/4 w-[420px] h-[320px] rounded-full bg-[#0DFCC4]/15 blur-3xl pointer-events-none" />

      <div className="h-8" />

      <main className="relative z-10 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-xl bg-surface-card/95 backdrop-blur-sm rounded-3xl border border-border-subtle shadow-xl brand-glow px-7 py-12 sm:px-12 sm:py-14 text-center space-y-7">
          <div className="flex justify-center">
            <DebitinfoLogo size="lg" />
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EFF4FF] border border-[#DCE6FF] text-[#0032C6] text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-accent-mint animate-pulse" />
            <span>Coming Soon • მალე ჩაეშვება</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-2xl sm:text-4xl font-bold text-text-primary tracking-tight leading-snug">
              საიტი <span className="text-primary-container">მზადების პროცესშია</span>
            </h1>
            <p className="text-sm sm:text-base text-text-muted leading-relaxed max-w-md mx-auto">
              მიმდინარეობს პლატფორმის გამართვა. სრული ფუნქციონალი მალე გახდება ხელმისაწვდომი.
            </p>
          </div>

          <div className="pt-2">
            <a
              href="mailto:info@debitinfo.ge"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface-bg hover:bg-[#EFF4FF] border border-border-subtle hover:border-[#BAC3FF] text-sm font-semibold text-text-primary hover:text-primary-container transition-all"
            >
              <span className="material-symbols-outlined text-[18px] text-primary-container">
                mail
              </span>
              <span>info@debitinfo.ge</span>
            </a>
          </div>
        </div>
      </main>

      <footer className="relative z-10 py-6 px-4 text-center text-xs text-text-muted">
        © 2026 Debitinfo.GE — ყველა უფლება დაცულია.
      </footer>
    </div>
  );
}
