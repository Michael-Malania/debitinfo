'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  authService,
  AuthUser,
  cmsService,
  CmsSectionItem,
  CmsPostItem,
  CmsMediaItem,
  resolveMediaUrl,
} from '@/services';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';

type CmsTab = 'overview' | 'pages' | 'posts' | 'media';

const FIELD_LABELS_KA: Record<string, string> = {
  trustBadge: 'სანდოობის ბეიჯი (Trust Badge)',
  slide1Title: 'სლაიდი 1 — მთავარი სათაური',
  slide1Subtitle: 'სლაიდი 1 — ქვესათაური / აღწერა',
  slide2Title: 'სლაიდი 2 — მთავარი სათაური',
  slide2Subtitle: 'სლაიდი 2 — ქვესათაური / აღწერა',
  versionText: 'ვერსიის ტექსტი',
  registryBoxTitle: 'საძიებო ბლოკის სათაური',
  registryBoxSubtitle: 'საძიებო ბლოკის ქვესათაური',
  heroBannerImageUrl: 'მთავარი ბანერის სურათი (არასავალდებულო)',
  heroImageUrl: 'სექციის ილუსტრაციის / ბანერის სურათი',
  stat1Label: 'მაჩვენებელი #1 — დასახელება',
  stat1Value: 'მაჩვენებელი #1 — მნიშვნელობა',
  stat1Note: 'მაჩვენებელი #1 — კომენტარი',
  stat2Label: 'მაჩვენებელი #2 — დასახელება',
  stat2Value: 'მაჩვენებელი #2 — მნიშვნელობა',
  stat2Note: 'მაჩვენებელი #2 — კომენტარი',
  stat3Label: 'მაჩვენებელი #3 — დასახელება',
  stat3Value: 'მაჩვენებელი #3 — მნიშვნელობა',
  stat3Note: 'მაჩვენებელი #3 — კომენტარი',
  stat4Label: 'მაჩვენებელი #4 — დასახელება',
  stat4Value: 'მაჩვენებელი #4 — მნიშვნელობა',
  stat4Note: 'მაჩვენებელი #4 — კომენტარი',
  partnersTitle: 'პარტნიორების ზოლის სათაური',
  badge: 'სექციის ბეიჯი',
  title: 'მთავარი სათაური',
  subtitle: 'ქვესათაური / აღწერა',
  ctaLabel: 'ღილაკის ტექსტი (CTA)',
  brandDescription: 'ბრენდის აღწერა Footer-ში',
  bogAccount: 'საქართველოს ბანკის ანგარიში (IBAN)',
  bogSwift: 'საქართველოს ბანკი SWIFT',
  tbcAccount: 'თიბისი ბანკის ანგარიში (IBAN)',
  tbcSwift: 'თიბისი ბანკი SWIFT',
  phone: 'საკონტაქტო ტელეფონი',
  email: 'საკონტაქტო ელფოსტა',
  address: 'ოფისის მისამართი',
  copyright: 'Copyright ჩანაწერი',
  responseTime: 'რეაგირების დრო',
  mediatorsCount: 'მედიატორების რაოდენობა',
  branchTag: 'ფილიალის ბეიჯი',
  branchTitle: 'ფილიალის სათაური',
  workingHours: 'სამუშაო საათები',
};

const POST_CATEGORIES = [
  { code: 'news', label: 'სიახლეები' },
  { code: 'event', label: 'ივენთები & ღონისძიებები' },
  { code: 'credit_risks', label: 'საკრედიტო რისკები' },
  { code: 'tax_updates', label: 'საგადასახადო სიახლეები' },
  { code: 'legal_mediation', label: 'სამართლებრივი მედიაცია' },
  { code: 'financial_literacy', label: 'ფინანსური განათლება' },
];

const isLongFieldKey = (key: string) =>
  key.toLowerCase().includes('subtitle') ||
  key.toLowerCase().includes('title') ||
  key.toLowerCase().includes('description') ||
  key.toLowerCase().includes('copyright');

const isImageFieldKey = (key: string) =>
  key.toLowerCase().includes('imageurl') || key.toLowerCase().includes('bannerurl');

export default function ContentManagerPage() {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<CmsTab>('pages');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [sections, setSections] = useState<CmsSectionItem[]>([]);
  const [posts, setPosts] = useState<CmsPostItem[]>([]);
  const [media, setMedia] = useState<CmsMediaItem[]>([]);

  // Page Section Editor state
  const [pageFilter, setPageFilter] = useState<'ALL' | 'home' | 'about' | 'contact'>('home');
  const [expandedSectionKey, setExpandedSectionKey] = useState<string>('home.hero');
  const [draftsByKey, setDraftsByKey] = useState<
    Record<string, { isVisible: boolean; sectionLabel: string; content: Record<string, any> }>
  >({});
  const [savingSectionKey, setSavingSectionKey] = useState<string | null>(null);

  // Post Editor state
  const [postSearch, setPostSearch] = useState('');
  const [postStatusFilter, setPostStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT'>('ALL');
  const [postCategoryFilter, setPostCategoryFilter] = useState<string>('ALL');
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [postTitle, setPostTitle] = useState('');
  const [postCategoryCode, setPostCategoryCode] = useState('news');
  const [postExcerpt, setPostExcerpt] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postCoverImage, setPostCoverImage] = useState('');
  const [postAuthorName, setPostAuthorName] = useState('');
  const [postAuthorRole, setPostAuthorRole] = useState('კონტენტ მენეჯერი');
  const [postPublished, setPostPublished] = useState(true);
  const [postTagsText, setPostTagsText] = useState('');
  const [savingPost, setSavingPost] = useState(false);

  // Media picker modal (shared by section image fields and post cover image)
  const [mediaPickerTarget, setMediaPickerTarget] = useState<
    | { kind: 'section'; sectionKey: string; fieldKey: string }
    | { kind: 'postCover' }
    | null
  >(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaAltText, setMediaAltText] = useState('');
  const directUploadRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadOverview = async () => {
    setLoading(true);
    try {
      const data = await cmsService.getAdminOverview();
      setSections(data.sections || []);
      setPosts(data.posts || []);
      setMedia(data.media || []);

      const nextDrafts: Record<
        string,
        { isVisible: boolean; sectionLabel: string; content: Record<string, any> }
      > = {};
      for (const s of data.sections || []) {
        nextDrafts[s.key] = {
          isVisible: s.isVisible,
          sectionLabel: s.sectionLabel,
          content: { ...(s.content || {}) },
        };
      }
      setDraftsByKey(nextDrafts);
      if (data.sections?.length && !nextDrafts[expandedSectionKey]) {
        setExpandedSectionKey(data.sections[0].key);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'CMS მონაცემების ჩატვირთვა ვერ მოხერხდა');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const user = authService.getCurrentUser();
    if (!user || !authService.canAccessPage(user, '/content-manager')) {
      window.location.replace('/ops?redirect=/content-manager');
      return;
    }
    setCurrentUser(user);
    setPostAuthorName(user.staffProfile?.fullName || user.email || 'კონტენტ მენეჯერი');
    loadOverview();
  }, []);

  const filteredSections = useMemo(() => {
    if (pageFilter === 'ALL') return sections;
    return sections.filter((s) => s.pageKey === pageFilter);
  }, [sections, pageFilter]);

  const filteredPosts = useMemo(() => {
    const q = postSearch.trim().toLowerCase();
    return posts.filter((p) => {
      if (postStatusFilter === 'PUBLISHED' && !p.published) return false;
      if (postStatusFilter === 'DRAFT' && p.published) return false;
      if (postCategoryFilter !== 'ALL' && p.categoryCode !== postCategoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.excerpt || '').toLowerCase().includes(q) ||
        (p.categoryKa || '').toLowerCase().includes(q) ||
        (p.authorName || '').toLowerCase().includes(q)
      );
    });
  }, [posts, postSearch, postStatusFilter, postCategoryFilter]);

  const stats = useMemo(() => {
    const visibleSections = sections.filter((s) => s.isVisible).length;
    const publishedPosts = posts.filter((p) => p.published).length;
    const draftPosts = posts.length - publishedPosts;
    return {
      totalSections: sections.length,
      visibleSections,
      hiddenSections: sections.length - visibleSections,
      totalPosts: posts.length,
      publishedPosts,
      draftPosts,
      mediaCount: media.length,
    };
  }, [sections, posts, media]);

  const updateDraftField = (sectionKey: string, fieldKey: string, value: any) => {
    setDraftsByKey((prev) => {
      const current = prev[sectionKey] || { isVisible: true, sectionLabel: '', content: {} };
      return {
        ...prev,
        [sectionKey]: {
          ...current,
          content: {
            ...current.content,
            [fieldKey]: value,
          },
        },
      };
    });
  };

  const toggleDraftVisibility = (sectionKey: string) => {
    setDraftsByKey((prev) => {
      const current = prev[sectionKey];
      if (!current) return prev;
      return {
        ...prev,
        [sectionKey]: {
          ...current,
          isVisible: !current.isVisible,
        },
      };
    });
  };

  const handleSaveSection = async (sectionKey: string) => {
    const draft = draftsByKey[sectionKey];
    if (!draft) return;
    setSavingSectionKey(sectionKey);
    try {
      const updated = await cmsService.updateSection(sectionKey, {
        isVisible: draft.isVisible,
        sectionLabel: draft.sectionLabel,
        content: draft.content,
      });
      setSections((prev) => prev.map((s) => (s.key === sectionKey ? updated : s)));
      showToast('success', `სექცია „${updated.sectionLabel}“ განახლდა საჯარო საიტზე!`);
    } catch (err: any) {
      showToast('error', err?.message || 'სექციის შენახვა ვერ მოხერხდა');
    } finally {
      setSavingSectionKey(null);
    }
  };

  const handleResetSection = async (sectionKey: string) => {
    if (!confirm('ნამდვილად გსურთ ამ სექციის სტანდარტულ ტექსტებზე დაბრუნება?')) return;
    setSavingSectionKey(sectionKey);
    try {
      const reset = await cmsService.resetSection(sectionKey);
      setSections((prev) => prev.map((s) => (s.key === sectionKey ? reset : s)));
      setDraftsByKey((prev) => ({
        ...prev,
        [sectionKey]: {
          isVisible: reset.isVisible,
          sectionLabel: reset.sectionLabel,
          content: { ...(reset.content || {}) },
        },
      }));
      showToast('success', `სექცია „${reset.sectionLabel}“ დაუბრუნდა საწყის მნიშვნელობას.`);
    } catch (err: any) {
      showToast('error', err?.message || 'განულება ვერ მოხერხდა');
    } finally {
      setSavingSectionKey(null);
    }
  };

  const handleUploadMediaFile = async (
    file: File,
    altText?: string,
    target?: { kind: 'section'; sectionKey: string; fieldKey: string } | { kind: 'postCover' },
  ) => {
    setUploadingMedia(true);
    try {
      const uploaded = await cmsService.uploadMedia(file, altText);
      setMedia((prev) => [uploaded, ...prev]);
      setMediaAltText('');

      if (target?.kind === 'section') {
        updateDraftField(target.sectionKey, target.fieldKey, uploaded.fileUrl);
      } else if (target?.kind === 'postCover') {
        setPostCoverImage(uploaded.fileUrl);
      }
      showToast('success', `მედია ფაილი „${uploaded.fileName}“ აიტვირთა ბიბლიოთეკაში!`);
    } catch (err: any) {
      showToast('error', err?.message || 'ფაილის ატვირთვა ვერ მოხერხდა');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteMedia = async (id: string, fileName: string) => {
    if (!confirm(`წავშალოთ მედია ფაილი „${fileName}“?`)) return;
    try {
      await cmsService.deleteMedia(id);
      setMedia((prev) => prev.filter((m) => m.id !== id));
      showToast('success', 'მედია ფაილი წაიშალა');
    } catch (err: any) {
      showToast('error', err?.message || 'მედიის წაშლა ვერ მოხერხდა');
    }
  };

  const openCreatePostModal = () => {
    setEditingPostId(null);
    setPostTitle('');
    setPostCategoryCode('news');
    setPostExcerpt('');
    setPostContent('');
    setPostCoverImage('');
    setPostAuthorName(
      currentUser?.staffProfile?.fullName || currentUser?.email || 'კონტენტ მენეჯერი',
    );
    setPostAuthorRole('კონტენტ მენეჯერი');
    setPostPublished(true);
    setPostTagsText('სიახლეები, მედიაცია');
    setIsPostModalOpen(true);
  };

  const openEditPostModal = (post: CmsPostItem) => {
    setEditingPostId(post.id);
    setPostTitle(post.title);
    setPostCategoryCode(post.categoryCode || 'news');
    setPostExcerpt(post.excerpt || '');
    setPostContent(post.content || '');
    setPostCoverImage(post.coverImage || '');
    setPostAuthorName(post.authorName || '');
    setPostAuthorRole(post.authorRole || 'კონტენტ მენეჯერი');
    setPostPublished(Boolean(post.published));
    setPostTagsText(Array.isArray(post.tags) ? post.tags.join(', ') : '');
    setIsPostModalOpen(true);
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim() || !postContent.trim()) {
      showToast('error', 'გთხოვთ შეავსოთ სტატიის სათაური და ძირითადი ტექსტი');
      return;
    }

    const catObj = POST_CATEGORIES.find((c) => c.code === postCategoryCode) || POST_CATEGORIES[0];
    const tags = postTagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSavingPost(true);
    try {
      const payload = {
        title: postTitle.trim(),
        categoryCode: catObj.code,
        categoryKa: catObj.label,
        excerpt: postExcerpt.trim() || postContent.trim().slice(0, 180),
        content: postContent.trim(),
        coverImage: postCoverImage.trim() || undefined,
        authorName: postAuthorName.trim() || undefined,
        authorRole: postAuthorRole.trim() || undefined,
        published: postPublished,
        tags,
      };

      if (editingPostId) {
        const updated = await cmsService.updatePost(editingPostId, payload);
        setPosts((prev) => prev.map((p) => (p.id === editingPostId ? updated : p)));
        showToast('success', `სტატია „${updated.title}“ განახლდა!`);
      } else {
        const created = await cmsService.createPost(payload);
        setPosts((prev) => [created, ...prev]);
        showToast('success', `ახალი სიახლე „${created.title}“ დაემატა!`);
      }
      setIsPostModalOpen(false);
    } catch (err: any) {
      showToast('error', err?.message || 'სიახლის შენახვა ვერ მოხერხდა');
    } finally {
      setSavingPost(false);
    }
  };

  const handleTogglePostPublish = async (post: CmsPostItem) => {
    try {
      const updated = await cmsService.updatePost(post.id, { published: !post.published });
      setPosts((prev) => prev.map((p) => (p.id === post.id ? updated : p)));
      showToast(
        'success',
        updated.published
          ? `„${updated.title}“ გამოქვეყნდა საიტზე`
          : `„${updated.title}“ გადავიდა დრაფტში (დაფარულია)`,
      );
    } catch (err: any) {
      showToast('error', err?.message || 'სტატუსის შეცვლა ვერ მოხერხდა');
    }
  };

  const handleDeletePost = async (post: CmsPostItem) => {
    if (!confirm(`ნამდვილად გსურთ სიახლის/ივენთის „${post.title}“ წაშლა?`)) return;
    try {
      await cmsService.deletePost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      showToast('success', 'ჩანაწერი წაიშალა ბაზიდან');
    } catch (err: any) {
      showToast('error', err?.message || 'წაშლა ვერ მოხერხდა');
    }
  };

  const handleLogout = () => {
    authService.logout();
    window.location.href = '/ops';
  };

  return (
      <div className="min-h-screen bg-surface-bg text-text-primary flex flex-col">
        {/* TOP HEADER */}
        <header className="sticky top-0 z-40 h-16 bg-surface-card border-b border-border-subtle shadow-sm px-4 lg:px-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((p) => !p)}
              className="w-9 h-9 rounded-lg border border-border-subtle bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
              title="მენიუს გაშლა / ჩაკეცვა"
            >
              <span className="material-symbols-outlined text-[20px]">
                {isSidebarOpen ? 'menu_open' : 'menu'}
              </span>
            </button>
            <Link href="/content-manager" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-violet-600 text-white flex items-center justify-center shadow-sm">
                <span className="material-symbols-outlined text-[20px]">edit_document</span>
              </div>
              <div>
                <div className="flex items-baseline gap-1">
                  <span className="font-bold text-headline-sm text-primary">Debitinfo</span>
                  <span className="font-bold text-headline-sm text-secondary-container">.GE</span>
                  <span className="ml-2 px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-violet-700 text-[11px] font-bold uppercase tracking-wider">
                    CMS Studio
                  </span>
                </div>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <StaffNotificationBell />
            <Link
              href="/"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 text-text-primary text-xs font-semibold transition shadow-2xs"
            >
              <span className="material-symbols-outlined text-base text-primary">public</span>
              <span>საიტის ნახვა (Live)</span>
              <span className="material-symbols-outlined text-[14px] text-text-muted">open_in_new</span>
            </Link>

            {currentUser && (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-border-subtle">
                <div className="w-7 h-7 rounded-full bg-violet-100 text-violet-800 flex items-center justify-center font-bold text-xs">
                  {(currentUser.staffProfile?.fullName || currentUser.email || 'CM').slice(0, 2)}
                </div>
                <div className="text-left leading-tight">
                  <div className="text-xs font-bold text-text-primary">
                    {currentUser.staffProfile?.fullName || currentUser.email}
                  </div>
                  <div className="text-[10px] text-text-muted">კონტენტ მენეჯერი</div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1 cursor-pointer transition"
            >
              <span className="material-symbols-outlined text-base">logout</span>
              <span className="hidden sm:inline">გასვლა</span>
            </button>
          </div>
        </header>

        {/* TOAST */}
        {toast && (
          <div
            className={`fixed top-20 right-6 z-50 px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold flex items-center gap-2 animate-in fade-in ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="material-symbols-outlined text-lg">
              {toast.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{toast.text}</span>
          </div>
        )}

        {/* CMS SPLIT BODY */}
        <div className="flex-1 flex min-h-[calc(100vh-4rem)]">
          {/* LEFT CMS SIDEBAR */}
          <aside
            className={`bg-slate-900 text-slate-200 border-r border-slate-800 shrink-0 transition-all duration-200 flex flex-col justify-between ${
              isSidebarOpen ? 'w-64' : 'w-[68px]'
            }`}
          >
            <div className="p-3 space-y-1.5">
              {isSidebarOpen && (
                <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  კონტენტის მართვის პანელი
                </div>
              )}

              {[
                { key: 'overview' as CmsTab, label: 'მიმოხილვა (Dashboard)', icon: 'dashboard' },
                {
                  key: 'pages' as CmsTab,
                  label: `გვერდები & სექციები (${sections.length})`,
                  icon: 'view_quilt',
                },
                {
                  key: 'posts' as CmsTab,
                  label: `სიახლეები & ივენთები (${posts.length})`,
                  icon: 'newspaper',
                },
                {
                  key: 'media' as CmsTab,
                  label: `მედია ბიბლიოთეკა (${media.length})`,
                  icon: 'perm_media',
                },
              ].map((item) => {
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    title={item.label}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      isActive
                        ? 'bg-violet-600 text-white shadow-md'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px] shrink-0">
                      {item.icon}
                    </span>
                    {isSidebarOpen && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}

              <div className="pt-4 mt-4 border-t border-slate-800 space-y-1">
                {isSidebarOpen && (
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    საჯარო გვერდები
                  </div>
                )}
                {[
                  { href: '/', label: 'მთავარი გვერდი (/)', icon: 'home' },
                  { href: '/about', label: 'ჩვენს შესახებ (/about)', icon: 'info' },
                  { href: '/contact', label: 'კონტაქტი (/contact)', icon: 'contact_mail' },
                ].map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    title={link.label}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="material-symbols-outlined text-[18px] text-slate-400 shrink-0">
                        {link.icon}
                      </span>
                      {isSidebarOpen && <span className="truncate">{link.label}</span>}
                    </div>
                    {isSidebarOpen && (
                      <span className="material-symbols-outlined text-[14px] text-slate-500">
                        open_in_new
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>

            {isSidebarOpen && (
              <div className="p-3 m-3 rounded-xl bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Live PostgreSQL CMS
                </div>
                <p className="text-slate-400 leading-relaxed">
                  ყველა ტექსტი, ბანერი, სიახლე და სურათი ინახება PostgreSQL ბაზაში და მომენტალურად აისახება საჯარო საიტზე.
                </p>
              </div>
            )}
          </aside>

          {/* MAIN CMS WORKSPACE */}
          <main className="flex-1 p-4 lg:p-8 overflow-y-auto space-y-6">
            <MonitoringReadOnlyAlert />
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-text-muted">
                <div className="w-8 h-8 border-3 border-violet-500/30 border-t-violet-600 rounded-full animate-spin" />
                <span className="text-xs font-medium">CMS მონაცემები იტვირთება PostgreSQL ბაზიდან...</span>
              </div>
            ) : (
              <>
                {/* TAB 1: OVERVIEW */}
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h1 className="text-headline-lg font-bold text-text-primary">
                          კონტენტ მენეჯერის პანელი (CMS)
                        </h1>
                        <p className="text-body-sm text-text-muted mt-1">
                          მართეთ საიტის გვერდები, ტექსტური ბლოკები, სიახლეები, ივენთები და მედია ერთიან სივრცეში.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={openCreatePostModal}
                          className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                        >
                          <span className="material-symbols-outlined text-base">add_circle</span>
                          <span>ახალი სიახლის / ივენთის დამატება</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-surface-card rounded-2xl border border-border-subtle p-5 shadow-sm">
                        <div className="flex items-center justify-between text-xs text-text-muted">
                          <span>საიტის სექციები</span>
                          <span className="material-symbols-outlined text-violet-600">view_quilt</span>
                        </div>
                        <div className="mt-2 text-2xl font-bold text-text-primary">{stats.totalSections}</div>
                        <div className="mt-2 text-[11px] text-emerald-700 font-medium">
                          {stats.visibleSections} ხილული • {stats.hiddenSections} დამალული
                        </div>
                      </div>

                      <div className="bg-surface-card rounded-2xl border border-border-subtle p-5 shadow-sm">
                        <div className="flex items-center justify-between text-xs text-text-muted">
                          <span>სიახლეები &amp; ივენთები</span>
                          <span className="material-symbols-outlined text-primary">newspaper</span>
                        </div>
                        <div className="mt-2 text-2xl font-bold text-text-primary">{stats.totalPosts}</div>
                        <div className="mt-2 text-[11px] text-text-muted font-medium">
                          {stats.publishedPosts} გამოქვეყნებული • {stats.draftPosts} დრაფტი
                        </div>
                      </div>

                      <div className="bg-surface-card rounded-2xl border border-border-subtle p-5 shadow-sm">
                        <div className="flex items-center justify-between text-xs text-text-muted">
                          <span>მედია ბიბლიოთეკა</span>
                          <span className="material-symbols-outlined text-amber-600">perm_media</span>
                        </div>
                        <div className="mt-2 text-2xl font-bold text-text-primary">{stats.mediaCount}</div>
                        <div className="mt-2 text-[11px] text-text-muted">სურათები და ბანერები</div>
                      </div>

                      <div className="bg-surface-card rounded-2xl border border-border-subtle p-5 shadow-sm">
                        <div className="flex items-center justify-between text-xs text-text-muted">
                          <span>სწრაფი რედაქტირება</span>
                          <span className="material-symbols-outlined text-emerald-600">edit_note</span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {(['home', 'about', 'contact'] as const).map((pk) => (
                            <button
                              key={pk}
                              type="button"
                              onClick={() => {
                                setPageFilter(pk);
                                setActiveTab('pages');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-violet-50 hover:text-violet-700 text-xs font-semibold cursor-pointer transition"
                            >
                              {pk === 'home' ? 'მთავარი (/)' : pk === 'about' ? 'ჩვენს შესახებ' : 'კონტაქტი'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: PAGES & SECTIONS EDITOR */}
                {activeTab === 'pages' && (
                  <div className="space-y-5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <h1 className="text-headline-lg font-bold text-text-primary flex items-center gap-2">
                          <span className="material-symbols-outlined text-violet-600">view_quilt</span>
                          საიტის გვერდები &amp; სექციები (Block Editor)
                        </h1>
                        <p className="text-body-sm text-text-muted mt-1">
                          აირჩიეთ გვერდი, შეცვალეთ ტექსტები, ატვირთეთ/აირჩიეთ სურათები ან ჩართეთ/გამორთეთ სექციის ხილვადობა.
                        </p>
                      </div>
                      <Link
                        href={
                          pageFilter === 'about'
                            ? '/about'
                            : pageFilter === 'contact'
                            ? '/contact'
                            : '/'
                        }
                        target="_blank"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-border-subtle hover:border-violet-400 text-xs font-semibold shadow-2xs transition shrink-0"
                      >
                        <span className="material-symbols-outlined text-base text-violet-600">visibility</span>
                        <span>არჩეული გვერდის ნახვა ↗</span>
                      </Link>
                    </div>

                    {/* Page Filter Tabs */}
                    <div className="flex flex-wrap items-center gap-2 bg-surface-card p-2 rounded-2xl border border-border-subtle shadow-2xs">
                      {[
                        { key: 'home' as const, label: '🏠 მთავარი გვერდი (/)' },
                        { key: 'about' as const, label: 'ℹ️ ჩვენს შესახებ (/about)' },
                        { key: 'contact' as const, label: '📞 კონტაქტი (/contact)' },
                        { key: 'ALL' as const, label: `ყველა სექცია (${sections.length})` },
                      ].map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setPageFilter(tab.key);
                            const first = sections.find(
                              (s) => tab.key === 'ALL' || s.pageKey === tab.key,
                            );
                            if (first) setExpandedSectionKey(first.key);
                          }}
                          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                            pageFilter === tab.key
                              ? 'bg-violet-600 text-white shadow-sm'
                              : 'text-text-muted hover:bg-slate-100 hover:text-text-primary'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Section Accordion Editor Cards */}
                    <div className="space-y-4">
                      {filteredSections.map((section) => {
                        const draft = draftsByKey[section.key] || {
                          isVisible: section.isVisible,
                          sectionLabel: section.sectionLabel,
                          content: section.content || {},
                        };
                        const isExpanded = expandedSectionKey === section.key;
                        const isSaving = savingSectionKey === section.key;
                        const fieldEntries = Object.entries(draft.content || {});

                        return (
                          <div
                            key={section.key}
                            className={`bg-surface-card rounded-2xl border transition shadow-sm overflow-hidden ${
                              isExpanded ? 'border-violet-300 ring-1 ring-violet-200' : 'border-border-subtle'
                            }`}
                          >
                            {/* Section Accordion Header */}
                            <div className="px-5 py-4 bg-slate-50/80 border-b border-border-subtle flex flex-wrap items-center justify-between gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSectionKey(isExpanded ? '' : section.key)
                                }
                                className="flex items-center gap-3 text-left flex-1 min-w-[220px] cursor-pointer"
                              >
                                <span
                                  className={`material-symbols-outlined text-violet-600 transition-transform ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                >
                                  expand_more
                                </span>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-sm text-text-primary">
                                      {section.sectionLabel}
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-white border border-border-subtle font-mono text-[10px] text-text-muted">
                                      {section.key}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary text-[10px] font-semibold">
                                      {section.pageLabel}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-text-muted mt-0.5">
                                    ბოლო რედაქტორი: {section.updatedByName || 'System Seed'}
                                  </div>
                                </div>
                              </button>

                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  disabled={isMonitoringMode}
                                  title={disabledTitle}
                                  onClick={() => toggleDraftVisibility(section.key)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed ${
                                    draft.isVisible
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-sm">
                                    {draft.isVisible ? 'visibility' : 'visibility_off'}
                                  </span>
                                  <span>{draft.isVisible ? 'ხილულია საიტზე' : 'დამალულია'}</span>
                                </button>
                              </div>
                            </div>

                            {/* Expanded Editor Body */}
                            {isExpanded && (
                              <div className="p-5 space-y-5">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  {fieldEntries.map(([fieldKey, fieldValue]) => {
                                    const label = FIELD_LABELS_KA[fieldKey] || fieldKey;
                                    const isLong = isLongFieldKey(fieldKey);
                                    const isImage = isImageFieldKey(fieldKey);
                                    const strVal = fieldValue == null ? '' : String(fieldValue);

                                    if (isImage) {
                                      return (
                                        <div
                                          key={fieldKey}
                                          className="md:col-span-2 p-4 rounded-xl bg-slate-50 border border-border-subtle space-y-3"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <label className="text-xs font-bold text-text-primary">
                                              {label}
                                            </label>
                                            <div className="flex items-center gap-2">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setMediaPickerTarget({
                                                    kind: 'section',
                                                    sectionKey: section.key,
                                                    fieldKey,
                                                  })
                                                }
                                                className="px-2.5 py-1 rounded-lg bg-white border border-border-subtle hover:border-violet-400 text-xs font-semibold text-violet-700 flex items-center gap-1 cursor-pointer"
                                              >
                                                <span className="material-symbols-outlined text-sm">
                                                  perm_media
                                                </span>
                                                <span>მედია ბიბლიოთეკიდან არჩევა</span>
                                              </button>
                                              <label className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer">
                                                <span className="material-symbols-outlined text-sm">
                                                  upload
                                                </span>
                                                <span>ატვირთვა</span>
                                                <input
                                                  type="file"
                                                  accept="image/*"
                                                  disabled={isMonitoringMode}
                                                  className="hidden"
                                                  onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (file) {
                                                      handleUploadMediaFile(
                                                        file,
                                                        section.sectionLabel,
                                                        {
                                                          kind: 'section',
                                                          sectionKey: section.key,
                                                          fieldKey,
                                                        },
                                                      );
                                                    }
                                                  }}
                                                />
                                              </label>
                                            </div>
                                          </div>
                                          <input
                                            type="text"
                                            value={strVal}
                                            onChange={(e) =>
                                              updateDraftField(section.key, fieldKey, e.target.value)
                                            }
                                            placeholder="/uploads/documents/... ან https://..."
                                            className="w-full px-3 py-2 rounded-lg bg-white border border-border-subtle text-xs font-mono"
                                          />
                                          {strVal && (
                                            <div className="flex items-center gap-3">
                                              <img
                                                src={resolveMediaUrl(strVal)}
                                                alt={label}
                                                className="h-20 w-36 object-cover rounded-lg border border-border-subtle bg-white"
                                              />
                                              <button
                                                type="button"
                                                disabled={isMonitoringMode}
                                                title={disabledTitle}
                                                onClick={() =>
                                                  updateDraftField(section.key, fieldKey, '')
                                                }
                                                className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                              >
                                                სურათის მოშლა
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    }

                                    return (
                                      <div
                                        key={fieldKey}
                                        className={isLong ? 'md:col-span-2' : ''}
                                      >
                                        <label className="block text-xs font-bold text-text-primary mb-1.5">
                                          {label}
                                        </label>
                                        {isLong ? (
                                          <textarea
                                            rows={3}
                                            value={strVal}
                                            onChange={(e) =>
                                              updateDraftField(section.key, fieldKey, e.target.value)
                                            }
                                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-border-subtle focus:border-violet-500 focus:outline-none text-xs leading-relaxed"
                                          />
                                        ) : (
                                          <input
                                            type="text"
                                            value={strVal}
                                            onChange={(e) =>
                                              updateDraftField(section.key, fieldKey, e.target.value)
                                            }
                                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-border-subtle focus:border-violet-500 focus:outline-none text-xs"
                                          />
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    disabled={isSaving || isMonitoringMode}
                                    title={disabledTitle}
                                    onClick={() => handleResetSection(section.key)}
                                    className="px-3.5 py-2 rounded-xl border border-border-subtle bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-text-muted hover:text-text-primary flex items-center gap-1.5 cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
                                  >
                                    <span className="material-symbols-outlined text-base">
                                      restart_alt
                                    </span>
                                    <span>საწყის ტექსტზე დაბრუნება</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isSaving || isMonitoringMode}
                                    title={disabledTitle}
                                    onClick={() => handleSaveSection(section.key)}
                                    className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
                                  >
                                    <span className="material-symbols-outlined text-base">save</span>
                                    <span>
                                      {isSaving ? 'ინახება...' : 'ცვლილებების შენახვა & გამოქვეყნება'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 3: POSTS / NEWS / EVENTS MANAGER */}
                {activeTab === 'posts' && (
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h1 className="text-headline-lg font-bold text-text-primary flex items-center gap-2">
                          <span className="material-symbols-outlined text-violet-600">newspaper</span>
                          სიახლეები, ივენთები &amp; ბლოგი (Posts)
                        </h1>
                        <p className="text-body-sm text-text-muted mt-1">
                          დაამატეთ, შეცვალეთ, გადაიყვანეთ დრაფტში ან წაშალეთ საიტზე განთავსებული სიახლეები და ღონისძიებები.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isMonitoringMode}
                        title={disabledTitle}
                        onClick={openCreatePostModal}
                        className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-base">add_circle</span>
                        <span>+ ახალი სიახლე / ივენთი</span>
                      </button>
                    </div>

                    {/* Filters */}
                    <div className="bg-surface-card p-4 rounded-2xl border border-border-subtle shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          { key: 'ALL' as const, label: `ყველა (${posts.length})` },
                          {
                            key: 'PUBLISHED' as const,
                            label: `გამოქვეყნებული (${stats.publishedPosts})`,
                          },
                          { key: 'DRAFT' as const, label: `დრაფტი (${stats.draftPosts})` },
                        ].map((s) => (
                          <button
                            key={s.key}
                            type="button"
                            onClick={() => setPostStatusFilter(s.key)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                              postStatusFilter === s.key
                                ? 'bg-violet-600 text-white'
                                : 'bg-slate-100 text-text-muted hover:text-text-primary'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                        <select
                          value={postCategoryFilter}
                          onChange={(e) => setPostCategoryFilter(e.target.value)}
                          className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white text-xs font-semibold"
                        >
                          <option value="ALL">ყველა კატეგორია</option>
                          {POST_CATEGORIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="relative w-full lg:w-72">
                        <span className="material-symbols-outlined text-base text-text-muted absolute left-3 top-2.5">
                          search
                        </span>
                        <input
                          type="text"
                          value={postSearch}
                          onChange={(e) => setPostSearch(e.target.value)}
                          placeholder="ძებნა სათაურით ან ავტორით..."
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-border-subtle bg-slate-50 focus:bg-white text-xs"
                        />
                      </div>
                    </div>

                    {/* Posts List */}
                    {filteredPosts.length === 0 ? (
                      <div className="bg-surface-card rounded-2xl border border-border-subtle p-12 text-center text-text-muted text-xs">
                        ამ ფილტრით სიახლეები ან ივენთები ვერ მოიძებნა.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                        {filteredPosts.map((post) => (
                          <div
                            key={post.id}
                            className="bg-surface-card rounded-2xl border border-border-subtle shadow-sm overflow-hidden flex flex-col justify-between"
                          >
                            <div>
                              <div className="h-40 bg-slate-100 relative overflow-hidden">
                                {post.coverImage ? (
                                  <img
                                    src={resolveMediaUrl(post.coverImage)}
                                    alt={post.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                                    <span className="material-symbols-outlined text-4xl">article</span>
                                    <span className="text-[11px] mt-1">სურათი არჩეული არ არის</span>
                                  </div>
                                )}
                                <span
                                  className={`absolute top-3 right-3 px-2.5 py-0.5 rounded-full text-[10px] font-bold shadow-xs ${
                                    post.published
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-amber-500 text-white'
                                  }`}
                                >
                                  {post.published ? 'გამოქვეყნებული' : 'დრაფტი'}
                                </span>
                                <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-white/95 text-primary text-[10px] font-bold shadow-xs">
                                  {post.categoryKa || post.category}
                                </span>
                              </div>

                              <div className="p-4 space-y-2">
                                <div className="text-[11px] text-text-muted flex items-center justify-between">
                                  <span>{post.date}</span>
                                  <span>{post.authorName}</span>
                                </div>
                                <h3 className="font-bold text-sm text-text-primary line-clamp-2">
                                  {post.title}
                                </h3>
                                <p className="text-xs text-text-muted line-clamp-3">
                                  {post.excerpt || post.content}
                                </p>
                              </div>
                            </div>

                            <div className="px-4 py-3 bg-slate-50 border-t border-border-subtle flex items-center justify-between gap-2">
                              <button
                                type="button"
                                disabled={isMonitoringMode}
                                title={disabledTitle}
                                onClick={() => handleTogglePostPublish(post)}
                                className="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-100 text-[11px] font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                {post.published ? 'დაფარვა (დრაფტი)' : 'გამოქვეყნება'}
                              </button>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isMonitoringMode}
                                  title={disabledTitle}
                                  onClick={() => openEditPostModal(post)}
                                  className="px-2.5 py-1.5 rounded-lg bg-violet-50 border border-violet-200 text-violet-700 hover:bg-violet-100 text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                  <span className="material-symbols-outlined text-sm">edit</span>
                                  <span>რედაქტირება</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isMonitoringMode}
                                  title={disabledTitle || 'წაშლა'}
                                  onClick={() => handleDeletePost(post)}
                                  className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                  <span className="material-symbols-outlined text-sm">delete</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: MEDIA LIBRARY */}
                {activeTab === 'media' && (
                  <div className="space-y-5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <h1 className="text-headline-lg font-bold text-text-primary flex items-center gap-2">
                          <span className="material-symbols-outlined text-violet-600">perm_media</span>
                          მედია ბიბლიოთეკა (Media Library)
                        </h1>
                        <p className="text-body-sm text-text-muted mt-1">
                          ატვირთეთ ბანერები, სიახლეების სურათები და ილუსტრაციები საიტზე გამოსაყენებლად.
                        </p>
                      </div>
                    </div>

                    {/* Upload Bar */}
                    <div className="bg-surface-card rounded-2xl border border-dashed border-violet-300 p-5 flex flex-col md:flex-row items-stretch md:items-center gap-3">
                      <input
                        type="text"
                        value={mediaAltText}
                        onChange={(e) => setMediaAltText(e.target.value)}
                        placeholder="სურათის აღწერა / Alt ტექსტი (არასავალდებულო)"
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-border-subtle bg-slate-50 text-xs"
                      />
                      <input
                        ref={directUploadRef}
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadMediaFile(file, mediaAltText);
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingMedia || isMonitoringMode}
                        title={disabledTitle}
                        onClick={() => directUploadRef.current?.click()}
                        className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-base">cloud_upload</span>
                        <span>{uploadingMedia ? 'იტვირთება...' : 'ახალი სურათის ატვირთვა'}</span>
                      </button>
                    </div>

                    {media.length === 0 ? (
                      <div className="bg-surface-card rounded-2xl border border-border-subtle p-12 text-center text-text-muted text-xs">
                        მედია ბიბლიოთეკა ცარიელია. ატვირთეთ პირველი სურათი ზემოთ მოცემული ღილაკით.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {media.map((m) => (
                          <div
                            key={m.id}
                            className="bg-surface-card rounded-2xl border border-border-subtle overflow-hidden shadow-sm flex flex-col justify-between"
                          >
                            <div className="h-36 bg-slate-100 flex items-center justify-center overflow-hidden">
                              {m.mimeType.startsWith('image/') ? (
                                <img
                                  src={resolveMediaUrl(m.fileUrl)}
                                  alt={m.altText || m.fileName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span className="material-symbols-outlined text-4xl text-slate-400">
                                  description
                                </span>
                              )}
                            </div>
                            <div className="p-3 space-y-2">
                              <div className="text-xs font-bold truncate" title={m.fileName}>
                                {m.fileName}
                              </div>
                              <div className="text-[10px] text-text-muted flex justify-between">
                                <span>{m.sizeFormatted || ''}</span>
                                <span>{m.uploadedByName || ''}</span>
                              </div>
                              <div className="flex items-center justify-between gap-1 pt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(m.fileUrl);
                                    showToast('success', 'ბმული დაკოპირდა!');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold cursor-pointer flex-1"
                                >
                                  URL კოპირება
                                </button>
                                <button
                                  type="button"
                                  disabled={isMonitoringMode}
                                  title={disabledTitle || 'წაშლა'}
                                  onClick={() => handleDeleteMedia(m.id, m.fileName)}
                                  className="p-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                  <span className="material-symbols-outlined text-sm">delete</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </main>
        </div>

        {/* POST CREATE / EDIT MODAL */}
        {isPostModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-surface-card rounded-2xl border border-border-subtle shadow-2xl max-w-2xl w-full p-6 space-y-5 my-8">
              <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                <h2 className="text-headline-sm font-bold text-text-primary flex items-center gap-2">
                  <span className="material-symbols-outlined text-violet-600">edit_note</span>
                  <span>
                    {editingPostId
                      ? 'სიახლის / ივენთის რედაქტირება'
                      : 'ახალი სიახლის / ივენთის დამატება'}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => setIsPostModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-text-muted cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <form onSubmit={handleSavePost} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold mb-1">
                    სათაური <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    placeholder="მაგ: Debitinfo.GE-სა და ბიზნეს ასოციაციის ერთობლივი ფორუმი..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border-subtle text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold mb-1">კატეგორია</label>
                    <select
                      value={postCategoryCode}
                      onChange={(e) => setPostCategoryCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-border-subtle bg-white text-xs font-medium"
                    >
                      {POST_CATEGORIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <label className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-border-subtle bg-slate-50 cursor-pointer">
                      <span className="text-xs font-bold">გამოქვეყნება საჯარო საიტზე</span>
                      <input
                        type="checkbox"
                        checked={postPublished}
                        onChange={(e) => setPostPublished(e.target.checked)}
                        className="w-4 h-4 accent-violet-600"
                      />
                    </label>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-border-subtle space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold">ყდის სურათი (Cover Image)</label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMediaPickerTarget({ kind: 'postCover' })}
                        className="px-2.5 py-1 rounded-lg bg-white border border-border-subtle text-xs font-semibold text-violet-700 cursor-pointer"
                      >
                        ბიბლიოთეკიდან არჩევა
                      </button>
                      <label className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-xs font-semibold cursor-pointer">
                        სურათის ატვირთვა
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadMediaFile(f, postTitle || f.name, { kind: 'postCover' });
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={postCoverImage}
                    onChange={(e) => setPostCoverImage(e.target.value)}
                    placeholder="სურათის URL ან /uploads/documents/..."
                    className="w-full px-3 py-2 rounded-lg border border-border-subtle bg-white text-xs font-mono"
                  />
                  {postCoverImage && (
                    <img
                      src={resolveMediaUrl(postCoverImage)}
                      alt="Cover Preview"
                      className="h-24 w-44 object-cover rounded-lg border border-border-subtle"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">მოკლე ანოტაცია (Excerpt)</label>
                  <textarea
                    rows={2}
                    value={postExcerpt}
                    onChange={(e) => setPostExcerpt(e.target.value)}
                    placeholder="ბარათზე გამოსაჩენი 1-2 წინადადება..."
                    className="w-full px-3.5 py-2 rounded-xl border border-border-subtle text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">
                    სრული ტექსტი <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={postContent}
                    onChange={(e) => setPostContent(e.target.value)}
                    placeholder="სტატიის ან ივენთის სრული ტექსტი..."
                    className="w-full px-3.5 py-2 rounded-xl border border-border-subtle text-xs leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">ავტორი</label>
                    <input
                      type="text"
                      value={postAuthorName}
                      onChange={(e) => setPostAuthorName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-border-subtle text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">ავტორის პოზიცია</label>
                    <input
                      type="text"
                      value={postAuthorRole}
                      onChange={(e) => setPostAuthorRole(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-border-subtle text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">თეგები (მძიმით)</label>
                    <input
                      type="text"
                      value={postTagsText}
                      onChange={(e) => setPostTagsText(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-border-subtle text-xs"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-border-subtle flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPostModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-border-subtle text-xs font-semibold cursor-pointer"
                  >
                    გაუქმება
                  </button>
                  <button
                    type="submit"
                    disabled={savingPost || isMonitoringMode}
                    title={disabledTitle}
                    className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {savingPost ? 'ინახება...' : editingPostId ? 'განახლება' : 'დამატება'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MEDIA PICKER MODAL */}
        {mediaPickerTarget && (
          <div className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-surface-card rounded-2xl border border-border-subtle shadow-2xl max-w-3xl w-full p-5 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                <h3 className="font-bold text-sm">აირჩიეთ სურათი მედია ბიბლიოთეკიდან</h3>
                <button
                  type="button"
                  onClick={() => setMediaPickerTarget(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
              {media.length === 0 ? (
                <div className="py-10 text-center text-xs text-text-muted">
                  ბიბლიოთეკა ცარიელია — ატვირთეთ სურათი პირდაპირ.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {media.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (mediaPickerTarget.kind === 'section') {
                          updateDraftField(
                            mediaPickerTarget.sectionKey,
                            mediaPickerTarget.fieldKey,
                            m.fileUrl,
                          );
                        } else {
                          setPostCoverImage(m.fileUrl);
                        }
                        setMediaPickerTarget(null);
                      }}
                      className="rounded-xl border border-border-subtle hover:border-violet-500 overflow-hidden text-left transition cursor-pointer bg-white"
                    >
                      <img
                        src={resolveMediaUrl(m.fileUrl)}
                        alt={m.altText || m.fileName}
                        className="h-28 w-full object-cover"
                      />
                      <div className="p-2 text-[11px] font-semibold truncate">{m.fileName}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
  );
}
