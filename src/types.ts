export type CardElementId =
  | 'headerTitle'
  | 'headerSubtitle'
  | 'schoolLogo'
  | 'studentPhoto'
  | 'studentName'
  | 'className'
  | 'rollNumber'
  | 'fatherName'
  | 'motherName'
  | 'dob'
  | 'bloodGroup'
  | 'phone'
  | 'address'
  | 'qrCode'
  | 'footerTitle'
  | 'footerContact'
  | 'signatureImage'
  | 'copyrightText';

export type TextAlign = 'left' | 'center' | 'right';
export type CardSizePreset = 'cr80_portrait' | 'cr80_landscape' | 'badge_portrait';
export type PhotoShape = 'rounded' | 'square' | 'circle';
export type BackgroundMode = 'solid' | 'gradient' | 'image';
export type SecurityPattern = 'none' | 'guilloche' | 'grid' | 'dots' | 'diagonal' | 'waves';
export type CopyrightPlacement = 'footer' | 'edge' | 'watermark';
export type SupportedLanguage = 'en' | 'hi' | 'es' | 'fr' | 'ar' | 'pt' | 'bn' | 'id';

export interface ElementStyle {
  visible: boolean;
  fontFamily: string;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700';
  italic: boolean;
  underline: boolean;
  uppercase: boolean;
  align: TextAlign;
  color: string;
  letterSpacing: number;
  offsetX: number;
  offsetY: number;
}

export interface HeaderConfig {
  visible: boolean;
  title: string;
  subtitle: string;
  bgColor: string;
  accentBorderColor: string;
  height: number;
  logoUrl: string;
  logoSize: number;
  logoAlign: TextAlign;
}

export interface FooterConfig {
  visible: boolean;
  authorityTitle: string;
  contactLine: string;
  bgColor: string;
  signatureUrl: string;
  height: number;
}

export interface BackgroundConfig {
  mode: BackgroundMode;
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  imageUrl: string;
  imageOpacity: number;
  overlayColor: string;
  overlayOpacity: number;
  pattern: SecurityPattern;
  patternOpacity: number;
  borderColor: string;
  borderWidth: number;
  cornerRadius: number;
}

export interface CopyrightConfig {
  enabled: boolean;
  text: string;
  placement: CopyrightPlacement;
  opacity: number;
  color: string;
  fontSize: number;
}

export interface PhotoConfig {
  shape: PhotoShape;
  width: number;
  height: number;
  borderColor: string;
  borderWidth: number;
  align: TextAlign;
}

export interface QrCodeConfig {
  visible: boolean;
  size: number;
  align: TextAlign;
}

export interface FieldLabelsConfig {
  className: string;
  rollNumber: string;
  fatherName: string;
  motherName: string;
  dob: string;
  bloodGroup: string;
  phone: string;
  address: string;
}

export interface CardTemplateConfig {
  sizePreset: CardSizePreset;
  language: SupportedLanguage;
  header: HeaderConfig;
  footer: FooterConfig;
  background: BackgroundConfig;
  copyright: CopyrightConfig;
  photo: PhotoConfig;
  qrCode: QrCodeConfig;
  showFieldLabels: boolean;
  fieldLabels: FieldLabelsConfig;
  elements: Record<CardElementId, ElementStyle>;
}

export interface StudentRecord {
  id: string;
  fullName: string;
  className: string;
  rollNumber: string;
  fatherName: string;
  motherName: string;
  dob: string;
  bloodGroup: string;
  phone: string;
  address: string;
  photoUrl: string;
  submittedBy: string;
  updatedAt: string;
}

export interface FormFieldsConfig {
  requirePhoto: boolean;
  showFamilyNames: boolean;
  showDob: boolean;
  showBloodGroup: boolean;
  showPhone: boolean;
  showAddress: boolean;
}

export interface SchoolBatch {
  id: string;
  schoolName: string;
  batchName: string;
  academicYear: string;
  shareToken: string;
  formPaused: boolean;
  teacherInstructions: string;
  formFields: FormFieldsConfig;
  template: CardTemplateConfig;
  students: StudentRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface TeacherPortalBatchData {
  schoolName: string;
  batchName: string;
  academicYear: string;
  formPaused: boolean;
  teacherInstructions: string;
  formFields: FormFieldsConfig;
  students: StudentRecord[];
}

export interface StudioAuthStatus {
  mode: 'needs_claim' | 'locked' | 'env_locked';
  authenticated: boolean;
  studioName: string;
}

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';
export type SupportCategory =
  | 'portal_help'
  | 'card_design'
  | 'bulk_import'
  | 'print_export'
  | 'billing_account'
  | 'other';
export type SupportSource = 'studio' | 'teacher_portal' | 'login_gate';

export interface SupportTicket {
  id: string;
  ticketCode: string;
  userId?: string;
  source: SupportSource;
  schoolName: string;
  requesterName: string;
  phoneOrEmail: string;
  category: SupportCategory;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  studioNote: string;
  createdAt: string;
  updatedAt: string;
}

export type UserRole = 'user' | 'super_admin';
export type UserStatus = 'active' | 'suspended';

export type SubscriptionPlanId = 'free' | 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'pending_upgrade' | 'expired';
export type SubscriptionRequestStatus = 'pending' | 'approved' | 'rejected';

export interface SubscriptionPlanInfo {
  id: SubscriptionPlanId;
  name: string;
  audience: string;
  priceUsd: number;
  billingCycle: 'trial' | 'monthly' | 'yearly';
  maxBatches: number | null;
  maxStudentsPerBatch: number | null;
  maxCustomers: number | null;
  highlights: string[];
}

export interface SubscriptionRequestRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  businessName: string;
  requestedPlan: SubscriptionPlanId;
  amountUsd: number;
  paymentReference: string;
  notes: string;
  status: SubscriptionRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  businessName: string;
  role: UserRole;
  status: UserStatus;
  planId: SubscriptionPlanId;
  planStatus: SubscriptionStatus;
  planExpiresAt: string;
  trialEndsAt: string;
  lastBackupAt?: string;
  createdAt: string;
}

export interface PlatformPublicStatus {
  allowPublicSignup: boolean;
  hasSuperAdmin: boolean;
  hasEnvSuperAdmin?: boolean;
  hasUsers: boolean;
  supportPhone: string;
  platformNotice: string;
}

export interface PlatformSettings {
  allowPublicSignup: boolean;
  supportPhone: string;
  platformNotice: string;
}

export interface CustomerRecord {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  company: string;
  address: string;
  notes: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserSummary extends AuthUser {
  customerCount: number;
  batchCount: number;
}

export interface UserBackupPayload {
  version: 1;
  app: 'CardCraft Studio';
  exportedAt: string;
  user: {
    fullName: string;
    businessName: string;
    email: string;
    planId: SubscriptionPlanId;
  };
  customers: Omit<CustomerRecord, 'userId'>[];
  batches: SchoolBatch[];
}

export interface RestoreBackupSummary {
  mode: 'merge' | 'replace';
  batchesRestored: number;
  studentsRestored: number;
  customersRestored: number;
  lastBackupAt: string;
  batches: SchoolBatch[];
  customers: CustomerRecord[];
}

export type PaymentTransactionStatus = 'created' | 'captured' | 'failed';

export interface PaymentTransactionRecord {
  id: string;
  userId: string;
  planId: 'monthly' | 'yearly';
  provider: 'razorpay';
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountCents: number;
  currency: 'USD';
  status: PaymentTransactionStatus;
  verifiedVia: 'checkout' | 'webhook' | '';
  createdAt: string;
  updatedAt: string;
}

export interface RazorpayOrderPayload {
  keyId: string;
  orderId: string;
  amount: number;
  currency: 'USD';
  plan: 'monthly' | 'yearly';
}

