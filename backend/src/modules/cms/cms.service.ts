import {
  Injectable,
  NotFoundException,
  BadRequestException,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as fs from 'fs';
import * as path from 'path';

export interface DefaultCmsSection {
  key: string;
  pageKey: 'home' | 'about' | 'contact';
  pageLabel: string;
  sectionLabel: string;
  sortOrder: number;
  isVisible: boolean;
  content: Record<string, any>;
}

export const DEFAULT_CMS_SECTIONS: DefaultCmsSection[] = [
  {
    key: 'home.hero',
    pageKey: 'home',
    pageLabel: 'მთავარი გვერდი (/)',
    sectionLabel: 'მთავარი ბანერი & სლაიდერი (Hero)',
    sortOrder: 1,
    isVisible: true,
    content: {
      trustBadge: 'ოფიციალური მონაცემთა გადამცემი პლატფორმა',
      slide1Title:
        'მიიღე ინფორმაცია საკუთარ დებიტორულ დავალიანებაზე ან შენს სახელზე არსებულ დავალიანებაზე უფასოდ — ხელი რომ არ შეგეშალოს ბიზნეს საქმიანობაში',
      slide1Subtitle:
        'გამჭვირვალე ფინანსური რისკების შემცირება, რეალურ დროში RS.GE ინტეგრაცია და დებიტორთა რეესტრის მონიტორინგი ერთიან ეროვნულ სივრცეში.',
      slide2Title: 'მართე ფინანსური რისკები და დაიცავი შენი ბიზნესი რეალურ დროში',
      slide2Subtitle:
        'დებიტორული ანალიტიკა, ავტომატური სამართლებრივი შეტყობინებები და კონტრაგენტის საკრედიტო რეიტინგის მყისიერი შემოწმება.',
      versionText: 'სისტემის ვერსია 2.4.0',
      registryBoxTitle: 'გადამოწმება ბაზაში',
      registryBoxSubtitle: 'შეამოწმეთ დავალიანების სტატუსი რეესტრში',
      heroBannerImageUrl: '',
    },
  },
  {
    key: 'home.stats',
    pageKey: 'home',
    pageLabel: 'მთავარი გვერდი (/)',
    sectionLabel: 'სტატისტიკა & პარტნიორების ზოლი',
    sortOrder: 2,
    isVisible: true,
    content: {
      stat1Label: 'მართული პორტფელი',
      stat1Value: '₾42M+',
      stat1Note: '+14.2% წინა კვარტალთან',
      stat2Label: 'აქტიური შემოწმება',
      stat2Value: '18,400+',
      stat2Note: 'ბოლო 30 დღე',
      stat3Label: 'მონაცემთა სიზუსტე',
      stat3Value: '99.4%',
      stat3Note: 'RS.GE ოფიციალური წყარო',
      stat4Label: 'პარტნიორი კომპანია',
      stat4Value: '350+',
      stat4Note: 'საქართველოს მასშტაბით',
      partnersTitle: 'სისტემური ინტეგრატორები და პარტნიორები:',
    },
  },
  {
    key: 'home.pricing',
    pageKey: 'home',
    pageLabel: 'მთავარი გვერდი (/)',
    sectionLabel: 'ტარიფები და პაკეტების სექცია',
    sortOrder: 3,
    isVisible: true,
    content: {
      badge: 'გამჭვირვალე ფასები',
      title: 'მოქნილი ტარიფები ყველა ტიპის მომხმარებლისთვის',
      subtitle:
        'შეარჩიეთ თქვენს მოთხოვნებზე მორგებული პაკეტი პირადი საკრედიტო ისტორიის მონიტორინგისთვის ან კორპორაციული რისკების სამართავად.',
    },
  },
  {
    key: 'home.blog_header',
    pageKey: 'home',
    pageLabel: 'მთავარი გვერდი (/)',
    sectionLabel: 'სიახლეების & ბლოგის სექციის სათაური',
    sortOrder: 4,
    isVisible: true,
    content: {
      badge: 'ანალიტიკა და ცოდნის ბაზა',
      title: 'სასარგებლო რესურსები და სიახლეები',
      ctaLabel: 'ყველა სტატიის ნახვა',
    },
  },
  {
    key: 'home.footer',
    pageKey: 'home',
    pageLabel: 'მთავარი გვერდი (/)',
    sectionLabel: 'ქვედა პანელი (Footer), რეკვიზიტები & კონტაქტი',
    sortOrder: 5,
    isVisible: true,
    content: {
      brandDescription:
        'საქართველოს წამყვანი ციფრული პლატფორმა საკრედიტო რისკების მონიტორინგისა და დებიტორული დავალიანებების საჯარო გამჭვირვალობისთვის.',
      bogAccount: 'GE79BG0000000123456789 (GEL)',
      bogSwift: 'BOGAGE22',
      tbcAccount: 'GE02TB7000000987654321 (GEL)',
      tbcSwift: 'TBCBGE22',
      phone: '+995 (32) 2 100 200',
      email: 'info@debitinfo.ge',
      address: 'თბილისი, საქართველო',
      copyright: '© 2024 Debitinfo.GE. ყველა უფლება დაცულია. ინტეგრირებულია RS.GE სისტემასთან.',
    },
  },
  {
    key: 'about.hero',
    pageKey: 'about',
    pageLabel: 'ჩვენს შესახებ (/about)',
    sectionLabel: 'ჩვენს შესახებ — მთავარი სექცია (Hero)',
    sortOrder: 6,
    isVisible: true,
    content: {
      badge: 'ფინანსური მედიაციის ინოვაციური პლატფორმა',
      title: 'ვაკავშირებთ მხარეებს, ვაგვარებთ ჩიხურ ფინანსურ დავებს',
      subtitle:
        'Debitinfo.GE არის ნეიტრალური, ტექნოლოგიური მედიატორი, რომელიც ეხმარება კრედიტორებსა და დებიტორებს კონსტრუქციული შეთანხმების მიღწევაში, სასამართლო დავების თავიდან არიდებასა და რეპუტაციული რისკების მინიმიზაციაში.',
      heroImageUrl: '',
    },
  },
  {
    key: 'about.stats',
    pageKey: 'about',
    pageLabel: 'ჩვენს შესახებ (/about)',
    sectionLabel: 'ჩვენს შესახებ — KPI სტატისტიკა',
    sortOrder: 7,
    isVisible: true,
    content: {
      stat1Label: 'მართული პორტფელი',
      stat1Value: '₾64,800,000+',
      stat1Note: 'სრულად ვერიფიცირებული',
      stat2Label: 'წარმატების მაჩვენებელი',
      stat2Value: '94.2%',
      stat2Note: 'დარეგულირებული მედიაცია',
      stat3Label: 'პარტნიორი ქსელი',
      stat3Value: '1,240+',
      stat3Note: 'აქტიური იურიდიული პირი',
    },
  },
  {
    key: 'contact.hero',
    pageKey: 'contact',
    pageLabel: 'კონტაქტი (/contact)',
    sectionLabel: 'კონტაქტი — მთავარი ბანერი & ტელემეტრია',
    sortOrder: 8,
    isVisible: true,
    content: {
      badge: 'ოპერატიული მხარდაჭერა 24/7',
      title: 'დაგვიკავშირდით',
      subtitle:
        'ჩვენი გუნდი მზადაა უპასუხოს თქვენს შეკითხვებს და დაგეხმაროთ ფინანსური დავებისა და დავალიანებების მედიაციაში. მიიღეთ კვალიფიციური იურიდიული და ანალიტიკური კონსულტაცია.',
      responseTime: '~15 წუთი',
      mediatorsCount: '18 აკრედიტებული',
    },
  },
  {
    key: 'contact.office',
    pageKey: 'contact',
    pageLabel: 'კონტაქტი (/contact)',
    sectionLabel: 'კონტაქტი — მთავარი ოფისი & რეკვიზიტები',
    sortOrder: 9,
    isVisible: true,
    content: {
      branchTag: 'მთავარი ოფისი',
      branchTitle: 'ცენტრალური ფილიალი',
      address: 'ქ. თბილისი, ი. ჭავჭავაძის გამზ. 34, მე-5 სართული, ბიზნეს ცენტრი "Pixel"',
      workingHours: 'სამუშაო საათები: ორშ - პარ 09:00 - 19:00',
    },
  },
];

@Injectable()
export class CmsService implements OnModuleInit {
  private readonly logger = new Logger(CmsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.seedDefaultSectionsIfMissing();
  }

  async seedDefaultSectionsIfMissing() {
    try {
      for (const sec of DEFAULT_CMS_SECTIONS) {
        const existing = await this.prisma.cmsSection.findUnique({ where: { key: sec.key } });
        if (!existing) {
          await this.prisma.cmsSection.create({
            data: {
              key: sec.key,
              pageKey: sec.pageKey,
              pageLabel: sec.pageLabel,
              sectionLabel: sec.sectionLabel,
              sortOrder: sec.sortOrder,
              isVisible: sec.isVisible,
              content: sec.content,
              updatedByName: 'System Seed',
            },
          });
        }
      }
    } catch (err) {
      this.logger.warn(`Skipping CMS section seed: ${(err as Error)?.message}`);
    }
  }

  private resolveActorName(user: any): string {
    return (
      user?.staffProfile?.fullName ||
      (user?.individualProfile
        ? `${user.individualProfile.firstName || ''} ${user.individualProfile.lastName || ''}`.trim()
        : '') ||
      user?.email ||
      'კონტენტ მენეჯერი'
    );
  }

  async getPublicSections(pageKey?: string) {
    await this.seedDefaultSectionsIfMissing();
    const sections = await this.prisma.cmsSection.findMany({
      where: pageKey ? { pageKey } : undefined,
      orderBy: { sortOrder: 'asc' },
    });

    const sectionsMap: Record<string, { isVisible: boolean; content: Record<string, any> }> = {};
    for (const s of sections) {
      sectionsMap[s.key] = {
        isVisible: s.isVisible,
        content: (s.content as Record<string, any>) || {},
      };
    }
    return { sections, sectionsMap };
  }

  async getAdminOverview() {
    await this.seedDefaultSectionsIfMissing();
    const [sections, posts, media] = await Promise.all([
      this.prisma.cmsSection.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.blogPost.findMany({ orderBy: { publishedAt: 'desc' } }),
      this.prisma.cmsMedia.findMany({ orderBy: { createdAt: 'desc' } }),
    ]);

    return {
      sections,
      posts: posts.map((p) => this.formatPost(p)),
      media,
    };
  }

  async updateSection(
    key: string,
    dto: { isVisible?: boolean; sectionLabel?: string; content?: Record<string, any> },
    user: any,
  ) {
    const existing = await this.prisma.cmsSection.findUnique({ where: { key } });
    if (!existing) {
      throw new NotFoundException(`სექცია (${key}) ვერ მოიძებნა`);
    }

    const actorName = this.resolveActorName(user);
    const mergedContent =
      dto.content && typeof dto.content === 'object'
        ? { ...((existing.content as Record<string, any>) || {}), ...dto.content }
        : existing.content;

    const updated = await this.prisma.cmsSection.update({
      where: { key },
      data: {
        isVisible: typeof dto.isVisible === 'boolean' ? dto.isVisible : existing.isVisible,
        sectionLabel: dto.sectionLabel?.trim() || existing.sectionLabel,
        content: mergedContent as any,
        updatedById: user?.id || null,
        updatedByName: actorName,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'CMS_UPDATE_SECTION',
        entity: 'CMS_SECTION',
        entityId: key,
        metadata: { key, pageKey: updated.pageKey, isVisible: updated.isVisible, updatedBy: actorName },
      },
    });

    return updated;
  }

  async resetSection(key: string, user: any) {
    const def = DEFAULT_CMS_SECTIONS.find((s) => s.key === key);
    if (!def) {
      throw new NotFoundException(`სტანდარტული სექცია (${key}) ვერ მოიძებნა`);
    }
    const actorName = this.resolveActorName(user);
    return this.prisma.cmsSection.upsert({
      where: { key },
      update: {
        isVisible: def.isVisible,
        sectionLabel: def.sectionLabel,
        content: def.content,
        updatedById: user?.id || null,
        updatedByName: actorName,
      },
      create: {
        key: def.key,
        pageKey: def.pageKey,
        pageLabel: def.pageLabel,
        sectionLabel: def.sectionLabel,
        sortOrder: def.sortOrder,
        isVisible: def.isVisible,
        content: def.content,
        updatedById: user?.id || null,
        updatedByName: actorName,
      },
    });
  }

  private formatPost(p: any) {
    return {
      id: p.id,
      title: p.title,
      slug: p.slug,
      category: p.categoryKa || p.category,
      categoryCode: p.category,
      categoryKa: p.categoryKa,
      excerpt: p.excerpt,
      content: p.content,
      coverImage: p.coverImage || null,
      author: p.authorName,
      authorName: p.authorName,
      authorRole: p.authorRole,
      published: p.published,
      date: p.publishedAt.toLocaleDateString('ka-GE'),
      publishedAt: p.publishedAt.toISOString(),
      readTime: `${Math.max(2, Math.ceil((p.content?.length || 300) / 500))} წთ`,
      viewsCount: p.viewsCount,
      tags: p.tags || [],
    };
  }

  async getPublicPosts() {
    const posts = await this.prisma.blogPost.findMany({
      where: { published: true },
      orderBy: { publishedAt: 'desc' },
    });
    return posts.map((p) => this.formatPost(p));
  }

  async createPost(dto: any, user: any) {
    const title = String(dto?.title || '').trim();
    if (!title) {
      throw new BadRequestException('სტატიის / სიახლის სათაური სავალდებულოა');
    }

    const category = String(dto?.categoryCode || dto?.category || 'news').trim() || 'news';
    const categoryKa =
      String(dto?.categoryKa || '').trim() ||
      (category === 'credit_risks'
        ? 'საკრედიტო რისკები'
        : category === 'tax_updates'
        ? 'საგადასახადო სიახლეები'
        : category === 'legal_mediation'
        ? 'სამართლებრივი მედიაცია'
        : category === 'financial_literacy'
        ? 'ფინანსური განათლება'
        : 'სიახლეები');
    const content = String(dto?.content || dto?.excerpt || title).trim();
    const excerpt = String(dto?.excerpt || content.slice(0, 180)).trim();
    const authorName = String(dto?.authorName || '').trim() || this.resolveActorName(user);
    const authorRole = String(dto?.authorRole || '').trim() || 'კონტენტ მენეჯერი';
    const slug = `post-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const created = await this.prisma.blogPost.create({
      data: {
        title,
        slug,
        category,
        categoryKa,
        excerpt,
        content,
        coverImage: dto?.coverImage?.trim() || null,
        authorId: user?.id || null,
        authorName,
        authorRole,
        published: typeof dto?.published === 'boolean' ? dto.published : true,
        tags: Array.isArray(dto?.tags) ? dto.tags : [categoryKa],
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'CMS_CREATE_POST',
        entity: 'BLOG_POST',
        entityId: created.id,
        metadata: { title: created.title, published: created.published, authorName },
      },
    });

    return this.formatPost(created);
  }

  async updatePost(id: string, dto: any, user: any) {
    const existing = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('სტატია / სიახლე ვერ მოიძებნა');
    }

    const nextCategory = dto?.categoryCode !== undefined ? String(dto.categoryCode).trim() : existing.category;
    const nextCategoryKa =
      dto?.categoryKa !== undefined ? String(dto.categoryKa).trim() : existing.categoryKa;

    const updated = await this.prisma.blogPost.update({
      where: { id },
      data: {
        title: dto?.title !== undefined ? String(dto.title).trim() : undefined,
        category: nextCategory,
        categoryKa: nextCategoryKa,
        excerpt: dto?.excerpt !== undefined ? String(dto.excerpt).trim() : undefined,
        content: dto?.content !== undefined ? String(dto.content).trim() : undefined,
        coverImage: dto?.coverImage !== undefined ? (dto.coverImage?.trim() || null) : undefined,
        authorName: dto?.authorName !== undefined ? String(dto.authorName).trim() : undefined,
        authorRole: dto?.authorRole !== undefined ? String(dto.authorRole).trim() : undefined,
        published: typeof dto?.published === 'boolean' ? dto.published : undefined,
        tags: Array.isArray(dto?.tags) ? dto.tags : undefined,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'CMS_UPDATE_POST',
        entity: 'BLOG_POST',
        entityId: id,
        metadata: { title: updated.title, published: updated.published },
      },
    });

    return this.formatPost(updated);
  }

  async deletePost(id: string, user: any) {
    const existing = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('სტატია / სიახლე ვერ მოიძებნა');
    }
    await this.prisma.blogPost.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || null,
        action: 'CMS_DELETE_POST',
        entity: 'BLOG_POST',
        entityId: id,
        metadata: { title: existing.title },
      },
    });

    return { success: true, id };
  }

  async uploadMedia(req: any, user: any) {
    if (typeof req.isMultipart !== 'function' || !req.isMultipart()) {
      throw new BadRequestException('მოთხოვნა უნდა იყოს multipart/form-data ფორმატში');
    }

    let originalName = 'media_asset.png';
    let mimeType = 'image/png';
    let buffer: Buffer | null = null;
    let altText = '';

    for await (const part of req.parts()) {
      if (part.type === 'file') {
        originalName = part.filename || 'media_asset.png';
        mimeType = part.mimetype || 'application/octet-stream';
        buffer = await part.toBuffer();
      } else if (part.fieldname === 'altText') {
        altText = String(part.value || '').trim();
      }
    }

    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('მედია ფაილი არ არის არჩეული');
    }

    const uploadsDir = path.resolve(process.cwd(), 'backend', 'uploads', 'documents');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const ext = path.extname(originalName) || '.png';
    const safeBase = path
      .basename(originalName, ext)
      .replace(/[^a-zA-Z0-9_\u10A0-\u10FF-]/g, '_');
    const uniqueName = `cms_${Date.now()}_${safeBase}${ext}`;
    const filePath = path.join(uploadsDir, uniqueName);
    await fs.promises.writeFile(filePath, buffer);

    const sizeBytes = buffer.length;
    const sizeFormatted =
      sizeBytes >= 1024 * 1024
        ? `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`
        : sizeBytes >= 1024
        ? `${(sizeBytes / 1024).toFixed(1)} KB`
        : `${sizeBytes} B`;

    const actorName = this.resolveActorName(user);
    return this.prisma.cmsMedia.create({
      data: {
        fileName: originalName,
        fileUrl: `/uploads/documents/${uniqueName}`,
        mimeType,
        sizeFormatted,
        altText: altText || originalName,
        uploadedById: user?.id || null,
        uploadedByName: actorName,
      },
    });
  }

  async getMedia() {
    return this.prisma.cmsMedia.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async deleteMedia(id: string) {
    const existing = await this.prisma.cmsMedia.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('მედია ფაილი ვერ მოიძებნა');
    }
    await this.prisma.cmsMedia.delete({ where: { id } });
    return { success: true, id };
  }
}
