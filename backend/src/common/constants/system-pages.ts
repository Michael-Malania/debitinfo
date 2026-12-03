import { UserRole } from '@prisma/client';

export interface SystemPageDef {
  path: string;
  label: string;
  group: string;
  roleGroup: UserRole;
  description: string;
}

export const SYSTEM_PAGES: SystemPageDef[] = [
  // HR Portal
  {
    path: '/hr',
    label: 'HR პორტალი (კადრების რეესტრი & დოსიე)',
    group: 'ადამიანური რესურსები (HR)',
    roleGroup: UserRole.HR,
    description: 'თანამშრომელთა რეგისტრაცია, დოსიე და გაშვების სტატუსის მართვა',
  },

  // Analyst Console
  {
    path: '/analyst',
    label: 'ანალიტიკოსის მთავარი კონსოლი',
    group: 'რისკების ანალიტიკა & რეესტრი',
    roleGroup: UserRole.ANALYST,
    description: 'დებიტორთა & კრედიტორთა რეესტრი, Excel იმპორტი',
  },
  {
    path: '/analyst/portfolio',
    label: 'პორტფელის განაწილება & გრაფიკი',
    group: 'რისკების ანალიტიკა & რეესტრი',
    roleGroup: UserRole.ANALYST,
    description: 'საქმეების განაწილება და სამუშაო დღეების კალენდარი',
  },
  {
    path: '/analyst/staff',
    label: 'თანამშრომელთა რეესტრი & მონიტორინგი',
    group: 'რისკების ანალიტიკა & რეესტრი',
    roleGroup: UserRole.ANALYST,
    description: 'პერსონალის შეფასება, მონიტორინგი და საათობრივი კონტროლი',
  },
  {
    path: '/analyst/bonuses',
    label: 'ბონუსების & განაკვეთების მართვა',
    group: 'რისკების ანალიტიკა & რეესტრი',
    roleGroup: UserRole.ANALYST,
    description: 'ყველა დეპარტამენტის ბონუს % მართვა და სტატისტიკა',
  },
  {
    path: '/analyst/analytics',
    label: 'სრული BI ანალიტიკა',
    group: 'რისკების ანალიტიკა & რეესტრი',
    roleGroup: UserRole.ANALYST,
    description: 'სტატისტიკური დაფა, გრაფიკები და ხანდაზმულობა',
  },
  {
    path: '/analyst/written-off',
    label: 'ჩამოწერილი ვალების რეესტრი',
    group: 'რისკების ანალიტიკა & რეესტრი',
    roleGroup: UserRole.ANALYST,
    description: 'ჩამოწერილი ვალდებულებები და აქტების რეესტრი',
  },

  // Legal Portal
  {
    path: '/legal',
    label: 'იურიდიული საქმეების რეესტრი',
    group: 'იურიდიული დეპარტამენტი',
    roleGroup: UserRole.LEGAL,
    description: 'სასამართლო სარჩელები, სააღსრულებო საქმეები და საქაღალდეები',
  },
  {
    path: '/legal/bonuses',
    label: 'იურისტის ბონუსები & სტატისტიკა',
    group: 'იურიდიული დეპარტამენტი',
    roleGroup: UserRole.LEGAL,
    description: 'იურისტის დარიცხული ბონუსების და შედეგების გვერდი',
  },

  // CRM / Operator Portal
  {
    path: '/crm',
    label: 'კრედიტ მენეჯერის კონსოლი (CRM)',
    group: 'ქოლ-ცენტრი & მოლაპარაკებები',
    roleGroup: UserRole.OPERATOR,
    description: 'სატელეფონო კომუნიკაცია, გრაფიკები და ბლოგის მართვა',
  },
  {
    path: '/crm/bonuses',
    label: 'კრედიტ მენეჯერის ბონუსები & სტატისტიკა',
    group: 'ქოლ-ცენტრი & მოლაპარაკებები',
    roleGroup: UserRole.OPERATOR,
    description: 'კრედიტ მენეჯერის ბონუსების და სტატისტიკის გვერდი',
  },

  // Field Officer Portal
  {
    path: '/field-officer',
    label: 'საველე ვიზიტორის მარშრუტი',
    group: 'საველე ინსპექცია',
    roleGroup: UserRole.FIELD_OFFICER,
    description: 'ადგილზე ვიზიტები, GPS ნავიგაცია და ოქმები',
  },
  {
    path: '/field-officer/bonuses',
    label: 'ვიზიტორის ბონუსები & სტატისტიკა',
    group: 'საველე ინსპექცია',
    roleGroup: UserRole.FIELD_OFFICER,
    description: 'საველე ვიზიტორის ბონუსების და სტატისტიკის გვერდი',
  },

  // Accountant Portal
  {
    path: '/accountant',
    label: 'ბუღალტერიის პორტალი (ქვითრები)',
    group: 'ფინანსური აღრიცხვა & ბუღალტერია',
    roleGroup: UserRole.ACCOUNTANT,
    description: 'გადახდის ქვითრების დადასტურება და ორდერების გენერირება',
  },
  {
    path: '/accountant/bonuses',
    label: 'ბუღალტრის ბონუსები & სტატისტიკა',
    group: 'ფინანსური აღრიცხვა & ბუღალტერია',
    roleGroup: UserRole.ACCOUNTANT,
    description: 'ბუღალტრის ბონუსების და სტატისტიკის გვერდი',
  },

  // Content Manager (WordPress-like CMS) Portal
  {
    path: '/content-manager',
    label: 'კონტენტ მენეჯერის პორტალი (CMS)',
    group: 'საჯარო საიტი & კონტენტის მართვა (CMS)',
    roleGroup: UserRole.CONTENT_MANAGER,
    description: 'მთავარი საიტის სექციების, ტექსტების, მედიისა და სიახლეების მართვა',
  },
];

export const ALL_SYSTEM_PAGE_PATHS = SYSTEM_PAGES.map((p) => p.path);

export function getDefaultPagesForRole(role: UserRole | string): string[] {
  switch (role) {
    case UserRole.ADMIN:
    case 'ADMIN':
      return ['/ops', ...ALL_SYSTEM_PAGE_PATHS];
    case UserRole.HR:
    case 'HR':
      return ['/hr'];
    case UserRole.ANALYST:
    case 'ANALYST':
      return [
        '/analyst',
        '/analyst/portfolio',
        '/analyst/staff',
        '/analyst/bonuses',
        '/analyst/analytics',
        '/analyst/written-off',
      ];
    case UserRole.LEGAL:
    case 'LEGAL':
      return ['/legal', '/legal/bonuses'];
    case UserRole.OPERATOR:
    case 'OPERATOR':
      return ['/crm', '/crm/bonuses'];
    case UserRole.FIELD_OFFICER:
    case 'FIELD_OFFICER':
      return ['/field-officer', '/field-officer/bonuses'];
    case UserRole.ACCOUNTANT:
    case 'ACCOUNTANT':
      return ['/accountant', '/accountant/bonuses'];
    case UserRole.CONTENT_MANAGER:
    case 'CONTENT_MANAGER':
      return ['/content-manager'];
    default:
      return [];
  }
}

export function sanitizeAllowedPages(pages?: string[] | null): string[] {
  if (!Array.isArray(pages)) return [];
  const validSet = new Set(['/ops', ...ALL_SYSTEM_PAGE_PATHS]);
  const cleaned = new Set<string>();
  for (const raw of pages) {
    const p = String(raw || '').trim();
    if (validSet.has(p)) {
      cleaned.add(p);
    }
  }
  return Array.from(cleaned);
}
