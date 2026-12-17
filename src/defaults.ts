import {
  AuthUser,
  CardElementId,
  CardSizePreset,
  CardTemplateConfig,
  ElementStyle,
  FieldLabelsConfig,
  SchoolBatch,
  SubscriptionPlanId,
  SubscriptionPlanInfo,
  SupportedLanguage,
} from './types';

export const SUPPORT_PHONE = '6264514281';
export const SUPPORT_HOURS = 'Mon–Sat · 9:00 AM – 8:00 PM';
export const OWNER_NAME = 'Anupreet';
export const OWNER_EMAIL = 'anupreetkaur618@gmail.com';
export const TRIAL_DURATION_HOURS = 24;
export const TRIAL_DURATION_MS = TRIAL_DURATION_HOURS * 60 * 60 * 1000;

export function isAuthorizedOwnerEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === OWNER_EMAIL;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlanInfo> = {
  free: {
    id: 'free',
    name: '1-Day Free Trial',
    audience: '24-hour full access from account registration',
    priceUsd: 0,
    billingCycle: 'trial',
    maxBatches: 2,
    maxStudentsPerBatch: 50,
    maxCustomers: 25,
    highlights: [
      'Full Studio Access for 24 Hours',
      'Up to 2 School ID Batches (50 Students/Batch)',
      'Up to 25 Customer Records & Teacher Link',
      'Full JSON Backup & Excel CSV Exports Always Available',
    ],
  },
  monthly: {
    id: 'monthly',
    name: 'Studio Monthly',
    audience: 'For active print shops & school card vendors',
    priceUsd: 13,
    billingCycle: 'monthly',
    maxBatches: 25,
    maxStudentsPerBatch: 1000,
    maxCustomers: null,
    highlights: [
      'Up to 25 School ID Batches',
      'Up to 1,000 Students per Batch',
      'Unlimited Customer Records',
      'Excel / Photo ZIP Import & Teacher Intake Portals',
    ],
  },
  yearly: {
    id: 'yearly',
    name: 'Studio Yearly',
    audience: 'For scaling agencies — save $40/year vs monthly',
    priceUsd: 116,
    billingCycle: 'yearly',
    maxBatches: null,
    maxStudentsPerBatch: null,
    maxCustomers: null,
    highlights: [
      'Unlimited School ID Batches',
      'Unlimited Students & Photos per Batch',
      'Unlimited Customer Directory',
      'Save 26% ($9.67/mo) + Priority Support (6264514281)',
    ],
  },
};

export interface SubscriptionAccessState {
  hasActivePaidPlan: boolean;
  isTrialActive: boolean;
  isExpired: boolean;
  trialEndsAt: string;
  activeExpiresAt: string;
  remainingMs: number;
  remainingLabel: string;
}

export function formatRemainingDuration(ms: number): string {
  if (ms <= 0) return 'Expired';
  const totalMinutes = Math.ceil(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${minutes}m left`;
}

export function getSubscriptionAccessState(
  user: Pick<AuthUser, 'role' | 'planId' | 'planStatus' | 'planExpiresAt' | 'trialEndsAt' | 'createdAt'>,
  nowMs = Date.now()
): SubscriptionAccessState {
  const createdMs = Date.parse(user.createdAt) || nowMs;
  const computedTrialEndsAt =
    user.trialEndsAt || new Date(createdMs + TRIAL_DURATION_MS).toISOString();
  const trialEndMs = Date.parse(computedTrialEndsAt) || createdMs + TRIAL_DURATION_MS;

  if (user.role === 'super_admin') {
    return {
      hasActivePaidPlan: true,
      isTrialActive: false,
      isExpired: false,
      trialEndsAt: computedTrialEndsAt,
      activeExpiresAt: '',
      remainingMs: Number.MAX_SAFE_INTEGER,
      remainingLabel: 'Owner Unlimited',
    };
  }

  if (user.planId === 'monthly' || user.planId === 'yearly') {
    const paidEndMs = user.planExpiresAt ? Date.parse(user.planExpiresAt) : NaN;
    const paidValid =
      user.planStatus !== 'expired' && (Number.isNaN(paidEndMs) || paidEndMs > nowMs);
    const remainingMs = Number.isNaN(paidEndMs) ? TRIAL_DURATION_MS : Math.max(0, paidEndMs - nowMs);
    return {
      hasActivePaidPlan: paidValid,
      isTrialActive: false,
      isExpired: !paidValid,
      trialEndsAt: computedTrialEndsAt,
      activeExpiresAt: user.planExpiresAt || '',
      remainingMs,
      remainingLabel: paidValid
        ? Number.isNaN(paidEndMs)
          ? 'Active'
          : formatRemainingDuration(remainingMs)
        : 'Subscription Expired',
    };
  }

  const remainingMs = Math.max(0, trialEndMs - nowMs);
  const trialValid = remainingMs > 0 && user.planStatus !== 'expired';
  return {
    hasActivePaidPlan: false,
    isTrialActive: trialValid,
    isExpired: !trialValid,
    trialEndsAt: computedTrialEndsAt,
    activeExpiresAt: computedTrialEndsAt,
    remainingMs,
    remainingLabel: trialValid ? formatRemainingDuration(remainingMs) : '1-Day Trial Expired',
  };
}

export const STUDIO_FONT_OPTIONS = [
  { label: 'Plus Jakarta Sans', value: '"Plus Jakarta Sans", sans-serif' },
  { label: 'Playfair Display', value: '"Playfair Display", serif' },
  { label: 'Outfit Display', value: '"Outfit", sans-serif' },
  { label: 'Cormorant Garamond', value: '"Cormorant Garamond", serif' },
  { label: 'Oswald Condensed', value: '"Oswald", sans-serif' },
  { label: 'DM Sans', value: '"DM Sans", sans-serif' },
  { label: 'Manrope', value: '"Manrope", sans-serif' },
  { label: 'JetBrains Mono', value: '"JetBrains Mono", monospace' },
  { label: 'Noto Devanagari (हिन्दी)', value: '"Noto Sans Devanagari", sans-serif' },
  { label: 'Noto Arabic (العربية)', value: '"Noto Sans Arabic", sans-serif' },
  { label: 'Noto Bengali (বাংলা)', value: '"Noto Sans Bengali", sans-serif' },
];

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ar', label: 'العربية' },
  { code: 'pt', label: 'Português' },
  { code: 'bn', label: 'বাংলা' },
  { code: 'id', label: 'Bahasa Indonesia' },
];

export const CARD_LOCALIZED_LABELS: Record<SupportedLanguage, FieldLabelsConfig> = {
  en: {
    className: 'Class',
    rollNumber: 'ID No',
    fatherName: 'Father',
    motherName: 'Mother',
    dob: 'DOB',
    bloodGroup: 'Blood',
    phone: 'Phone',
    address: 'Address',
  },
  hi: {
    className: 'कक्षा',
    rollNumber: 'रोल नं.',
    fatherName: 'पिता',
    motherName: 'माता',
    dob: 'जन्मतिथि',
    bloodGroup: 'रक्त समूह',
    phone: 'फ़ोन',
    address: 'पता',
  },
  es: {
    className: 'Curso',
    rollNumber: 'N.º',
    fatherName: 'Padre',
    motherName: 'Madre',
    dob: 'Nacimiento',
    bloodGroup: 'Sangre',
    phone: 'Teléfono',
    address: 'Dirección',
  },
  fr: {
    className: 'Classe',
    rollNumber: 'N°',
    fatherName: 'Père',
    motherName: 'Mère',
    dob: 'Naissance',
    bloodGroup: 'Groupe',
    phone: 'Téléphone',
    address: 'Adresse',
  },
  ar: {
    className: 'الصف',
    rollNumber: 'رقم',
    fatherName: 'الأب',
    motherName: 'الأم',
    dob: 'تاريخ الميلاد',
    bloodGroup: 'فصيلة الدم',
    phone: 'الهاتف',
    address: 'العنوان',
  },
  pt: {
    className: 'Turma',
    rollNumber: 'Nº',
    fatherName: 'Pai',
    motherName: 'Mãe',
    dob: 'Nascimento',
    bloodGroup: 'Sangue',
    phone: 'Telefone',
    address: 'Endereço',
  },
  bn: {
    className: 'শ্রেণি',
    rollNumber: 'রোল',
    fatherName: 'পিতা',
    motherName: 'মাতা',
    dob: 'জন্ম তারিখ',
    bloodGroup: 'রক্তের গ্রুপ',
    phone: 'ফোন',
    address: 'ঠিকানা',
  },
  id: {
    className: 'Kelas',
    rollNumber: 'No.',
    fatherName: 'Ayah',
    motherName: 'Ibu',
    dob: 'Tgl Lahir',
    bloodGroup: 'Gol. Darah',
    phone: 'Telepon',
    address: 'Alamat',
  },
};

export const CARD_DIMENSIONS: Record<
  CardSizePreset,
  { label: string; mmLabel: string; width: number; height: number; printW: number; printH: number }
> = {
  cr80_portrait: {
    label: 'CR80 Portrait',
    mmLabel: '54 × 85.6 mm',
    width: 324,
    height: 514,
    printW: 54,
    printH: 85.6,
  },
  cr80_landscape: {
    label: 'CR80 Landscape',
    mmLabel: '85.6 × 54 mm',
    width: 514,
    height: 324,
    printW: 85.6,
    printH: 54,
  },
  badge_portrait: {
    label: 'Event / Lanyard',
    mmLabel: '70 × 100 mm',
    width: 350,
    height: 500,
    printW: 70,
    printH: 100,
  },
};

export const ELEMENT_LABELS: Record<CardElementId, string> = {
  headerTitle: 'Header · School Name',
  headerSubtitle: 'Header · Subtitle / Session',
  schoolLogo: 'Header · Institution Crest',
  studentPhoto: 'Student Portrait Photo',
  studentName: 'Student Full Name',
  className: 'Class / Grade & Section',
  rollNumber: 'ID / Roll Number',
  fatherName: "Father's Name",
  motherName: "Mother's Name",
  dob: 'Date of Birth',
  bloodGroup: 'Blood Group',
  phone: 'Emergency / Guardian Phone',
  address: 'Residential Address',
  qrCode: 'Verification QR Code',
  footerTitle: 'Footer · Authority Signatory',
  footerContact: 'Footer · Address & Helpline',
  signatureImage: 'Footer · Signature Graphic',
  copyrightText: 'Copyright & Security Notice',
};

export const CURATED_BACKGROUNDS = [
  {
    id: 'royal_marble',
    name: 'Ivory Champagne Marble',
    mode: 'image' as const,
    imageUrl: '/src/assets/images/card_bg_royal_marble_1797408638341.jpg',
    solidColor: '#FAF8F5',
    overlayColor: '#FFFFFF',
    overlayOpacity: 0.14,
    headerBg: '#112240',
    footerBg: '#112240',
    primaryText: '#0F172A',
    mutedText: '#475569',
    accentColor: '#9A7B3E',
  },
  {
    id: 'obsidian_guilloche',
    name: 'Obsidian Gold Guilloche',
    mode: 'image' as const,
    imageUrl: '/src/assets/images/card_bg_obsidian_geometric_1797408638779.jpg',
    solidColor: '#0F172A',
    overlayColor: '#09090C',
    overlayOpacity: 0.25,
    headerBg: '#121217',
    footerBg: '#121217',
    primaryText: '#F4EDDC',
    mutedText: '#D6CEBC',
    accentColor: '#D4AF6A',
  },
  {
    id: 'emerald_linen',
    name: 'Academy Sage Linen',
    mode: 'image' as const,
    imageUrl: '/src/assets/images/card_bg_emerald_linen_1797408639025.jpg',
    solidColor: '#F3F7F5',
    overlayColor: '#FFFFFF',
    overlayOpacity: 0.12,
    headerBg: '#14453D',
    footerBg: '#14453D',
    primaryText: '#0F2922',
    mutedText: '#3E5B53',
    accentColor: '#1B6B5A',
  },
  {
    id: 'crimson_crest',
    name: 'Royal Crimson & Gold',
    mode: 'solid' as const,
    imageUrl: '',
    solidColor: '#FFFAFA',
    overlayColor: '#FFFFFF',
    overlayOpacity: 0,
    headerBg: '#8B0D2C',
    footerBg: '#8B0D2C',
    primaryText: '#2B0E16',
    mutedText: '#5C3A42',
    accentColor: '#8B0D2C',
  },
  {
    id: 'royal_gradient',
    name: 'Alabaster Pearl Gradient',
    mode: 'gradient' as const,
    imageUrl: '',
    solidColor: '#FFFFFF',
    gradientStart: '#FFFFFF',
    gradientEnd: '#EDE8DC',
    overlayColor: '#FFFFFF',
    overlayOpacity: 0,
    headerBg: '#18181F',
    footerBg: '#18181F',
    primaryText: '#14141A',
    mutedText: '#57534E',
    accentColor: '#A8802F',
  },
];

export const DEFAULT_DEMO_CREST = '/src/assets/images/demo_school_crest_1797408639138.jpg';

const makeStyle = (overrides: Partial<ElementStyle> = {}): ElementStyle => ({
  visible: true,
  fontFamily: '"Plus Jakarta Sans", sans-serif',
  fontSize: 10.5,
  fontWeight: '500',
  italic: false,
  underline: false,
  uppercase: false,
  align: 'center',
  color: '#0F172A',
  letterSpacing: 0,
  offsetX: 0,
  offsetY: 0,
  ...overrides,
});

export function createDefaultTemplate(schoolName = "St. Xavier's International Academy"): CardTemplateConfig {
  return {
    sizePreset: 'cr80_portrait',
    language: 'en',
    header: {
      visible: true,
      title: schoolName,
      subtitle: 'ACADEMIC SESSION 2026–2027',
      bgColor: '#112240',
      accentBorderColor: '#D4AF6A',
      height: 80,
      logoUrl: DEFAULT_DEMO_CREST,
      logoSize: 40,
      logoAlign: 'left',
    },
    footer: {
      visible: true,
      authorityTitle: 'Principal / Authorized Signatory',
      contactLine: '140 Heritage Park · +1 (415) 890-4420',
      bgColor: '#112240',
      signatureUrl: '',
      height: 52,
    },
    background: {
      mode: 'image',
      solidColor: '#FAF8F5',
      gradientStart: '#FFFFFF',
      gradientEnd: '#EDE8DC',
      gradientAngle: 165,
      imageUrl: '/src/assets/images/card_bg_royal_marble_1797408638341.jpg',
      imageOpacity: 0.95,
      overlayColor: '#FFFFFF',
      overlayOpacity: 0.14,
      pattern: 'guilloche',
      patternOpacity: 0.08,
      borderColor: '#D4AF6A',
      borderWidth: 1.5,
      cornerRadius: 14,
    },
    copyright: {
      enabled: true,
      text: `© 2026 ${schoolName} · Official Identity Card`,
      placement: 'footer',
      opacity: 0.85,
      color: '#D4AF6A',
      fontSize: 7.5,
    },
    photo: {
      shape: 'rounded',
      width: 90,
      height: 106,
      borderColor: '#D4AF6A',
      borderWidth: 2,
      align: 'center',
    },
    qrCode: {
      visible: true,
      size: 44,
      align: 'right',
    },
    showFieldLabels: true,
    fieldLabels: { ...CARD_LOCALIZED_LABELS.en },
    elements: {
      headerTitle: makeStyle({
        fontFamily: '"Playfair Display", serif',
        fontSize: 13.5,
        fontWeight: '700',
        align: 'left',
        color: '#FFFFFF',
        letterSpacing: 0.2,
      }),
      headerSubtitle: makeStyle({
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        fontSize: 8.5,
        fontWeight: '600',
        uppercase: true,
        align: 'left',
        color: '#F0D79A',
        letterSpacing: 0.9,
      }),
      schoolLogo: makeStyle({ align: 'left' }),
      studentPhoto: makeStyle({ align: 'center' }),
      studentName: makeStyle({
        fontFamily: '"Playfair Display", serif',
        fontSize: 15.5,
        fontWeight: '700',
        uppercase: true,
        align: 'center',
        color: '#0F172A',
        letterSpacing: 0.3,
      }),
      className: makeStyle({
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        fontSize: 10.5,
        fontWeight: '600',
        align: 'center',
        color: '#9A7B3E',
      }),
      rollNumber: makeStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
        fontWeight: '600',
        align: 'center',
        color: '#334155',
      }),
      fatherName: makeStyle({
        fontSize: 9.5,
        fontWeight: '500',
        align: 'left',
        color: '#1E293B',
      }),
      motherName: makeStyle({
        visible: false,
        fontSize: 9.5,
        fontWeight: '500',
        align: 'left',
        color: '#1E293B',
      }),
      dob: makeStyle({
        fontSize: 9.5,
        fontWeight: '500',
        align: 'left',
        color: '#334155',
      }),
      bloodGroup: makeStyle({
        fontSize: 9.5,
        fontWeight: '600',
        align: 'left',
        color: '#991B1B',
      }),
      phone: makeStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 9.5,
        fontWeight: '500',
        align: 'left',
        color: '#1E293B',
      }),
      address: makeStyle({
        fontSize: 8.5,
        fontWeight: '400',
        align: 'left',
        color: '#475569',
      }),
      qrCode: makeStyle({ align: 'right' }),
      footerTitle: makeStyle({
        fontSize: 8.5,
        fontWeight: '600',
        align: 'left',
        color: '#FFFFFF',
      }),
      footerContact: makeStyle({
        fontSize: 8,
        fontWeight: '400',
        align: 'left',
        color: '#E2D9C5',
      }),
      signatureImage: makeStyle({ align: 'right' }),
      copyrightText: makeStyle({
        fontSize: 7.5,
        fontWeight: '500',
        align: 'center',
        color: '#D4AF6A',
      }),
    },
  };
}

export function createSeedBatches(): SchoolBatch[] {
  const now = new Date().toISOString();
  const templateA = createDefaultTemplate("St. Xavier's International");
  const templateB = createDefaultTemplate('Nordic STEM Conservatory');
  templateB.sizePreset = 'cr80_landscape';
  templateB.header.bgColor = '#09090C';
  templateB.header.subtitle = 'FACULTY & SENIOR FELLOWS · 2026';
  templateB.footer.bgColor = '#09090C';
  templateB.footer.contactLine = 'Oslo Campus · +47 22 40 91 00';
  templateB.background = {
    mode: 'image',
    solidColor: '#0F172A',
    gradientStart: '#0F172A',
    gradientEnd: '#1E293B',
    gradientAngle: 135,
    imageUrl: '/src/assets/images/card_bg_obsidian_geometric_1797408638779.jpg',
    imageOpacity: 0.96,
    overlayColor: '#09090C',
    overlayOpacity: 0.25,
    pattern: 'none',
    patternOpacity: 0.1,
    borderColor: '#D4AF6A',
    borderWidth: 1.5,
    cornerRadius: 14,
  };
  templateB.elements.studentName.color = '#F4EDDC';
  templateB.elements.className.color = '#D4AF6A';
  templateB.elements.rollNumber.color = '#D6CEBC';
  templateB.elements.fatherName.color = '#D6CEBC';
  templateB.elements.dob.color = '#D6CEBC';
  templateB.elements.bloodGroup.color = '#FCA5A5';
  templateB.elements.phone.color = '#F4EDDC';
  templateB.elements.address.color = '#A39A85';
  templateB.copyright.text = '© 2026 Nordic STEM Conservatory · Verified Credential';

  return [
    {
      id: 'batch_st_xaviers',
      schoolName: "St. Xavier's International",
      batchName: 'Senior School · Grade 10–12',
      academicYear: '2026–2027',
      shareToken: 'stxaviers-2026-intake',
      formPaused: false,
      teacherInstructions:
        'Please enter exact student details as per admission register. You can speak details in Hindi or English, capture a photo via camera, and edit entries anytime.',
      formFields: {
        requirePhoto: false,
        showFamilyNames: true,
        showDob: true,
        showBloodGroup: true,
        showPhone: true,
        showAddress: true,
      },
      template: templateA,
      students: [
        {
          id: 'stu_1001',
          fullName: 'Aarav Malhotra',
          className: 'Grade 11 - Science A',
          rollNumber: 'SX-2026-0412',
          fatherName: 'Rajesh Malhotra',
          motherName: 'Meera Malhotra',
          dob: '2010-08-14',
          bloodGroup: 'O+',
          phone: '+1 (415) 602-8814',
          address: '42 Crescent Maple Road, Oakwood',
          photoUrl: '',
          submittedBy: 'Ms. Priya Nair',
          updatedAt: now,
        },
        {
          id: 'stu_1002',
          fullName: 'Elena Rostova',
          className: 'Grade 12 - Humanities',
          rollNumber: 'SX-2026-0198',
          fatherName: 'Viktor Rostov',
          motherName: 'Nadia Rostova',
          dob: '2009-03-22',
          bloodGroup: 'A+',
          phone: '+1 (415) 791-3302',
          address: '18 Linden Terrace, Northgate',
          photoUrl: '',
          submittedBy: 'Ms. Priya Nair',
          updatedAt: now,
        },
        {
          id: 'stu_1003',
          fullName: 'Mateo Alvarez',
          className: 'Grade 10 - B',
          rollNumber: 'SX-2026-0675',
          fatherName: 'Carlos Alvarez',
          motherName: 'Sofia Alvarez',
          dob: '2011-11-05',
          bloodGroup: 'B+',
          phone: '+1 (415) 440-9211',
          address: '704 Cedar Lane, Westlake',
          photoUrl: '',
          submittedBy: 'Mr. Daniel Brooks',
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'batch_nordic_stem',
      schoolName: 'Nordic STEM Conservatory',
      batchName: 'Honorary Fellows & Research Staff',
      academicYear: '2026',
      shareToken: 'nordic-stem-2026',
      formPaused: false,
      teacherInstructions:
        'Department coordinators: confirm fellowship ID numbers and emergency contact before submitting.',
      formFields: {
        requirePhoto: false,
        showFamilyNames: false,
        showDob: true,
        showBloodGroup: true,
        showPhone: true,
        showAddress: true,
      },
      template: templateB,
      students: [
        {
          id: 'stu_2001',
          fullName: 'Soren Lindqvist',
          className: 'Applied Photonics Lab',
          rollNumber: 'NSC-F-088',
          fatherName: 'Henrik Lindqvist',
          motherName: 'Astrid Lindqvist',
          dob: '1998-05-19',
          bloodGroup: 'AB+',
          phone: '+47 912 48 310',
          address: 'Bygdoy Alle 24, Oslo',
          photoUrl: '',
          submittedBy: 'Dr. Ingrid Solberg',
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}
