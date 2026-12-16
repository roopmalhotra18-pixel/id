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

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  businessName: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

export interface PlatformPublicStatus {
  allowPublicSignup: boolean;
  hasSuperAdmin: boolean;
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

export interface StaffRecord {
  id: string;
  userId: string;
  fullName: string;
  roleTitle: string;
  department: string;
  employeeCode: string;
  phone: string;
  email: string;
  shift: 'morning' | 'evening' | 'full_day';
  status: 'active' | 'on_leave' | 'inactive';
  joinedDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryRecord {
  id: string;
  userId: string;
  sku: string;
  itemName: string;
  category: string;
  quantity: number;
  reorderLevel: number;
  unitPrice: number;
  supplier: string;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
  createdAt: string;
  updatedAt: string;
}

export type OrderStatus = 'pending' | 'processing' | 'completed' | 'cancelled';

export interface OrderRecord {
  id: string;
  userId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  itemSummary: string;
  quantity: number;
  totalAmount: number;
  status: OrderStatus;
  dueDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserSummary extends AuthUser {
  customerCount: number;
  staffCount: number;
  inventoryCount: number;
  orderCount: number;
  batchCount: number;
}
