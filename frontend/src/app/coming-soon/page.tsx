import type { Metadata } from 'next';
import DebitinfoLogo from '@/components/DebitinfoLogo';

export const metadata: Metadata = {
  title: 'Debitinfo.GE — მალე ჩაეშვება | Coming Soon',
  description:
    'Debitinfo.ge — საქართველოს ციფრული პლატფორმა საკრედიტო რისკების შეფასების, კონსიგნაციის უსაფრთხოებისა და დებიტორული დავალიანებების მართვისთვის. პლატფორმა მზადების პროცესშია.',
};

const CORE_PILLARS = [
  {
    icon: 'verified_user',
    accentBg: 'bg-[#EFF4FF] text-[#0D45FC] border-[#DCE6FF]',
    topBorder: 'border-t-[#0D45FC]',
    title: 'კონსიგნაციისა და საკრედიტო რისკების შეფასება',
    description:
      'პარტნიორის ფინანსური სანდოობისა და გადახდისუნარიანობის გადამოწმება გადავადებული გადახდით საქონლის მიწოდებამდე.',
  },
  {
    icon: 'analytics',
    accentBg: 'bg-[#EBF3FF] text-[#0032C6] border-[#D6E2FF]',
    topBorder: 'border-t-[#0032C6]',
    title: 'დებიტორთა რეესტრი და პორტფელის მონიტორინგი',
    description:
      'დებიტორული დავალიანებების გამჭვირვალე აღრიცხვა, გადახდის გრაფიკების კონტროლი და პრევენციული რისკ-ინდიკატორები.',
  },
  {
    icon: 'sync_lock',
    accentBg: 'bg-[#ECFEFF] text-[#00668A] border-[#CFFAFE]',
    topBorder: 'border-t-[#12BDFD]',
    title: 'RS.GE სისტემასთან ინტეგრაცია',
    description:
      'ელექტრონული დოკუმენტბრუნვისა და კონსიგნაციის ოპერაციების სინქრონიზაცია დაცულ, თანამედროვე ციფრულ გარემოში.',
  },
];

export default function ComingSoonPage() {
  return (
    <div className="bg-surface-bg text-text-primary antialiased min-h-screen flex flex-col selection:bg-primary selection:text-white">
      {/* Top Header matching Debitinfo.GE design language */}
      <header className="bg-surface-card sticky top-0 z-40 shadow-sm border-b border-border-subtle">
        <div className="w-full px-4 lg:px-8 max-w-[1440px] mx-auto flex items-center justify-between gap-4 h-16">
          <div className="flex items-center shrink-0">
            <DebitinfoLogo size="md" />
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EFF4FF] border border-[#DCE6FF] text-[#0032C6] text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-accent-mint animate-pulse" />
              <span>მზადების პროცესშია</span>
            </div>

            <a
              href="mailto:info@debitinfo.ge"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-container hover:bg-primary text-white text-xs sm:text-sm font-semibold shadow-sm transition-all active:scale-95"
            >
              <span className="material-symbols-outlined text-[18px]">mail</span>
              <span>info@debitinfo.ge</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Coming Soon Hero & Pillars */}
      <main className="flex-grow flex flex-col">
        <section className="relative flex-grow flex items-center py-14 sm:py-20 bg-gradient-to-b from-surface-card via-surface-card to-surface-bg overflow-hidden">
          {/* Ambient dot grid & subtle brand glows */}
          <div
            className="absolute inset-0 opacity-[0.035] pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(#0D45FC 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />
          <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#0D45FC]/10 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-[#0DFCC4]/15 blur-3xl pointer-events-none" />

          <div className="max-w-6xl mx-auto px-4 lg:px-8 w-full relative z-10">
            {/* Hero Split Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Copy Column */}
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-surface-card border border-border-subtle shadow-sm">
                  <span className="w-2.5 h-2.5 rounded-full bg-accent-mint animate-ping" />
                  <span className="text-xs sm:text-sm font-semibold text-primary-container">
                    Coming Soon • პლატფორმა მალე ჩაეშვება
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-text-primary tracking-tight leading-[1.2]">
                  Debitinfo.GE —{' '}
                  <span className="text-primary-container">მზადების პროცესშია</span> და მალე
                  სრული ფუნქციონალით ჩაეშვება
                </h1>

                <p className="text-base sm:text-lg text-text-muted leading-relaxed max-w-2xl">
                  საქართველოს წამყვანი ციფრული პლატფორმა საკრედიტო რისკების შეფასების, კონსიგნაციური
                  ვაჭრობის უსაფრთხოებისა და დებიტორული დავალიანებების ეფექტური მართვისთვის. ამჟამად
                  მიმდინარეობს სისტემის საბოლოო ტექნიკური გამართვა და ინტეგრაცია.
                </p>

                {/* Rating Scale Preview Strip matching Homepage aesthetic */}
                <div className="p-4 sm:p-5 rounded-2xl bg-surface-card border border-border-subtle shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#EFF4FF] border border-[#DCE6FF] flex items-center justify-center text-primary-container shrink-0">
                      <span className="material-symbols-outlined">shield_lock</span>
                    </div>
                    <div>
                      <div className="text-xs font-medium text-text-muted">
                        საკრედიტო რისკ-ინდექსი &amp; გამჭვირვალობა
                      </div>
                      <div className="text-sm font-semibold text-text-primary">
                        RS.GE-სთან ინტეგრირებული B2B სივრცე
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-rating-a/20 border border-rating-a text-text-primary text-xs font-semibold inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-accent-mint" />
                      Grade A
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-rating-b/20 border border-rating-b/40 text-text-primary text-xs font-semibold inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-rating-b" />
                      Grade B
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-rating-c/20 border border-rating-c/40 text-text-primary text-xs font-semibold inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-rating-c" />
                      Grade C
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Status & Contact Card */}
              <div className="lg:col-span-5">
                <div className="bg-surface-card rounded-2xl border border-border-subtle shadow-lg brand-glow p-6 sm:p-7 space-y-6">
                  <div className="flex items-center justify-between pb-4 border-b border-border-subtle">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] text-primary-container flex items-center justify-center">
                        <span className="material-symbols-outlined">rocket_launch</span>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-text-muted">სტატუსი</div>
                        <div className="text-sm font-bold text-text-primary">
                          გაშვებისთვის მზადება
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ECFEFF] text-[#00668A] border border-[#CFFAFE] text-xs font-semibold">
                      <span className="w-2 h-2 rounded-full bg-accent-mint" />
                      მალე
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-bg border border-border-subtle">
                      <span className="material-symbols-outlined text-[20px] text-primary-container mt-0.5">
                        check_circle
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-text-primary">
                          კორპორატიული პორტალი &amp; კაბინეტები
                        </div>
                        <div className="text-xs text-text-muted mt-0.5">
                          კრედიტორების, დებიტორებისა და ანალიტიკური გუნდის სამუშაო სივრცე
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3.5 rounded-xl bg-surface-bg border border-border-subtle">
                      <span className="material-symbols-outlined text-[20px] text-primary-container mt-0.5">
                        pending
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-text-primary">
                          საბოლოო ტექნიკური სინქრონიზაცია
                        </div>
                        <div className="text-xs text-text-muted mt-0.5">
                          საჯარო წვდომის გააქტიურებამდე მიმდინარეობს სისტემური შემოწმება
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border-subtle space-y-3">
                    <p className="text-xs text-text-muted leading-relaxed">
                      კითხვების ან პარტნიორული თანამშრომლობის სურვილის შემთხვევაში დაგვიკავშირდით:
                    </p>
                    <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5">
                      <a
                        href="mailto:info@debitinfo.ge"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-white text-sm font-semibold shadow-sm transition-all active:scale-[0.99]"
                      >
                        <span className="material-symbols-outlined text-[18px]">mail</span>
                        <span>info@debitinfo.ge</span>
                      </a>
                      <div className="flex items-center justify-center gap-2 text-xs text-text-muted py-1">
                        <span className="material-symbols-outlined text-[16px] text-primary-container">
                          location_on
                        </span>
                        <span>თბილისი, საქართველო</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3 Core Offerings Grid matching About page cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12">
              {CORE_PILLARS.map((item) => (
                <div
                  key={item.title}
                  className={`bg-surface-card rounded-2xl border border-border-subtle border-t-4 ${item.topBorder} p-6 shadow-sm flex flex-col gap-3`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center ${item.accentBg}`}
                  >
                    <span className="material-symbols-outlined text-[22px]">{item.icon}</span>
                  </div>
                  <h2 className="text-base font-bold text-text-primary leading-snug">
                    {item.title}
                  </h2>
                  <p className="text-sm text-text-muted leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Dark Footer matching About page */}
      <footer className="bg-[#161B26] text-slate-300 border-t border-slate-800 mt-auto">
        <div className="w-full max-w-6xl mx-auto px-4 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <DebitinfoLogo size="sm" theme="dark" showPulse={false} />
          <div className="text-xs text-slate-400 text-center sm:text-right">
            © 2026 Debitinfo.GE — ყველა უფლება დაცულია. ინტეგრირებულია RS.GE სისტემასთან.
          </div>
        </div>
      </footer>
    </div>
  );
}
