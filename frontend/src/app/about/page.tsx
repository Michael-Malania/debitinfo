'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  authService,
  AuthUser,
  blogService,
  cmsService,
  INITIAL_BLOG_POSTS,
  resolveMediaUrl,
} from '@/services';
import DebitinfoLogo from '@/components/DebitinfoLogo';

const ABOUT_OFFERINGS = [
  {
    icon: 'verified_user',
    accentBg: 'bg-[#EFF4FF] text-[#0D45FC] border-[#DCE6FF]',
    topBorder: 'border-t-[#0D45FC]',
    title: 'კონსიგნაციისა და საკრედიტო რისკების შეფასება',
    description:
      'სანამ ახალ პარტნიორს პროდუქციას კონსიგნაციით ან გადავადებული გადახდის პირობით მიაწვდით, ჩვენ გეხმარებით მისი ფინანსური სანდოობისა და გადახდისუნარიანობის გადამოწმებაში. ჩვენი რეკომენდაციები გაძლევთ საშუალებას, სწორად განსაზღვროთ საკრედიტო ლიმიტები და შეამციროთ დანაკარგები.',
  },
  {
    icon: 'handshake',
    accentBg: 'bg-[#EBF3FF] text-[#0032C6] border-[#D6E2FF]',
    topBorder: 'border-t-[#0032C6]',
    title: 'დებიტორული დავალიანებების ამოღება',
    description:
      'ვადაგადაცილებული დავალიანების შემთხვევაში, ჩვენი გუნდი ახორციელებს პროფესიონალურ, სამართლებრივ ჩარჩოებში მოქცეულ მოლაპარაკებებსა და პროცედურებს თანხის მაქსიმალურად მოკლე ვადაში დასაბრუნებლად — ისე, რომ მაქსიმალურად შენარჩუნდეს საქმიანი რეპუტაცია.',
  },
  {
    icon: 'analytics',
    accentBg: 'bg-[#ECFEFF] text-[#00668A] border-[#CFFAFE]',
    topBorder: 'border-t-[#12BDFD]',
    title: 'პორტფელის მონიტორინგი და ანალიტიკა',
    description:
      'პლატფორმა საშუალებას გაძლევთ ერთ სივრცეში აკონტროლოთ დებიტორების სტატუსი, გადახდის გრაფიკები და მიიღოთ დროული შეტყობინებები მოსალოდნელი რისკების შესახებ.',
  },
];

const WHY_DEBITINFO = [
  {
    step: '01',
    icon: 'shield_with_heart',
    title: 'პრევენციაზე ორიენტირებული მიდგომა',
    description:
      'პრობლემის თავიდან აცილება ყოველთვის უფრო იაფი და მარტივია, ვიდრე მისი მოგვარება. ჩვენი ანალიტიკური რეკომენდაციები გიცავთ არასანდო კონტრაგენტებთან ურთიერთობისგან.',
  },
  {
    step: '02',
    icon: 'balance',
    title: 'სამართლებრივი სიზუსტე და ეთიკა',
    description:
      'ყველა პროცედურა — იქნება ეს წინასასამართლო მოლაპარაკება, ვიზიტი თუ სამართლებრივი რეაგირება — ხორციელდება საქართველოს კანონმდებლობისა და ბიზნეს-ეთიკის სრული დაცვით.',
  },
  {
    step: '03',
    icon: 'tune',
    title: 'ინდივიდუალური სტრატეგია',
    description:
      'თითოეულ კომპანიასა და დავალიანებას ინდივიდუალურად ვუდგებით, რაც ზრდის თანხის ამოღების ალბათობას და ამცირებს ადმინისტრაციულ ხარჯებს.',
  },
];

export default function AboutPage() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [cmsSections, setCmsSections] = useState<
    Record<string, { isVisible: boolean; content: Record<string, any> }>
  >({});
  const [blogPosts, setBlogPosts] = useState<any[]>(INITIAL_BLOG_POSTS);
  const [selectedPost, setSelectedPost] = useState<any | null>(null);

  useEffect(() => {
    const token = authService.getToken();
    const stored = authService.getCurrentUser();
    if (stored) setCurrentUser(stored);
    if (token) {
      authService
        .getMe()
        .then((fresh) => {
          if (fresh) setCurrentUser(fresh);
        })
        .catch(() => setCurrentUser(null));
    }

    cmsService
      .getPublicSections('about')
      .then((res) => {
        if (res?.sectionsMap) setCmsSections(res.sectionsMap);
      })
      .catch(() => {});

    cmsService
      .getPublicPosts()
      .then((posts) => {
        if (Array.isArray(posts) && posts.length > 0) setBlogPosts(posts as any[]);
      })
      .catch(() => {
        blogService
          .getPosts()
          .then((posts) => {
            if (Array.isArray(posts) && posts.length > 0) setBlogPosts(posts);
          })
          .catch(() => {});
      });
  }, []);

  const heroSec = cmsSections['about.hero'];
  const ahC = heroSec?.content || {};
  const visibleNews = blogPosts.slice(0, 3);

  return (
    <div className="bg-surface-bg text-text-primary antialiased min-h-screen flex flex-col selection:bg-primary selection:text-white">
      {/* ================= TOP NAVIGATION BAR ================= */}
      <header className="bg-surface-card sticky top-0 z-50 shadow-sm border-b border-border-subtle">
        <div className="w-full px-4 lg:px-8 max-w-[1440px] mx-auto flex items-center justify-between gap-8 lg:gap-14 h-16">
          <Link className="flex items-center group shrink-0" href={currentUser ? '/dashboard' : '/'}>
            <DebitinfoLogo size="md" />
          </Link>

          <nav className="hidden md:flex items-center space-x-4 lg:space-x-6 xl:space-x-7 whitespace-nowrap">
            <Link
              className="text-text-muted hover:text-primary-container transition-colors duration-150 font-label-md text-label-md"
              href="/"
            >
              მთავარი გვერდი
            </Link>
            <Link
              className="text-primary-container border-b-2 border-primary-container pb-1 font-label-md text-label-md"
              href="/about"
            >
              ჩვენს შესახებ
            </Link>
            <Link
              className="text-text-muted hover:text-primary-container transition-colors duration-150 font-label-md text-label-md"
              href="/#services"
            >
              სერვისები
            </Link>
            <Link
              className="text-text-muted hover:text-primary-container transition-colors duration-150 font-label-md text-label-md"
              href="/#pricing"
            >
              ტარიფები
            </Link>
            <Link
              className="text-text-muted hover:text-primary-container transition-colors duration-150 font-label-md text-label-md"
              href="/#blog"
            >
              ბლოგი &amp; სიახლეები
            </Link>
            <Link
              className="text-text-muted hover:text-primary-container transition-colors duration-150 font-label-md text-label-md"
              href="/contact"
            >
              კონტაქტი
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center p-1 bg-surface-bg rounded-lg border border-border-subtle text-body-sm font-label-md">
              <button
                className="px-2 py-0.5 rounded bg-surface-card text-primary-container font-semibold shadow-xs"
                type="button"
              >
                GE
              </button>
              <button
                className="px-2 py-0.5 text-text-muted hover:text-text-primary transition-colors"
                type="button"
              >
                EN
              </button>
            </div>

            {currentUser ? (
              <Link
                className="px-4 py-2 rounded-xl text-body-sm font-semibold bg-primary text-white hover:bg-primary/90 transition-all shadow-sm flex items-center gap-2 active:scale-95"
                href="/dashboard"
              >
                <span className="material-symbols-outlined text-[18px]">account_circle</span>
                <span>პირადი კაბინეტი</span>
              </Link>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  className="px-3 py-1.5 rounded-lg text-body-md font-body-md text-text-primary hover:bg-surface-bg transition-colors duration-150 active:scale-95"
                  href="/login"
                >
                  შესვლა
                </Link>
                <Link
                  className="px-4 py-1.5 rounded-lg text-body-md font-body-md bg-primary-container text-on-primary hover:bg-primary transition-colors duration-150 shadow-sm font-medium active:scale-95 flex items-center gap-1"
                  href="/register"
                >
                  <span>რეგისტრაცია</span>
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-grow">
        {/* ================= 1. TOP INTRO SPLIT (Reference Editorial Layout in Debitinfo Colors) ================= */}
        {heroSec?.isVisible !== false && (
          <section className="relative bg-white pt-12 pb-14 lg:pt-16 lg:pb-16 border-b border-border-subtle overflow-hidden">
            <div className="max-w-7xl mx-auto px-4 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                {/* Left Editorial Copy */}
                <div className="lg:col-span-7 space-y-5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFF4FF] border border-[#DCE6FF] text-[#0D45FC] text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-[#0DFCC4]" />
                    <span>{ahC.badge || 'კონსიგნაციის უსაფრთხოება & რისკების ანალიტიკა'}</span>
                  </div>

                  <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A] tracking-tight leading-tight">
                    {ahC.title || 'Debitinfo.ge-ის შესახებ'}
                  </h1>

                  <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed">
                    {ahC.subtitle ||
                      'Debitinfo.ge არის თანამედროვე პლატფორმა და საკონსულტაციო-ანალიტიკური სერვისი, რომელიც ბიზნესს ეხმარება ფინანსური რისკების მართვაში, სავაჭრო ოპერაციების უსაფრთხოებაში და დებიტორული დავალიანებების ეფექტურად ამოღებაში.'}
                  </p>

                  <p className="text-[15px] sm:text-base text-slate-600 leading-relaxed">
                    კონსიგნაციით ვაჭრობა ბიზნესის ზრდის მძლავრი ინსტრუმენტია, თუმცა პარტნიორის
                    გადახდის უუნარობამ ან არაკეთილსინდისიერებამ შესაძლოა კომპანიას სერიოზული
                    ფინანსური ზიანი მიაყენოს.{' '}
                    <strong className="text-[#0F172A] font-semibold">Debitinfo.ge</strong> სწორედ
                    ამ რისკების პრევენციისა და უკვე წარმოქმნილი პრობლემების გადაჭრისთვის
                    შეიქმნა.
                  </p>
                </div>

                {/* Right Stacked Accent Card (Debitinfo Blue & Mint Palette) */}
                <div className="lg:col-span-5 flex justify-center lg:justify-end">
                  <div className="relative w-full max-w-[410px] pr-3 pb-3">
                    {/* Offset Royal Blue Backing Layer */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 translate-x-3 translate-y-3 rounded-2xl bg-gradient-to-br from-[#0032C6] via-[#0D45FC] to-[#12BDFD] shadow-md"
                    />
                    {/* Foreground White Brand Card */}
                    <div className="relative rounded-2xl bg-white border border-slate-200 shadow-xl p-8 sm:p-10 flex flex-col items-center justify-center min-h-[245px]">
                      {ahC.heroImageUrl ? (
                        <img
                          src={resolveMediaUrl(ahC.heroImageUrl)}
                          alt={ahC.title || 'Debitinfo.ge'}
                          className="max-h-44 w-auto object-contain rounded-lg"
                        />
                      ) : (
                        <>
                          <img
                            src="/logo.svg"
                            alt="Debitinfo.ge"
                            className="w-40 h-40 object-contain"
                          />
                          <div className="mt-3 pt-3 border-t border-slate-100 w-full flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                            <span className="w-2 h-2 rounded-full bg-[#0DFCC4]" />
                            <span>სტაბილური ფინანსური ნაკადების პლატფორმა</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Brand Accent Strip (matching reference page divider) */}
            <div className="mt-12 h-3 w-full max-w-7xl mx-auto px-4 lg:px-8">
              <div className="h-full rounded-full bg-gradient-to-r from-[#EFF4FF] via-[#DCE6FF] to-[#0DFCC4]/25" />
            </div>
          </section>
        )}

        {/* ================= 2. MISSION & GOAL ================= */}
        <section className="py-12 lg:py-14 bg-[#F8FAFC]">
          <div className="max-w-7xl mx-auto px-4 lg:px-8">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-7 sm:p-10 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b from-[#0032C6] via-[#0D45FC] to-[#0DFCC4]" />
              <div className="flex flex-col md:flex-row md:items-start gap-6 pl-2">
                <div className="w-12 h-12 rounded-xl bg-[#EFF4FF] border border-[#DCE6FF] text-[#0D45FC] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[26px]">flag</span>
                </div>
                <div className="space-y-3">
                  <span className="inline-block text-xs font-bold uppercase tracking-wider text-[#0D45FC]">
                    ხედვა და სტანდარტი
                  </span>
                  <h2 className="text-2xl sm:text-[26px] font-bold text-[#0F172A] tracking-tight">
                    ჩვენი მისია და მიზანი
                  </h2>
                  <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed max-w-4xl">
                    ჩვენი მთავარი მიზანია საქართველოში ბიზნესგარემოს გამჭვირვალობის ზრდა და
                    კეთილსინდისიერი კომპანიების ფინანსური ინტერესების დაცვა. ჩვენ ვქმნით
                    სივრცეს, სადაც ბიზნესს შეუძლია მიიღოს ინფორმირებული გადაწყვეტილებები
                    პარტნიორების შერჩევისას და თავიდან აიცილოს პრობლემური დავალიანებები.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 3. WHAT WE OFFER ("რას გთავაზობთ?") ================= */}
        <section className="py-12 lg:py-16 bg-white border-y border-border-subtle">
          <div className="max-w-7xl mx-auto px-4 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0D45FC]">
                  სერვისები და გადაწყვეტილებები
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
                  რას გთავაზობთ?
                </h2>
              </div>
              <p className="text-sm text-slate-500 max-w-md">
                სრული ციკლი კონსიგნაციის რისკების წინასწარი შეფასებიდან დებიტორული პორტფელის
                სამართლებრივ მართვამდე.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {ABOUT_OFFERINGS.map((item) => (
                <div
                  key={item.title}
                  className={`bg-[#F8FAFC] rounded-2xl border border-slate-200 border-t-4 ${item.topBorder} p-7 flex flex-col justify-between shadow-2xs hover:shadow-md hover:bg-white transition-all duration-200`}
                >
                  <div>
                    <div
                      className={`w-12 h-12 rounded-xl border flex items-center justify-center mb-5 ${item.accentBg}`}
                    >
                      <span className="material-symbols-outlined text-[24px]">{item.icon}</span>
                    </div>
                    <h3 className="text-lg font-bold text-[#0F172A] leading-snug mb-3">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= 4. WHY DEBITINFO.GE + CLOSING BANNER ================= */}
        <section className="py-12 lg:py-16 bg-[#F8FAFC]">
          <div className="max-w-7xl mx-auto px-4 lg:px-8 space-y-10">
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0D45FC]">
                უპირატესობები
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
                რატომ Debitinfo.ge?
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {WHY_DEBITINFO.map((pillar) => (
                <div
                  key={pillar.step}
                  className="bg-white rounded-2xl border border-slate-200 p-7 shadow-2xs hover:border-[#0D45FC]/40 hover:shadow-md transition-all duration-200"
                >
                  <div className="flex items-center justify-between mb-5">
                    <div className="w-11 h-11 rounded-xl bg-[#EFF4FF] text-[#0D45FC] flex items-center justify-center">
                      <span className="material-symbols-outlined text-[22px]">{pillar.icon}</span>
                    </div>
                    <span className="font-mono text-sm font-bold text-[#0D45FC] bg-[#EFF4FF] px-2.5 py-1 rounded-lg">
                      {pillar.step}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#0F172A] mb-2.5 leading-snug">
                    {pillar.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{pillar.description}</p>
                </div>
              ))}
            </div>

            {/* Closing Brand Statement */}
            <div className="rounded-2xl bg-gradient-to-r from-[#0032C6] via-[#0D45FC] to-[#0052E0] p-8 sm:p-10 text-white shadow-lg relative overflow-hidden">
              <div className="absolute -right-12 -bottom-12 w-56 h-56 rounded-full bg-[#0DFCC4]/20 blur-3xl pointer-events-none" />
              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-3xl">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0DFCC4] uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-[#0DFCC4]" />
                    <span>Debitinfo.ge</span>
                  </div>
                  <p className="text-lg sm:text-xl font-bold leading-snug text-white">
                    Debitinfo.ge — თქვენი სანდო პარტნიორი უსაფრთხო კონსიგნაციისა და სტაბილური
                    ფინანსური ნაკადების უზრუნველსაყოფად.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <Link
                    href="/register"
                    className="px-5 py-2.5 rounded-xl bg-white text-[#0032C6] font-bold text-sm shadow-sm hover:bg-slate-50 active:scale-95 transition-all inline-flex items-center gap-1.5"
                  >
                    <span>რეგისტრაცია</span>
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                  </Link>
                  <Link
                    href="/contact"
                    className="px-5 py-2.5 rounded-xl bg-white/10 border border-white/30 text-white font-semibold text-sm hover:bg-white/20 active:scale-95 transition-all"
                  >
                    კონტაქტი
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 5. NEWS SECTION (Matching Reference 3-Card Layout) ================= */}
        <section className="py-14 lg:py-16 bg-white border-t border-border-subtle">
          <div className="max-w-7xl mx-auto px-4 lg:px-8">
            <div className="flex items-center justify-between mb-8 gap-4">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A] tracking-tight">
                სიახლეები
              </h2>
              <Link
                href="/#blog"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D45FC] hover:text-[#0032C6] transition-colors"
              >
                <span>ყველა სიახლე</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {visibleNews.map((post) => (
                <article
                  key={post.id}
                  onClick={() => setSelectedPost(post)}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-lg transition-all duration-200 flex flex-col justify-between group cursor-pointer"
                >
                  <div>
                    <div className="relative h-48 bg-gradient-to-br from-[#EFF4FF] via-[#DCE6FF] to-[#E0F7FF] overflow-hidden flex items-center justify-center">
                      {post.coverImage ? (
                        <img
                          src={resolveMediaUrl(post.coverImage)}
                          alt={post.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-[#0D45FC]/70">
                          <span className="material-symbols-outlined text-5xl">article</span>
                        </div>
                      )}
                      <span className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-[#0F172A]/85 text-white text-[11px] font-semibold backdrop-blur-xs">
                        {post.categoryKa || 'სიახლეები'}
                      </span>
                    </div>

                    <div className="p-6 space-y-2.5">
                      <h3 className="text-base font-bold text-[#0F172A] group-hover:text-[#0D45FC] transition-colors line-clamp-2 leading-snug">
                        {post.title}
                      </h3>
                      <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                        {post.excerpt || post.content}
                      </p>
                    </div>
                  </div>

                  <div className="px-6 pb-5 pt-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                      <span className="material-symbols-outlined text-[16px] text-[#0D45FC]">
                        schedule
                      </span>
                      <span>{post.date || post.publishedAt || 'უახლესი'}</span>
                    </span>
                    <span className="w-9 h-9 rounded-lg bg-[#EFF4FF] text-[#0D45FC] group-hover:bg-[#0D45FC] group-hover:text-white flex items-center justify-center transition-colors">
                      <span className="material-symbols-outlined text-[18px]">north_east</span>
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* News Article Read Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 max-h-[85vh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="px-2.5 py-1 rounded-full bg-[#EFF4FF] text-[#0D45FC] text-xs font-semibold">
                  {selectedPost.categoryKa || 'სიახლეები'}
                </span>
                <h3 className="text-xl font-bold text-[#0F172A] mt-2 leading-snug">
                  {selectedPost.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {selectedPost.content || selectedPost.excerpt}
            </p>
          </div>
        </div>
      )}

      {/* ================= DARK FOOTER (Matching Reference Footer without Bank Logos/Requisites) ================= */}
      <footer className="bg-[#161B26] text-slate-300 border-t border-slate-800 mt-auto">
        <div className="w-full max-w-7xl mx-auto px-4 lg:px-8 py-12 flex flex-col gap-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12 pb-8 border-b border-slate-800">
            <div className="space-y-4">
              <Link href="/" className="inline-flex items-center group w-fit">
                <DebitinfoLogo size="sm" theme="dark" showPulse={false} />
              </Link>
              <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                თანამედროვე პლატფორმა უსაფრთხო კონსიგნაციის, ფინანსური რისკების შეფასებისა და
                დებიტორული დავალიანებების მართვისთვის.
              </p>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-white">კონტაქტი</h4>
              <ul className="space-y-2 text-xs text-slate-400">
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[15px] text-[#0DFCC4]">call</span>
                  <span>+995 (32) 2 100 200</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[15px] text-[#0DFCC4]">mail</span>
                  <span>info@debitinfo.ge</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[15px] text-[#0DFCC4]">
                    location_on
                  </span>
                  <span>თბილისი, საქართველო</span>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-white">მენიუ</h4>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>
                  <Link className="hover:text-white transition-colors" href="/">
                    მთავარი გვერდი
                  </Link>
                </li>
                <li>
                  <Link className="hover:text-white transition-colors" href="/about">
                    ჩვენს შესახებ
                  </Link>
                </li>
                <li>
                  <Link className="hover:text-white transition-colors" href="/#services">
                    სერვისები
                  </Link>
                </li>
                <li>
                  <Link className="hover:text-white transition-colors" href="/contact">
                    კონტაქტი
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="text-center text-xs text-slate-500">
            © 2026 Debitinfo.ge — ყველა უფლება დაცულია. ინტეგრირებულია RS.GE სისტემასთან.
          </div>
        </div>
      </footer>
    </div>
  );
}
