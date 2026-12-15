export type UserRole = 'super_admin' | 'manager' | 'teacher';

export type FileTypeCategory = 'pdf' | 'word' | 'powerpoint' | 'excel' | 'image';

export type ReviewStatus = 'pending' | 'approved' | 'needs_revision';

export type CustomFieldType =
  | 'subsection'
  | 'text'
  | 'textarea'
  | 'date'
  | 'number'
  | 'select'
  | 'attachment';

export interface CustomFieldDefinition {
  id: string;
  label: string;
  type: CustomFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface PortfolioSection {
  id: string;
  title: string;
  description: string;
  iconName: string;
  accentColor: string;
  order: number;
  isActive: boolean;
  isRequired: boolean;
  isSystemDefault: boolean;
  ownerId?: string; // If created personally by a teacher as a custom section
  category: string;
  customFields: CustomFieldDefinition[];
}

export interface School {
  id: string;
  name: string;
  code: string;
  stage: string;
  city: string;
  managerId?: string;
  groupsCount: number;
  createdAt: string;
}

export interface EducationalGroup {
  id: string;
  name: string;
  schoolId: string;
  managerId?: string;
  specialty: string;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  jobTitle: string;
  specialty?: string;
  qualification?: string;
  phone?: string;
  bio?: string;
  schoolId?: string;
  groupId?: string;
  assignedSchoolIds?: string[]; // For managers
  assignedGroupIds?: string[];  // For managers
  managerId?: string;           // For teachers
  allowManagerView?: boolean;   // Teacher privacy toggle: allow manager to view portfolio
  parentPortalEnabled?: boolean; // Teacher control: enable/pause Parent Portal without deleting data
  isActive: boolean;
  createdAt: string;
  lastActiveAt: string;
  storageQuotaMb: number;
}

export interface PortfolioFile {
  id: string;
  title: string;
  originalFileName: string;
  description: string;
  sectionId: string;
  ownerId: string;
  fileType: FileTypeCategory;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  updatedAt: string;
  isDeleted: boolean;
  deletedAt?: string;
  reviewStatus: ReviewStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  customFieldValues?: Record<string, string>;
  // Local runtime preview URL (Blob/DataURL) for files uploaded in browser session
  localPreviewUrl?: string;
  // Path reference prepared for Supabase private bucket (`portfolio-files`)
  storagePath: string;
}

export interface AchievementItem {
  id: string;
  ownerId: string;
  sectionId: string;
  title: string;
  description: string;
  date: string;
  level: 'مدرسة' | 'مكتب تعليم' | 'إدارة تعليم' | 'وطني' | 'دولي';
  attachmentFileId?: string;
  customFieldValues?: Record<string, string>;
  createdAt: string;
}

export interface ActivityLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  actionType:
    | 'file_upload'
    | 'file_update'
    | 'file_delete'
    | 'file_restore'
    | 'section_create'
    | 'section_update'
    | 'user_create'
    | 'review_submit'
    | 'branding_update'
    | 'settings_update';
  description: string;
  targetName?: string;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  senderName: string;
  targetRole: UserRole | 'all';
  targetUserId?: string;
  targetSchoolId?: string;
  targetGroupId?: string;
  isRead: boolean;
  createdAt: string;
  category: 'إعلان' | 'مراجعة' | 'تذكير' | 'نظام';
}

export interface PlatformBranding {
  platformName: string;
  secondaryName: string;
  tagline: string;
  logoDataUrl: string | null;
  appIconDataUrl: string | null;
  colors: {
    ivory: string;
    white: string;
    sage: string;
    rose: string;
    sand: string;
    gray: string;
    ink: string;
  };
}

export interface RolePermissionSet {
  canUploadFiles: boolean;
  canDeleteOwnFiles: boolean;
  canCreateCustomSections: boolean;
  canManageAllSections: boolean;
  canViewAssignedTeachers: boolean;
  canReviewPortfolios: boolean;
  canManageUsers: boolean;
  canManageSchools: boolean;
  canEditBranding: boolean;
  canEditSettings: boolean;
  canViewReports: boolean;
}

export interface PlatformSettings {
  maxFileSizeMb: number;
  allowedFileTypes: FileTypeCategory[];
  allowTeacherCustomSections: boolean;
  requireManagerReviewForCompletion: boolean;
  autoArchiveDeletedDays: number;
  enableEmailDigest: boolean;
  enableInAppNotifications: boolean;
  sectionCategories: string[];
  dashboardWidgets: {
    showCompletionOverview: boolean;
    showStorageOverview: boolean;
    showRecentActivities: boolean;
    showQuickUpload: boolean;
  };
}

export type SuperAdminNavId =
  | 'overview'
  | 'users'
  | 'teachers'
  | 'managers'
  | 'schools'
  | 'portfolios'
  | 'sections'
  | 'files'
  | 'reports'
  | 'notifications'
  | 'branding'
  | 'permissions'
  | 'activity_log'
  | 'settings';

export type ManagerNavId =
  | 'overview'
  | 'assigned_teachers'
  | 'assigned_schools'
  | 'review_portfolios'
  | 'reports'
  | 'notifications';

export type TeacherNavId =
  | 'overview'
  | 'my_portfolio'
  | 'my_achievements'
  | 'my_certificates'
  | 'my_evidence'
  | 'my_sections'
  | 'my_files'
  | 'my_students'
  | 'notifications'
  | 'profile';

export interface TeacherVisitCode {
  id: string;
  teacherId: string;
  code: string;
  isActive: boolean;
  totalVisits: number;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherVisitLog {
  id: string;
  visitCodeId: string;
  teacherId: string;
  sessionToken: string;
  visitorLabel: string;
  enteredAt: string;
  lastSeenAt: string;
  endedAt?: string;
  isLive: boolean;
}

export interface GuestVisitTeacherSummary {
  id: string;
  fullName: string;
  jobTitle: string;
  specialty?: string;
  qualification?: string;
  schoolName?: string;
}

export interface GuestVisitSessionPayload {
  sessionToken: string;
  enteredAt: string;
  code: string;
  teacher: GuestVisitTeacherSummary;
  sections: PortfolioSection[];
  files: PortfolioFile[];
  achievements: AchievementItem[];
}

// ============================================================================
// Parent Portal (بوابة ولي الأمر) & Teacher "طالباتي"
// ============================================================================

export type ParentRelation = 'الأم' | 'الأب' | 'أخرى';

export type StudentWorkCategory =
  | 'عمل مميز'
  | 'إنجاز'
  | 'شهادة شكر'
  | 'مشاركة صفية'
  | 'ملاحظة تربوية';

export interface PortalAttachment {
  id: string;
  name: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  localPreviewUrl?: string;
}

export interface LinkedParentSummary {
  parentId: string;
  parentName: string;
  relation: ParentRelation;
  accessCode: string;
  linkedAt: string;
}

export interface StudentRecord {
  id: string;
  teacherId: string;
  fullName: string;
  grade: string;
  classroom: string;
  linkCode: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  linkedParents: LinkedParentSummary[];
}

export interface StudentPortfolioItem {
  id: string;
  studentId: string;
  teacherId: string;
  title: string;
  description: string;
  category: StudentWorkCategory;
  itemDate: string;
  attachments: PortalAttachment[];
  createdAt: string;
}

export interface ParentConversation {
  id: string;
  teacherId: string;
  studentId: string;
  studentName: string;
  parentId: string;
  parentName: string;
  relation: ParentRelation;
  lastMessageAt: string;
  lastMessagePreview: string;
  unreadForTeacher: number;
  createdAt: string;
}

export interface ParentMessage {
  id: string;
  conversationId: string;
  senderType: 'teacher' | 'parent';
  senderName: string;
  body: string;
  attachments: PortalAttachment[];
  isReadByTeacher: boolean;
  readByTeacherAt?: string | null;
  isReadByParent: boolean;
  readByParentAt?: string | null;
  createdAt: string;
}

export interface ParentNotification {
  id: string;
  parentId: string;
  studentId?: string | null;
  teacherId?: string | null;
  kind: 'work' | 'message' | 'note' | 'system';
  title: string;
  message: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface ParentStudentCard {
  studentId: string;
  studentName: string;
  grade: string;
  classroom: string;
  linkCode: string;
  notes: string;
  relation: ParentRelation;
  teacherId: string;
  teacherName: string;
  teacherJobTitle: string;
  teacherSpecialty?: string;
  schoolName?: string;
  portalEnabled: boolean;
  portalPaused: boolean;
  conversationId?: string | null;
  unreadMessagesCount: number;
  works: StudentPortfolioItem[];
  messages: ParentMessage[];
}

export interface ParentAccountSummary {
  id: string;
  accessCode: string;
  fullName: string;
  createdAt: string;
}

export interface ParentSessionPayload {
  sessionToken: string;
  parent: ParentAccountSummary;
  students: ParentStudentCard[];
  notifications: ParentNotification[];
  unreadNotificationsCount: number;
  isNewlyCreated?: boolean;
}


