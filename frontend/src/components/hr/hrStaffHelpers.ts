import * as XLSX from 'xlsx';

export type HrEmploymentStatusCode =
  | 'ACTIVE'
  | 'ON_LEAVE'
  | 'MATERNITY_LEAVE'
  | 'SICK_LEAVE'
  | 'TERMINATED';

export type HrGenderCode = 'MALE' | 'FEMALE';

export const GENDER_LABELS_KA: Record<HrGenderCode, string> = {
  MALE: 'მამრობითი',
  FEMALE: 'მდედრობითი',
};

export interface HrDocumentTemplateItem {
  docType: string;
  docLabel: string;
  description: string;
  icon: string;
}

export interface HrUploadedDocumentItem {
  id: string;
  docType: string;
  docLabel: string;
  fileName: string;
  fileUrl: string;
  mimeType?: string;
  fileSize?: string;
  uploadedAt?: string;
  uploadedByName?: string;
}

/**
 * Separate document checklists per gender (MALE vs FEMALE) so future additions/removals
 * can be customized independently per gender while currently supporting the full checklist for both.
 */
export const HR_DOC_TEMPLATES_BY_GENDER: Record<HrGenderCode, HrDocumentTemplateItem[]> = {
  MALE: [
    {
      docType: 'ID_CARD',
      docLabel: 'პირადობის მოწმობა',
      description: 'პირადობის დამადასტურებელი დოკუმენტის ასლი (ფაილი)',
      icon: 'badge',
    },
    {
      docType: 'MILITARY_SUMMONS',
      docLabel: 'უწყება',
      description: 'სავალდებულო სამხედრო გაწვევის უწყება (სამუშაო ადგილის შენარჩუნებისთვის)',
      icon: 'mail',
    },
    {
      docType: 'MILITARY_TICKET',
      docLabel: 'სამხედრო ბილეთი',
      description: 'სამხედრო აღრიცხვის / ბილეთის ასლი',
      icon: 'military_tech',
    },
    {
      docType: 'MARRIAGE_CERT',
      docLabel: 'ქორწინების მოწმობა',
      description: 'ქორწინების მოწმობის ასლი (არსებობის შემთხვევაში)',
      icon: 'favorite',
    },
    {
      docType: 'CRIMINAL_RECORD_CERT',
      docLabel: 'ცნობა ნასამართლეობის შესახებ',
      description: 'შსს მომსახურების სააგენტოს ცნობა ნასამართლეობის შესახებ',
      icon: 'gavel',
    },
    {
      docType: 'NARCOLOGICAL_CERT',
      docLabel: 'ნარკოლოგიური ცნობა',
      description: 'ნარკოლოგიური შემოწმების ოფიციალური ცნობა',
      icon: 'medical_information',
    },
    {
      docType: 'CV_RESUME',
      docLabel: 'სივი / რეზიუმე (CV)',
      description: 'თანამშრომლის რეზიუმე (PDF / DOC / DOCX)',
      icon: 'description',
    },
  ],
  FEMALE: [
    {
      docType: 'ID_CARD',
      docLabel: 'პირადობის მოწმობა',
      description: 'პირადობის დამადასტურებელი დოკუმენტის ასლი (ფაილი)',
      icon: 'badge',
    },
    {
      docType: 'MILITARY_SUMMONS',
      docLabel: 'უწყება',
      description: 'შესაბამისი უწყება / შეტყობინება (საჭიროების შემთხვევაში)',
      icon: 'mail',
    },
    {
      docType: 'MILITARY_TICKET',
      docLabel: 'სამხედრო ბილეთი',
      description: 'სამხედრო აღრიცხვის / ბილეთის ასლი (არსებობის შემთხვევაში)',
      icon: 'military_tech',
    },
    {
      docType: 'MARRIAGE_CERT',
      docLabel: 'ქორწინების მოწმობა',
      description: 'ქორწინების მოწმობის ასლი (არსებობის შემთხვევაში)',
      icon: 'favorite',
    },
    {
      docType: 'CRIMINAL_RECORD_CERT',
      docLabel: 'ცნობა ნასამართლეობის შესახებ',
      description: 'შსს მომსახურების სააგენტოს ცნობა ნასამართლეობის შესახებ',
      icon: 'gavel',
    },
    {
      docType: 'NARCOLOGICAL_CERT',
      docLabel: 'ნარკოლოგიური ცნობა',
      description: 'ნარკოლოგიური შემოწმების ოფიციალური ცნობა',
      icon: 'medical_information',
    },
    {
      docType: 'CV_RESUME',
      docLabel: 'სივი / რეზიუმე (CV)',
      description: 'თანამშრომლის რეზიუმე (PDF / DOC / DOCX)',
      icon: 'description',
    },
  ],
};

export function resolveGenderLabel(gender?: string | null): string {
  if (gender === 'MALE') return GENDER_LABELS_KA.MALE;
  if (gender === 'FEMALE') return GENDER_LABELS_KA.FEMALE;
  return '—';
}

export interface HrEmploymentStatusOption {
  value: HrEmploymentStatusCode;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  badgeClass: string;
  dotClass: string;
}

export const HR_EMPLOYMENT_STATUS_OPTIONS: HrEmploymentStatusOption[] = [
  {
    value: 'ACTIVE',
    label: 'აქტიური (მომუშავე)',
    shortLabel: 'მომუშავე',
    description: 'სრულ განაკვეთზე აქტიური თანამშრომელი',
    icon: 'check_circle',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  {
    value: 'ON_LEAVE',
    label: 'შვებულებაში',
    shortLabel: 'შვებულებაში',
    description: 'ანაზღაურებად ან უხელფასო შვებულებაში',
    icon: 'beach_access',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  {
    value: 'MATERNITY_LEAVE',
    label: 'დეკრეტი (დეკრეტული შვებულება)',
    shortLabel: 'დეკრეტი',
    description: 'ორსულობის, მშობიარობისა და ბავშვის მოვლის გამო',
    icon: 'child_care',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    dotClass: 'bg-violet-500',
  },
  {
    value: 'SICK_LEAVE',
    label: 'ბიულეტინი (დროებითი შრომისუუნარობა)',
    shortLabel: 'ბიულეტინი',
    description: 'საავადმყოფო ფურცელი / დროებითი შრომისუუნარობა',
    icon: 'medical_services',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    dotClass: 'bg-orange-500',
  },
  {
    value: 'TERMINATED',
    label: 'გაშვება (TERMINATED)',
    shortLabel: 'HR: გაშვებული',
    description: 'შრომითი ურთიერთობა შეწყვეტილია (წვდომას წყვეტს ადმინი)',
    icon: 'person_off',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-600',
  },
];

export const ROLE_TITLES_KA: Record<string, string> = {
  ADMIN: 'სისტემური ადმინისტრატორი',
  HR: 'HR მენეჯერი',
  ANALYST: 'ანალიტიკოსი',
  LEGAL: 'იურისტი',
  OPERATOR: 'კრედიტ მენეჯერი',
  FIELD_OFFICER: 'ვიზიტორი',
  ACCOUNTANT: 'მთავარი ბუღალტერი',
  CONTENT_MANAGER: 'კონტენტ მენეჯერი',
};

export const DEPARTMENT_DEFAULT_BY_ROLE_KA: Record<string, string> = {
  ADMIN: 'სისტემური ადმინისტრატორი',
  HR: 'HR მენეჯერი',
  ANALYST: 'ანალიტიკოსი',
  LEGAL: 'იურისტი',
  OPERATOR: 'კრედიტ მენეჯერი',
  FIELD_OFFICER: 'ვიზიტორი',
  ACCOUNTANT: 'მთავარი ბუღალტერი',
  CONTENT_MANAGER: 'კონტენტ მენეჯერი',
};

const DEPARTMENT_NORMALIZATION_MAP: Record<string, string> = {
  'it & security': 'სისტემური ადმინისტრატორი',
  'მენეჯმენტი & it ადმინისტრირება': 'სისტემური ადმინისტრატორი',
  'მენეჯმენტი და ადმინისტრირება': 'სისტემური ადმინისტრატორი',
  'admin': 'სისტემური ადმინისტრატორი',
  'ადამიანური რესურსები (hr)': 'HR მენეჯერი',
  'ადამიანური რესურსების მართვა (hr)': 'HR მენეჯერი',
  'ადამიანური რესურსები': 'HR მენეჯერი',
  'human resources': 'HR მენეჯერი',
  'hr': 'HR მენეჯერი',
  'risk analysis & underwriting': 'ანალიტიკოსი',
  'რისკების ანალიტიკა & რეესტრი': 'ანალიტიკოსი',
  'ანალიტიკა და რეესტრი': 'ანალიტიკოსი',
  'analyst': 'ანალიტიკოსი',
  'call center': 'კრედიტ მენეჯერი',
  'call center & crm': 'კრედიტ მენეჯერი',
  'call center supervisor': 'კრედიტ მენეჯერი',
  'ქოლ-ცენტრი': 'კრედიტ მენეჯერი',
  'ქოლ-ცენტრი & crm': 'კრედიტ მენეჯერი',
  'ქოლ-ცენტრი & მოლაპარაკებები': 'კრედიტ მენეჯერი',
  'ქოლ-ცენტრი & მოლაპარაკებები (crm)': 'კრედიტ მენეჯერი',
  'ქოლ-ცენტრი და მოლაპარაკებები': 'კრედიტ მენეჯერი',
  'call_center': 'კრედიტ მენეჯერი',
  'legal & court enforcement': 'იურისტი',
  'litigation & court representation': 'იურისტი',
  'იურიდიული დეპარტამენტი & სააღსრულებო': 'იურისტი',
  'იურიდიული და სააღსრულებო': 'იურისტი',
  'legal': 'იურისტი',
  'field visits & inspection': 'ვიზიტორი',
  'საველე ვიზიტები': 'ვიზიტორი',
  'საველე მონიტორინგი': 'ვიზიტორი',
  'საველე ინსპექცია': 'ვიზიტორი',
  'საველე მონიტორინგი & ინსპექცია': 'ვიზიტორი',
  'მონიტორინგი და ინსპექცია': 'ვიზიტორი',
  'field_visit': 'ვიზიტორი',
  'financial & accounting': 'მთავარი ბუღალტერი',
  'ფინანსური აღრიცხვა & ბუღალტერია': 'მთავარი ბუღალტერი',
  'ფინანსები და ბუღალტერია': 'მთავარი ბუღალტერი',
  'accounting': 'მთავარი ბუღალტერი',
  'საიტის კონტენტი & მედია მართვა (cms)': 'კონტენტ მენეჯერი',
  'კონტენტი და მედია': 'კონტენტ მენეჯერი',
  'content management': 'კონტენტ მენეჯერი',
  'cms': 'კონტენტ მენეჯერი',
};

/** Maps seeded/legacy English or compound department names directly to matching position titles. */
export function resolveDepartmentLabel(rawDept?: string | null, role?: string): string {
  const cleaned = (rawDept || '').trim();
  if (cleaned) {
    const mapped = DEPARTMENT_NORMALIZATION_MAP[cleaned.toLowerCase()];
    if (mapped) return mapped;
    return cleaned;
  }
  if (role && DEPARTMENT_DEFAULT_BY_ROLE_KA[role]) {
    return DEPARTMENT_DEFAULT_BY_ROLE_KA[role];
  }
  return 'თანამშრომელი';
}

export function resolveHrStatusMeta(staff: any): {
  code: string;
  label: string;
  shortLabel: string;
  icon: string;
  badgeClass: string;
  dotClass: string;
} {
  if (staff?.status === 'PENDING_ADMIN_APPROVAL') {
    return {
      code: 'PENDING_ADMIN_APPROVAL',
      label: 'დადასტურების მოლოდინში',
      shortLabel: 'დადასტურების მოლოდინში',
      icon: 'hourglass_top',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      dotClass: 'bg-amber-500',
    };
  }
  const emp = staff?.employmentStatus || 'ACTIVE';
  const match =
    HR_EMPLOYMENT_STATUS_OPTIONS.find((opt) => opt.value === emp) ||
    HR_EMPLOYMENT_STATUS_OPTIONS[0];
  return {
    code: match.value,
    label: match.label,
    shortLabel: match.shortLabel,
    icon: match.icon,
    badgeClass: match.badgeClass,
    dotClass: match.dotClass,
  };
}

export interface QuotaAlert {
  id: string;
  level: 'CRITICAL' | 'WARNING' | 'NEUTRAL' | 'POSITIVE';
  badge: string;
  title: string;
  description: string;
  action: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  icon: string;
}

export interface StaffQuotas {
  critical: number;
  warning: number;
  neutral: number;
  positive: number;
  total: number;
  criticalLimit: number;
  warningLimit: number;
  neutralLimit: number;
  positiveLimit: number;
  criticalTriggered: boolean;
  warningTriggered: boolean;
  neutralTriggered: boolean;
  positiveTriggered: boolean;
  activeAlerts: QuotaAlert[];
}

export function getStaffQuotas(recommendations: any[] = []): StaffQuotas {
  const critical = recommendations.filter((r) => r.rating === 'CRITICAL').length;
  const warning = recommendations.filter((r) => r.rating === 'WARNING').length;
  const neutral = recommendations.filter((r) => r.rating === 'NEUTRAL').length;
  const positive = recommendations.filter((r) => r.rating === 'POSITIVE').length;
  const total = recommendations.length;

  const criticalLimit = 3;
  const warningLimit = 5;
  const neutralLimit = 10;
  const positiveLimit = 10;

  const criticalTriggered = critical >= criticalLimit;
  const warningTriggered = warning >= warningLimit;
  const neutralTriggered = neutral >= neutralLimit;
  const positiveTriggered = positive >= positiveLimit;

  const activeAlerts: QuotaAlert[] = [];

  if (criticalTriggered) {
    activeAlerts.push({
      id: 'critical',
      level: 'CRITICAL',
      badge: `🚨 ${critical} კრიტიკული შეფასება`,
      title: `კრიტიკული კვოტა გადაჭარბებულია (${critical}/${criticalLimit})`,
      description: 'თანამშრომელს დაუფიქსირდა 3 ან მეტი კრიტიკული შეფასება ანალიტიკოსისგან.',
      action: 'საჭიროა დაუყოვნებლივი დისციპლინური რეაგირება და შიდა გასაუბრების ოქმის წარმოება!',
      bgClass: 'bg-rose-50',
      borderClass: 'border-rose-200',
      textClass: 'text-rose-900',
      icon: 'dangerous',
    });
  }

  if (warningTriggered) {
    activeAlerts.push({
      id: 'warning',
      level: 'WARNING',
      badge: `⚠️ ${warning} შენიშვნა`,
      title: `შენიშვნების კვოტა გადაჭარბებულია (${warning}/${warningLimit})`,
      description: 'თანამშრომელმა მიიღო 5 ან მეტი გაფრთხილება / შენიშვნა.',
      action: 'საჭიროა გადამზადების კურსის გავლა ან ოფიციალური გაფრთხილება / საყვედური.',
      bgClass: 'bg-amber-50',
      borderClass: 'border-amber-200',
      textClass: 'text-amber-900',
      icon: 'warning',
    });
  }

  if (neutralTriggered) {
    activeAlerts.push({
      id: 'neutral',
      level: 'NEUTRAL',
      badge: `🟡 ${neutral} საშუალო შეფასება`,
      title: `საშუალო შეფასებების ლიმიტი მიღწეულია (${neutral}/${neutralLimit})`,
      description: 'თანამშრომელს დაუგროვდა 10 საშუალო / ნეიტრალური შეფასება.',
      action: 'საჭიროა მოტივაციური ჩართულობა, მენტორობა და კვალიფიკაციის ამაღლება.',
      bgClass: 'bg-blue-50',
      borderClass: 'border-blue-200',
      textClass: 'text-blue-900',
      icon: 'trending_flat',
    });
  }

  if (positiveTriggered) {
    activeAlerts.push({
      id: 'positive',
      level: 'POSITIVE',
      badge: `🌟 ${positive} დადებითი (ბონუსი)`,
      title: `წახალისების კვოტა შესრულებულია! (${positive}/${positiveLimit})`,
      description: 'თანამშრომელმა დააგროვა 10 ან მეტი მაღალი / დადებითი შეფასება!',
      action: 'თანამშრომელი წარდგენილია კვარტალურ ფულად ბონუსზე, მადლობის სიგელზე ან დაწინაურებაზე.',
      bgClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
      textClass: 'text-emerald-900',
      icon: 'military_tech',
    });
  }

  return {
    critical,
    warning,
    neutral,
    positive,
    total,
    criticalLimit,
    warningLimit,
    neutralLimit,
    positiveLimit,
    criticalTriggered,
    warningTriggered,
    neutralTriggered,
    positiveTriggered,
    activeAlerts,
  };
}

export function getRecommendationBadge(rating: string) {
  switch (rating) {
    case 'POSITIVE':
      return {
        label: 'დადებითი შეფასება',
        bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        icon: 'thumb_up',
      };
    case 'NEUTRAL':
      return {
        label: 'საშუალო / ნორმა',
        bg: 'bg-blue-50 text-blue-800 border-blue-200',
        icon: 'remove',
      };
    case 'WARNING':
      return {
        label: 'შენიშვნა / გაფრთხილება',
        bg: 'bg-amber-50 text-amber-900 border-amber-200',
        icon: 'warning',
      };
    case 'CRITICAL':
      return {
        label: 'კრიტიკული შეფასება',
        bg: 'bg-rose-50 text-rose-900 border-rose-200',
        icon: 'dangerous',
      };
    default:
      return {
        label: rating,
        bg: 'bg-slate-50 text-slate-800 border-slate-200',
        icon: 'info',
      };
  }
}

export function formatHrDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${d.getFullYear()}`;
}

export function buildHrExcelRows(staffList: any[]) {
  return staffList.map((s) => {
    const statusMeta = resolveHrStatusMeta(s);
    const quotas = getStaffQuotas(s.recommendations || []);
    const cp = s.staffProfile?.contactPersons?.[0] || s.contactPerson || null;
    const docsCount = Array.isArray(s.documents) ? s.documents.length : 0;
    return {
      'პირადი №': s.personalId || '—',
      'თანამშრომელი': s.staffProfile?.fullName || s.fullName || s.email,
      'სქესი': resolveGenderLabel(s.gender || s.staffProfile?.gender),
      'პოზიცია / როლი': ROLE_TITLES_KA[s.role] || s.role,
      'დეპარტამენტი': resolveDepartmentLabel(s.staffProfile?.department || s.department, s.role),
      'ტელეფონი': s.phone || '—',
      'ელ-ფოსტა': s.email || '—',
      'დასაქმების სტატუსი': statusMeta.label,
      'წვდომების რაოდენობა': Array.isArray(s.allowedPages) ? s.allowedPages.length : 0,
      'ატვირთული დოკუმენტები': docsCount,
      'იურიდიული მისამართი': s.legalAddress || s.staffProfile?.legalAddress || '—',
      'ფაქტობრივი მისამართი': s.actualAddress || s.staffProfile?.actualAddress || '—',
      'საკონტაქტო პირი': cp ? `${cp.firstName} ${cp.lastName} (${cp.phone})` : '—',
      'სულ შეფასებები': quotas.total,
      'კრიტიკული': quotas.critical,
      'შენიშვნა': quotas.warning,
      'საშუალო': quotas.neutral,
      'დადებითი': quotas.positive,
      'დამატების თარიღი': formatHrDate(s.joinedDate || s.staffProfile?.joinedDate || s.createdAt),
    };
  });
}

export function buildAdminStaffExcelRows(staffList: any[]) {
  return staffList.map((s) => {
    const statusMeta = resolveHrStatusMeta(s);
    const allowedPages: string[] = Array.isArray(s.allowedPages) ? s.allowedPages : [];
    const accessStatusLabel =
      s.status === 'PENDING_ADMIN_APPROVAL'
        ? 'წვდომის მოლოდინში'
        : s.status === 'ACTIVE'
        ? 'წვდომა აქტიურია'
        : 'წვდომა შეჩერებულია';

    return {
      'პირადი №': s.personalId || '—',
      'თანამშრომელი': s.staffProfile?.fullName || s.fullName || s.email,
      'პოზიცია / როლი': ROLE_TITLES_KA[s.role] || s.role,
      'დეპარტამენტი': resolveDepartmentLabel(s.staffProfile?.department || s.department, s.role),
      'შიდა ნომერი (Ext)': s.internalExt || '—',
      'ტელეფონი': s.phone || '—',
      'ელ-ფოსტა': s.email || '—',
      'სისტემური წვდომის სტატუსი': accessStatusLabel,
      'HR დასაქმების სტატუსი': statusMeta.label,
      '1-ჯერადი პაროლი': s.mustChangePassword ? 'აქტიური (შესაცვლელი)' : 'არა',
      'გვერდების რაოდენობა': allowedPages.length,
      'მინიჭებული გვერდები': allowedPages.length > 0 ? allowedPages.join(', ') : 'არა',
      'HR რეგისტრატორი': s.registeredByHrName || '—',
      'დამატების თარიღი': formatHrDate(s.joinedDate || s.staffProfile?.joinedDate || s.createdAt),
    };
  });
}

export function exportStaffToExcel(
  targetList: any[],
  options: {
    mode?: 'hr' | 'admin';
    customFileName?: string;
    sheetName?: string;
    filePrefix?: string;
  } = {},
) {
  if (targetList.length === 0) {
    alert('ექსპორტისთვის ჩანაწერები არ მოიძებნა.');
    return;
  }
  const rows =
    options.mode === 'admin'
      ? buildAdminStaffExcelRows(targetList)
      : buildHrExcelRows(targetList);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    options.sheetName || (options.mode === 'admin' ? 'ადმინის პერსონალის რეესტრი' : 'HR თანამშრომელთა რეესტრი'),
  );
  const dateStamp = new Date().toISOString().split('T')[0];
  const prefix = options.filePrefix || (options.mode === 'admin' ? 'debitinfo_admin_staff' : 'debitinfo_hr_staff');
  XLSX.writeFile(workbook, options.customFileName || `${prefix}_${dateStamp}.xlsx`);
}
