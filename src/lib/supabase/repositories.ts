import {
  PARENT_PORTAL_BUCKET,
  PRIVATE_FILES_BUCKET,
  PUBLIC_BRANDING_BUCKET,
  sendAnonRpcKeepalive,
  supabase,
  verifySupabaseAuthEndpoint,
} from './client';
import {
  mapAchievementRow,
  mapActivityRow,
  mapFileRow,
  mapGroupRow,
  mapNotificationRow,
  mapProfileRow,
  mapSchoolRow,
  mapSectionRow,
  mapVisitCodeRow,
  mapVisitLogRow,
  type SupabaseAchievementRow,
  type SupabaseActivityLogRow,
  type SupabaseGroupRow,
  type SupabaseNotificationRow,
  type SupabasePlatformConfigRow,
  type SupabasePortfolioFileRow,
  type SupabasePortfolioSectionRow,
  type SupabaseProfileRow,
  type SupabaseSchoolRow,
  type SupabaseTeacherVisitCodeRow,
  type SupabaseTeacherVisitLogRow,
} from './types';
import type {
  AchievementItem,
  ActivityLogEntry,
  EducationalGroup,
  GuestVisitSessionPayload,
  GuestVisitTeacherSummary,
  NotificationItem,
  ParentConversation,
  ParentMessage,
  ParentRelation,
  ParentSessionPayload,
  PlatformBranding,
  PlatformSettings,
  PortalAttachment,
  PortfolioFile,
  PortfolioSection,
  ReviewStatus,
  RolePermissionSet,
  School,
  StudentPortfolioItem,
  StudentRecord,
  StudentWorkCategory,
  TeacherVisitCode,
  TeacherVisitLog,
  UserAccount,
  UserRole,
} from '../../types/platform';
import { detectFileCategory } from '../../utils/formatters';

function requireClient() {
  if (!supabase) {
    throw new Error('لم يتم ربط مشروع Supabase بعد. أضف متغيرات البيئة أولاً.');
  }
  return supabase;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-\u0600-\u06FF]/g, '_');
}

const TEACHER_SUBSECTION_EXT_CATEGORY = '__teacher_subsections__';

export function mergeSectionsWithTeacherExtensions(
  rawSections: PortfolioSection[],
  teacherId: string
): PortfolioSection[] {
  const extByParent = new Map<string, PortfolioSection['customFields']>();
  rawSections.forEach((s) => {
    if (s.category === TEACHER_SUBSECTION_EXT_CATEGORY && s.ownerId === teacherId) {
      const existing = extByParent.get(s.iconName) ?? [];
      extByParent.set(s.iconName, [...existing, ...s.customFields]);
    }
  });

  return rawSections
    .filter(
      (s) =>
        s.category !== TEACHER_SUBSECTION_EXT_CATEGORY &&
        s.isActive &&
        (!s.ownerId || s.ownerId === teacherId)
    )
    .sort((a, b) => a.order - b.order)
    .map((sec) => {
      const extraSubs = extByParent.get(sec.id);
      if (!extraSubs || extraSubs.length === 0) return sec;
      return {
        ...sec,
        customFields: [...sec.customFields, ...extraSubs],
      };
    });
}

export const SupabaseBackend = {
  // --------------------------------------------------------------------------
  // Authentication
  // --------------------------------------------------------------------------
  async signIn(email: string, password: string) {
    const client = requireClient();
    const cleanEmail = email.replace(/\s+/g, '').toLowerCase();
    const { data, error } = await client.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) throw error;
    return data;
  },

  async signUp(
    email: string,
    password: string,
    fullName: string,
    jobTitle: string,
    schoolCode?: string
  ) {
    const client = requireClient();
    const cleanEmail = email.replace(/\s+/g, '').toLowerCase();
    const cleanSchoolCode = schoolCode ? schoolCode.trim().toUpperCase() : '';
    const { data, error } = await client.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          full_name: fullName,
          job_title: jobTitle || 'معلم',
          ...(cleanSchoolCode ? { school_code: cleanSchoolCode } : {}),
        },
      },
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const client = requireClient();
    const { error } = await client.auth.signOut();
    if (error) throw error;
  },

  async resetPassword(email: string) {
    const client = requireClient();
    const cleanEmail = email.replace(/\s+/g, '').toLowerCase();
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    if (error) throw error;
  },

  async testLiveConnection(): Promise<{
    ok: boolean;
    schemaReady: boolean;
    message: string;
  }> {
    if (!supabase) {
      return {
        ok: false,
        schemaReady: false,
        message: 'المتغير VITE_SUPABASE_PUBLISHABLE_KEY غير مضاف أو غير مكتمل بعد.',
      };
    }

    const endpointCheck = await verifySupabaseAuthEndpoint();
    if (!endpointCheck.ok) {
      return {
        ok: false,
        schemaReady: false,
        message: `تعذر التحقق من الاتصال بخدمة المصادقة في Supabase: ${endpointCheck.error || 'خطأ غير معروف'}`,
      };
    }

    const { error: dbErr } = await supabase.from('platform_config').select('id').limit(1);
    if (dbErr) {
      return {
        ok: true,
        schemaReady: false,
        message: `تم التحقق من المفتاح والاتصال بالمشروع بنجاح، لكن الجداول أو الترحيلات غير مكتملة بعد: ${dbErr.message}`,
      };
    }

    return {
      ok: true,
      schemaReady: true,
      message: 'تم التحقق من الاتصال بـ Supabase وجاهزية قاعدة البيانات والجداول بنجاح.',
    };
  },

  // --------------------------------------------------------------------------
  // Initial Workspace Hydration (RLS enforces all role boundaries on server)
  // --------------------------------------------------------------------------
  async loadPublicConfig(): Promise<{
    branding?: PlatformBranding;
    permissions?: Record<UserRole, RolePermissionSet>;
    settings?: PlatformSettings;
  } | null> {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('platform_config')
      .select('*')
      .eq('id', 'default')
      .maybeSingle<SupabasePlatformConfigRow>();
    if (error || !data) return null;
    return {
      branding: data.branding,
      permissions: data.permissions,
      settings: data.settings,
    };
  },

  async loadAuthenticatedWorkspace(userId: string, retried = false): Promise<{
    users: UserAccount[];
    schools: School[];
    groups: EducationalGroup[];
    sections: PortfolioSection[];
    files: PortfolioFile[];
    achievements: AchievementItem[];
    activityLogs: ActivityLogEntry[];
    notifications: NotificationItem[];
    branding?: PlatformBranding;
    permissions?: Record<UserRole, RolePermissionSet>;
    settings?: PlatformSettings;
  }> {
    const client = requireClient();

    const [
      profilesRes,
      schoolsRes,
      groupsRes,
      mgrSchoolsRes,
      mgrGroupsRes,
      sectionsRes,
      filesRes,
      achievementsRes,
      logsRes,
      notifsRes,
      notifReadsRes,
      configRes,
    ] = await Promise.all([
      client.from('profiles').select('*').order('created_at', { ascending: false }),
      client.from('schools').select('*').order('created_at', { ascending: false }),
      client.from('educational_groups').select('*').order('created_at', { ascending: false }),
      client.from('manager_school_assignments').select('manager_id, school_id'),
      client.from('manager_group_assignments').select('manager_id, group_id'),
      client.from('portfolio_sections').select('*').order('sort_order', { ascending: true }),
      client.from('portfolio_files').select('*').order('uploaded_at', { ascending: false }),
      client.from('achievements').select('*').order('created_at', { ascending: false }),
      client.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(100),
      client.from('notifications').select('*').order('created_at', { ascending: false }),
      client.from('notification_reads').select('notification_id').eq('user_id', userId),
      client.from('platform_config').select('*').eq('id', 'default').maybeSingle(),
    ]);

    const firstCoreError =
      (profilesRes.error && { table: 'profiles', err: profilesRes.error }) ||
      (schoolsRes.error && { table: 'schools', err: schoolsRes.error }) ||
      (groupsRes.error && { table: 'educational_groups', err: groupsRes.error }) ||
      (sectionsRes.error && { table: 'portfolio_sections', err: sectionsRes.error }) ||
      (filesRes.error && { table: 'portfolio_files', err: filesRes.error }) ||
      null;

    if (firstCoreError) {
      const { table, err } = firstCoreError;
      const errMsg = err.message || 'خطأ في الاستعلام';
      const isJwtIssue =
        err.code === 'PGRST301' ||
        err.code === 'PGRST302' ||
        err.code === 'PGRST303' ||
        errMsg.toLowerCase().includes('jwt');
      if (isJwtIssue && !retried) {
        const { data: refreshed } = await client.auth.refreshSession();
        if (refreshed.session?.user?.id) {
          return this.loadAuthenticatedWorkspace(refreshed.session.user.id, true);
        }
      }
      throw new Error(`[${table}] ${errMsg}${err.code ? ` (${err.code})` : ''}`);
    }

    const groupsList = (groupsRes.data as SupabaseGroupRow[]).map(mapGroupRow);
    const schoolsList = (schoolsRes.data as SupabaseSchoolRow[]).map((s) =>
      mapSchoolRow(s, groupsList.filter((g) => g.schoolId === s.id).length)
    );

    const mgrSchoolMap = new Map<string, string[]>();
    (mgrSchoolsRes.data ?? []).forEach((row: { manager_id: string; school_id: string }) => {
      const prev = mgrSchoolMap.get(row.manager_id) ?? [];
      mgrSchoolMap.set(row.manager_id, [...prev, row.school_id]);
    });

    const mgrGroupMap = new Map<string, string[]>();
    (mgrGroupsRes.data ?? []).forEach((row: { manager_id: string; group_id: string }) => {
      const prev = mgrGroupMap.get(row.manager_id) ?? [];
      mgrGroupMap.set(row.manager_id, [...prev, row.group_id]);
    });

    const usersList = (profilesRes.data as SupabaseProfileRow[]).map((p) =>
      mapProfileRow(p, mgrSchoolMap.get(p.id) ?? [], mgrGroupMap.get(p.id) ?? [])
    );

    const sectionsList = (sectionsRes.data as SupabasePortfolioSectionRow[]).map(mapSectionRow);
    const filesList = (filesRes.data as SupabasePortfolioFileRow[]).map(mapFileRow);
    const achievementsList = ((achievementsRes.data ?? []) as SupabaseAchievementRow[]).map(
      mapAchievementRow
    );
    const logsList = ((logsRes.data ?? []) as SupabaseActivityLogRow[]).map(mapActivityRow);
    const readIds = new Set<string>(
      (notifReadsRes.data ?? []).map((r: { notification_id: string }) => r.notification_id)
    );
    const notificationsList = ((notifsRes.data ?? []) as SupabaseNotificationRow[]).map((n) =>
      mapNotificationRow(n, readIds)
    );

    const cfg = configRes.data as SupabasePlatformConfigRow | null;

    return {
      users: usersList,
      schools: schoolsList,
      groups: groupsList,
      sections: sectionsList,
      files: filesList,
      achievements: achievementsList,
      activityLogs: logsList,
      notifications: notificationsList,
      branding: cfg?.branding,
      permissions: cfg?.permissions,
      settings: cfg?.settings,
    };
  },

  // --------------------------------------------------------------------------
  // Private File Storage & Metadata CRUD
  // --------------------------------------------------------------------------
  async uploadPrivateFile(input: {
    ownerId: string;
    sectionId: string;
    file: File;
    title: string;
    description: string;
    customFieldValues?: Record<string, string>;
  }): Promise<PortfolioFile> {
    const client = requireClient();
    const fileType = detectFileCategory(input.file.name, input.file.type);
    const safeName = sanitizeFilename(input.file.name);
    const storagePath = `${input.ownerId}/${input.sectionId}/${crypto.randomUUID()}_${safeName}`;

    const { error: uploadError } = await client.storage
      .from(PRIVATE_FILES_BUCKET)
      .upload(storagePath, input.file, {
        cacheControl: '3600',
        upsert: false,
        contentType: input.file.type || 'application/octet-stream',
      });

    if (uploadError) throw uploadError;

    const { data, error: dbError } = await client
      .from('portfolio_files')
      .insert({
        title: input.title.trim() || input.file.name.replace(/\.[^/.]+$/, ''),
        original_file_name: input.file.name,
        description: input.description.trim(),
        section_id: input.sectionId,
        owner_id: input.ownerId,
        file_type: fileType,
        mime_type: input.file.type || 'application/octet-stream',
        size_bytes: input.file.size,
        storage_path: storagePath,
        custom_field_values: input.customFieldValues ?? {},
      })
      .select()
      .single<SupabasePortfolioFileRow>();

    if (dbError) {
      // Roll back storage object if DB insert fails
      await client.storage.from(PRIVATE_FILES_BUCKET).remove([storagePath]);
      throw dbError;
    }

    return mapFileRow(data);
  },

  async uploadPrivateFilesBatch(
    inputs: {
      ownerId: string;
      sectionId: string;
      file: File;
      title: string;
      description: string;
      customFieldValues?: Record<string, string>;
    }[],
    options?: {
      onProgress?: (completed: number, total: number) => void;
      onChunkSaved?: (savedChunk: PortfolioFile[]) => void;
    }
  ): Promise<PortfolioFile[]> {
    const client = requireClient();
    const total = inputs.length;
    if (total === 0) return [];

    const hasLargeFiles = inputs.some((i) => i.file.size > 10 * 1024 * 1024);
    const concurrency = Math.min(hasLargeFiles ? 4 : 8, total);
    const dbChunkSize = 15;

    type PreparedRow = {
      index: number;
      storagePath: string;
      dbRow: {
        title: string;
        original_file_name: string;
        description: string;
        section_id: string;
        owner_id: string;
        file_type: string;
        mime_type: string;
        size_bytes: number;
        storage_path: string;
        custom_field_values: Record<string, string>;
      };
    };

    const pendingInsertBuffer: PreparedRow[] = [];
    const savedByIndex: (PortfolioFile | null)[] = new Array(total).fill(null);
    let cursor = 0;
    let completedStorage = 0;
    let flushingPromise: Promise<void> | null = null;

    const flushBuffer = async (forceAll: boolean) => {
      if (pendingInsertBuffer.length === 0) return;
      if (!forceAll && pendingInsertBuffer.length < dbChunkSize) return;

      const chunk = pendingInsertBuffer.splice(0, dbChunkSize);
      const { data, error } = await client
        .from('portfolio_files')
        .insert(chunk.map((c) => c.dbRow))
        .select();

      if (error || !data) {
        const pathsToRemove = [
          ...chunk.map((c) => c.storagePath),
          ...pendingInsertBuffer.map((c) => c.storagePath),
        ];
        if (pathsToRemove.length > 0) {
          await client.storage.from(PRIVATE_FILES_BUCKET).remove(pathsToRemove).catch(() => undefined);
        }
        throw error ?? new Error('فشل حفظ بيانات الملفات في قاعدة البيانات');
      }

      const mapped = (data as SupabasePortfolioFileRow[]).map(mapFileRow);
      chunk.forEach((entry, idx) => {
        if (mapped[idx]) {
          savedByIndex[entry.index] = mapped[idx];
        }
      });
      options?.onChunkSaved?.(mapped);
    };

    const scheduleFlush = async (forceAll = false) => {
      while (flushingPromise) {
        await flushingPromise;
      }
      if (pendingInsertBuffer.length === 0) return;
      if (!forceAll && pendingInsertBuffer.length < dbChunkSize) return;
      flushingPromise = (async () => {
        while (
          pendingInsertBuffer.length >= dbChunkSize ||
          (forceAll && pendingInsertBuffer.length > 0)
        ) {
          await flushBuffer(forceAll);
        }
      })();
      try {
        await flushingPromise;
      } finally {
        flushingPromise = null;
      }
    };

    const worker = async () => {
      while (cursor < total) {
        const currentIndex = cursor;
        cursor += 1;
        const item = inputs[currentIndex];
        const fileType = detectFileCategory(item.file.name, item.file.type);
        const safeName = sanitizeFilename(item.file.name);
        const storagePath = `${item.ownerId}/${item.sectionId}/${crypto.randomUUID()}_${safeName}`;

        const { error: uploadError } = await client.storage
          .from(PRIVATE_FILES_BUCKET)
          .upload(storagePath, item.file, {
            cacheControl: '3600',
            upsert: false,
            contentType: item.file.type || 'application/octet-stream',
          });

        if (uploadError) {
          throw uploadError;
        }

        pendingInsertBuffer.push({
          index: currentIndex,
          storagePath,
          dbRow: {
            title: item.title.trim() || item.file.name.replace(/\.[^/.]+$/, ''),
            original_file_name: item.file.name,
            description: item.description.trim(),
            section_id: item.sectionId,
            owner_id: item.ownerId,
            file_type: fileType,
            mime_type: item.file.type || 'application/octet-stream',
            size_bytes: item.file.size,
            storage_path: storagePath,
            custom_field_values: item.customFieldValues ?? {},
          },
        });

        completedStorage += 1;
        options?.onProgress?.(completedStorage, total);

        if (pendingInsertBuffer.length >= dbChunkSize) {
          await scheduleFlush(false);
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      await scheduleFlush(true);
    } catch (err) {
      if (pendingInsertBuffer.length > 0) {
        const leftoverPaths = pendingInsertBuffer.splice(0).map((c) => c.storagePath);
        await client.storage.from(PRIVATE_FILES_BUCKET).remove(leftoverPaths).catch(() => undefined);
      }
      throw err;
    }

    return savedByIndex.filter((f): f is PortfolioFile => Boolean(f));
  },

  async getSignedFileUrl(storagePath: string, expiresInSeconds = 3600): Promise<string> {
    const client = requireClient();
    const { data, error } = await client.storage
      .from(PRIVATE_FILES_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error) throw error;
    return data.signedUrl;
  },

  async updateFileMetadata(
    fileId: string,
    updates: {
      title?: string;
      description?: string;
      sectionId?: string;
      customFieldValues?: Record<string, string>;
    }
  ): Promise<PortfolioFile> {
    const client = requireClient();
    const payload: Record<string, unknown> = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.sectionId !== undefined) payload.section_id = updates.sectionId;
    if (updates.customFieldValues !== undefined)
      payload.custom_field_values = updates.customFieldValues;

    const { data, error } = await client
      .from('portfolio_files')
      .update(payload)
      .eq('id', fileId)
      .select()
      .single<SupabasePortfolioFileRow>();

    if (error) throw error;
    return mapFileRow(data);
  },

  async replacePrivateFile(
    existing: PortfolioFile,
    newFile: File,
    customFieldValues?: Record<string, string>
  ): Promise<PortfolioFile> {
    const client = requireClient();
    const fileType = detectFileCategory(newFile.name, newFile.type);
    const safeName = sanitizeFilename(newFile.name);
    const newPath = `${existing.ownerId}/${existing.sectionId}/${crypto.randomUUID()}_${safeName}`;

    const { error: uploadError } = await client.storage
      .from(PRIVATE_FILES_BUCKET)
      .upload(newPath, newFile, {
        contentType: newFile.type || 'application/octet-stream',
      });
    if (uploadError) throw uploadError;

    const { data, error: dbError } = await client
      .from('portfolio_files')
      .update({
        original_file_name: newFile.name,
        file_type: fileType,
        mime_type: newFile.type || existing.mimeType,
        size_bytes: newFile.size,
        storage_path: newPath,
        ...(customFieldValues ? { custom_field_values: customFieldValues } : {}),
      })
      .eq('id', existing.id)
      .select()
      .single<SupabasePortfolioFileRow>();

    if (dbError) {
      await client.storage.from(PRIVATE_FILES_BUCKET).remove([newPath]);
      throw dbError;
    }

    // Remove previous binary safely
    await client.storage.from(PRIVATE_FILES_BUCKET).remove([existing.storagePath]);
    return mapFileRow(data);
  },

  async softDeleteFile(fileId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('portfolio_files')
      .update({ is_deleted: true, deleted_at: new Date().toISOString() })
      .eq('id', fileId);
    if (error) throw error;
  },

  async batchSoftDeleteFiles(fileIds: string[]): Promise<void> {
    if (fileIds.length === 0) return;
    const client = requireClient();
    const { error } = await client
      .from('portfolio_files')
      .update({ is_deleted: true, deleted_at: new Date().toISOString() })
      .in('id', fileIds);
    if (error) throw error;
  },

  async restoreFile(fileId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('portfolio_files')
      .update({ is_deleted: false, deleted_at: null })
      .eq('id', fileId);
    if (error) throw error;
  },

  async batchRestoreFiles(fileIds: string[]): Promise<void> {
    if (fileIds.length === 0) return;
    const client = requireClient();
    const { error } = await client
      .from('portfolio_files')
      .update({ is_deleted: false, deleted_at: null })
      .in('id', fileIds);
    if (error) throw error;
  },

  async permanentlyDeleteFile(file: PortfolioFile): Promise<void> {
    const client = requireClient();
    const { error: dbError } = await client.from('portfolio_files').delete().eq('id', file.id);
    if (dbError) throw dbError;
    await client.storage.from(PRIVATE_FILES_BUCKET).remove([file.storagePath]);
  },

  async batchPermanentlyDeleteFiles(filesToDelete: PortfolioFile[]): Promise<void> {
    if (filesToDelete.length === 0) return;
    const client = requireClient();
    const ids = filesToDelete.map((f) => f.id);
    const paths = filesToDelete.map((f) => f.storagePath).filter(Boolean);
    const { error: dbError } = await client.from('portfolio_files').delete().in('id', ids);
    if (dbError) throw dbError;
    if (paths.length > 0) {
      await client.storage.from(PRIVATE_FILES_BUCKET).remove(paths);
    }
  },

  async reviewFile(
    fileId: string,
    reviewerId: string,
    status: ReviewStatus,
    note: string
  ): Promise<PortfolioFile> {
    const client = requireClient();
    const { data, error } = await client
      .from('portfolio_files')
      .update({
        review_status: status,
        review_note: note.trim(),
        reviewed_by: reviewerId,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', fileId)
      .select()
      .single<SupabasePortfolioFileRow>();

    if (error) throw error;
    return mapFileRow(data);
  },

  // --------------------------------------------------------------------------
  // Dynamic Sections
  // --------------------------------------------------------------------------
  async createSection(input: Omit<PortfolioSection, 'id'>): Promise<PortfolioSection> {
    const client = requireClient();
    const { data, error } = await client
      .from('portfolio_sections')
      .insert({
        title: input.title,
        description: input.description,
        icon_name: input.iconName,
        accent_color: input.accentColor,
        sort_order: input.order,
        is_active: input.isActive,
        is_required: input.isRequired,
        is_system_default: input.isSystemDefault,
        owner_id: input.ownerId ?? null,
        category: input.category,
        custom_fields: input.customFields,
      })
      .select()
      .single<SupabasePortfolioSectionRow>();
    if (error) throw error;
    return mapSectionRow(data);
  },

  async updateSection(id: string, updates: Partial<PortfolioSection>): Promise<void> {
    const client = requireClient();
    const payload: Record<string, unknown> = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.accentColor !== undefined) payload.accent_color = updates.accentColor;
    if (updates.order !== undefined) payload.sort_order = updates.order;
    if (updates.isActive !== undefined) payload.is_active = updates.isActive;
    if (updates.isRequired !== undefined) payload.is_required = updates.isRequired;
    if (updates.category !== undefined) payload.category = updates.category;
    if (updates.customFields !== undefined) payload.custom_fields = updates.customFields;

    const { error } = await client.from('portfolio_sections').update(payload).eq('id', id);
    if (error) throw error;
  },

  async deleteSection(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('portfolio_sections').delete().eq('id', id);
    if (error) throw error;
  },

  // --------------------------------------------------------------------------
  // Achievements
  // --------------------------------------------------------------------------
  async createAchievement(
    ownerId: string,
    input: Omit<AchievementItem, 'id' | 'ownerId' | 'createdAt'>
  ): Promise<AchievementItem> {
    const client = requireClient();
    const { data, error } = await client
      .from('achievements')
      .insert({
        owner_id: ownerId,
        section_id: input.sectionId,
        title: input.title,
        description: input.description,
        achieved_date: input.date,
        level: input.level,
        attachment_file_id: input.attachmentFileId ?? null,
        custom_field_values: input.customFieldValues ?? {},
      })
      .select()
      .single<SupabaseAchievementRow>();
    if (error) throw error;
    return mapAchievementRow(data);
  },

  async deleteAchievement(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('achievements').delete().eq('id', id);
    if (error) throw error;
  },

  // --------------------------------------------------------------------------
  // Users, Schools & Groups
  // --------------------------------------------------------------------------
  async updateProfile(id: string, updates: Partial<UserAccount>): Promise<void> {
    const client = requireClient();
    const payload: Record<string, unknown> = {};
    if (updates.fullName !== undefined) payload.full_name = updates.fullName;
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.jobTitle !== undefined) payload.job_title = updates.jobTitle;
    if (updates.specialty !== undefined) payload.specialty = updates.specialty;
    if (updates.qualification !== undefined) payload.qualification = updates.qualification;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.bio !== undefined) payload.bio = updates.bio;
    if (updates.schoolId !== undefined) payload.school_id = updates.schoolId || null;
    if (updates.groupId !== undefined) payload.group_id = updates.groupId || null;
    if (updates.managerId !== undefined) payload.manager_id = updates.managerId || null;
    if (updates.allowManagerView !== undefined)
      payload.allow_manager_view = updates.allowManagerView;
    if (updates.parentPortalEnabled !== undefined)
      payload.parent_portal_enabled = updates.parentPortalEnabled;
    if (updates.isActive !== undefined) payload.is_active = updates.isActive;

    const { error } = await client.from('profiles').update(payload).eq('id', id);
    if (error) throw error;

    if (updates.assignedSchoolIds !== undefined) {
      await client.from('manager_school_assignments').delete().eq('manager_id', id);
      if (updates.assignedSchoolIds.length > 0) {
        await client.from('manager_school_assignments').insert(
          updates.assignedSchoolIds.map((school_id) => ({ manager_id: id, school_id }))
        );
      }
    }
  },

  async joinSchoolByCode(schoolCode: string): Promise<School> {
    const client = requireClient();
    const { data, error } = await client.rpc('join_school_by_code', {
      target_code: schoolCode.trim().toUpperCase(),
    });
    if (error) throw error;
    return mapSchoolRow(data as SupabaseSchoolRow, 0);
  },

  async createSchool(input: Omit<School, 'id' | 'createdAt' | 'groupsCount'>): Promise<School> {
    const client = requireClient();
    const { data, error } = await client
      .from('schools')
      .insert({
        name: input.name,
        code: input.code.trim().toUpperCase(),
        stage: input.stage,
        city: input.city,
        manager_id: input.managerId ?? null,
      })
      .select()
      .single<SupabaseSchoolRow>();
    if (error) throw error;
    return mapSchoolRow(data, 0);
  },

  async updateSchool(id: string, updates: Partial<School>): Promise<School> {
    const client = requireClient();
    const payload: Record<string, unknown> = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.code !== undefined) payload.code = updates.code.trim().toUpperCase();
    if (updates.stage !== undefined) payload.stage = updates.stage;
    if (updates.city !== undefined) payload.city = updates.city.trim();
    if ('managerId' in updates) payload.manager_id = updates.managerId || null;

    const { data, error } = await client
      .from('schools')
      .update(payload)
      .eq('id', id)
      .select()
      .single<SupabaseSchoolRow>();
    if (error) throw error;
    return mapSchoolRow(data, updates.groupsCount ?? 0);
  },

  async deleteSchool(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('schools').delete().eq('id', id);
    if (error) throw error;
  },

  async createGroup(input: Omit<EducationalGroup, 'id' | 'createdAt'>): Promise<EducationalGroup> {
    const client = requireClient();
    const { data, error } = await client
      .from('educational_groups')
      .insert({
        name: input.name,
        school_id: input.schoolId,
        manager_id: input.managerId ?? null,
        specialty: input.specialty,
      })
      .select()
      .single<SupabaseGroupRow>();
    if (error) throw error;
    return mapGroupRow(data);
  },

  async deleteGroup(id: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('educational_groups').delete().eq('id', id);
    if (error) throw error;
  },

  // --------------------------------------------------------------------------
  // Notifications & Activity Logs
  // --------------------------------------------------------------------------
  async sendNotification(input: {
    senderId: string;
    senderName: string;
    title: string;
    message: string;
    targetRole: UserRole | 'all';
    targetSchoolId?: string;
    targetGroupId?: string;
    targetUserId?: string;
    category: NotificationItem['category'];
  }): Promise<NotificationItem> {
    const client = requireClient();
    const { data, error } = await client
      .from('notifications')
      .insert({
        sender_id: input.senderId,
        sender_name: input.senderName,
        title: input.title,
        message: input.message,
        target_role: input.targetRole,
        target_school_id: input.targetSchoolId || null,
        target_group_id: input.targetGroupId || null,
        target_user_id: input.targetUserId || null,
        category: input.category,
      })
      .select()
      .single<SupabaseNotificationRow>();
    if (error) throw error;
    return mapNotificationRow(data, new Set());
  },

  async markNotificationRead(notificationId: string, userId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('notification_reads')
      .upsert({ notification_id: notificationId, user_id: userId });
    if (error) throw error;
  },

  async logActivity(entry: {
    actorId: string;
    actorName: string;
    actorRole: UserRole;
    actionType: ActivityLogEntry['actionType'];
    description: string;
    targetName?: string;
  }): Promise<void> {
    const client = requireClient();
    await client.from('activity_logs').insert({
      actor_id: entry.actorId,
      actor_name: entry.actorName,
      actor_role: entry.actorRole,
      action_type: entry.actionType,
      description: entry.description,
      target_name: entry.targetName ?? null,
    });
  },

  // --------------------------------------------------------------------------
  // Branding & Platform Config
  // --------------------------------------------------------------------------
  async uploadBrandingAsset(file: File, kind: 'logo' | 'app_icon'): Promise<string> {
    const client = requireClient();
    const ext = file.name.split('.').pop() || 'png';
    const path = `${kind}_${Date.now()}.${ext}`;
    const { error } = await client.storage.from(PUBLIC_BRANDING_BUCKET).upload(path, file, {
      upsert: true,
      contentType: file.type,
    });
    if (error) throw error;
    const { data } = client.storage.from(PUBLIC_BRANDING_BUCKET).getPublicUrl(path);
    return data.publicUrl;
  },

  async savePlatformConfig(
    userId: string,
    payload: {
      branding: PlatformBranding;
      permissions: Record<UserRole, RolePermissionSet>;
      settings: PlatformSettings;
    }
  ): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('platform_config').upsert({
      id: 'default',
      branding: payload.branding,
      permissions: payload.permissions,
      settings: payload.settings,
      updated_at: new Date().toISOString(),
      updated_by: userId,
    });
    if (error) throw error;
  },

  // --------------------------------------------------------------------------
  // Temporary Visit Codes (Teacher Control + Live Logs + Guest Read-Only View)
  // --------------------------------------------------------------------------
  async getOrCreateMyVisitCode(): Promise<TeacherVisitCode> {
    const client = requireClient();
    const { data, error } = await client
      .rpc('get_or_create_my_visit_code')
      .single<SupabaseTeacherVisitCodeRow>();
    if (error) throw error;
    return mapVisitCodeRow(data);
  },

  async getMyVisitLogs(teacherId: string): Promise<TeacherVisitLog[]> {
    const client = requireClient();
    const { data, error } = await client
      .from('teacher_visit_logs')
      .select('*')
      .eq('teacher_id', teacherId)
      .order('entered_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return ((data ?? []) as SupabaseTeacherVisitLogRow[]).map(mapVisitLogRow);
  },

  async toggleMyVisitCode(nextActive: boolean): Promise<TeacherVisitCode> {
    const client = requireClient();
    const { data, error } = await client
      .rpc('toggle_my_visit_code', { next_active: nextActive })
      .single<SupabaseTeacherVisitCodeRow>();
    if (error) throw error;
    return mapVisitCodeRow(data);
  },

  async regenerateMyVisitCode(): Promise<TeacherVisitCode> {
    const client = requireClient();
    const { data, error } = await client
      .rpc('regenerate_my_visit_code')
      .single<SupabaseTeacherVisitCodeRow>();
    if (error) throw error;
    return mapVisitCodeRow(data);
  },

  async enterVisitSession(code: string, visitorName?: string): Promise<GuestVisitSessionPayload> {
    const client = requireClient();
    const { data, error } = await client.rpc('enter_visit_session', {
      p_code: code.trim().toUpperCase(),
      p_visitor_name: visitorName?.trim() || null,
    });
    if (error) throw error;

    const raw = data as {
      sessionToken: string;
      enteredAt: string;
      code: string;
      teacher: GuestVisitTeacherSummary;
      sections: SupabasePortfolioSectionRow[];
      files: SupabasePortfolioFileRow[];
      achievements: SupabaseAchievementRow[];
    };

    const mappedRawSections = (raw.sections ?? []).map(mapSectionRow);
    return {
      sessionToken: raw.sessionToken,
      enteredAt: raw.enteredAt,
      code: raw.code,
      teacher: raw.teacher,
      sections: mergeSectionsWithTeacherExtensions(mappedRawSections, raw.teacher.id),
      files: (raw.files ?? []).map(mapFileRow),
      achievements: (raw.achievements ?? []).map(mapAchievementRow),
    };
  },

  async pingVisitSession(
    code: string,
    sessionToken: string,
    teacherId: string
  ): Promise<
    | {
        active: true;
        sections: PortfolioSection[];
        files: PortfolioFile[];
        achievements: AchievementItem[];
      }
    | { active: false }
  > {
    const client = requireClient();
    const { data, error } = await client.rpc('ping_visit_session', {
      p_code: code.trim().toUpperCase(),
      p_session_token: sessionToken,
    });
    if (error) throw error;

    const raw = data as {
      active: boolean;
      sections?: SupabasePortfolioSectionRow[];
      files?: SupabasePortfolioFileRow[];
      achievements?: SupabaseAchievementRow[];
    };

    if (!raw?.active) {
      return { active: false };
    }

    const mappedRawSections = (raw.sections ?? []).map(mapSectionRow);
    return {
      active: true,
      sections: mergeSectionsWithTeacherExtensions(mappedRawSections, teacherId),
      files: (raw.files ?? []).map(mapFileRow),
      achievements: (raw.achievements ?? []).map(mapAchievementRow),
    };
  },

  async endVisitSession(sessionToken: string): Promise<void> {
    if (!supabase) return;
    await supabase.rpc('end_visit_session', { p_session_token: sessionToken });
  },

  endVisitSessionKeepalive(sessionToken: string): void {
    sendAnonRpcKeepalive('end_visit_session', { p_session_token: sessionToken });
  },

  async getGuestSignedFileUrl(storagePath: string, expiresInSeconds = 300): Promise<string> {
    const client = requireClient();
    const { data, error } = await client.storage
      .from(PRIVATE_FILES_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error) throw error;
    return data.signedUrl;
  },

  // --------------------------------------------------------------------------
  // Parent Portal (بوابة ولي الأمر) & Teacher "طالباتي"
  // --------------------------------------------------------------------------
  async loadTeacherParentPortalData(): Promise<{
    students: StudentRecord[];
    works: StudentPortfolioItem[];
    conversations: ParentConversation[];
    messages: ParentMessage[];
  }> {
    const client = requireClient();
    const { data, error } = await client.rpc('get_teacher_parent_portal_data');
    if (error) throw error;
    const raw = (data ?? {}) as {
      students?: StudentRecord[];
      works?: StudentPortfolioItem[];
      conversations?: ParentConversation[];
      messages?: ParentMessage[];
    };
    return {
      students: raw.students ?? [],
      works: raw.works ?? [],
      conversations: raw.conversations ?? [],
      messages: raw.messages ?? [],
    };
  },

  async createStudent(
    teacherId: string,
    input: { fullName: string; grade: string; classroom: string; notes?: string }
  ): Promise<StudentRecord> {
    const client = requireClient();
    const { data, error } = await client
      .from('students')
      .insert({
        teacher_id: teacherId,
        full_name: input.fullName.trim(),
        grade: input.grade.trim(),
        classroom: input.classroom.trim(),
        notes: (input.notes ?? '').trim(),
        link_code: '',
      })
      .select()
      .single<{
        id: string;
        teacher_id: string;
        full_name: string;
        grade: string;
        classroom: string;
        link_code: string;
        notes: string;
        created_at: string;
        updated_at: string;
      }>();
    if (error) throw error;
    return {
      id: data.id,
      teacherId: data.teacher_id,
      fullName: data.full_name,
      grade: data.grade,
      classroom: data.classroom,
      linkCode: data.link_code,
      notes: data.notes,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      linkedParents: [],
    };
  },

  async updateStudent(
    studentId: string,
    updates: { fullName: string; grade: string; classroom: string; notes?: string }
  ): Promise<void> {
    const client = requireClient();
    const { error } = await client
      .from('students')
      .update({
        full_name: updates.fullName.trim(),
        grade: updates.grade.trim(),
        classroom: updates.classroom.trim(),
        notes: (updates.notes ?? '').trim(),
      })
      .eq('id', studentId);
    if (error) throw error;
  },

  async deleteStudent(studentId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('students').delete().eq('id', studentId);
    if (error) throw error;
  },

  async uploadTeacherPortalAttachments(
    teacherId: string,
    subFolder: string,
    files: File[]
  ): Promise<PortalAttachment[]> {
    const client = requireClient();
    const uploaded: PortalAttachment[] = [];
    for (const file of files) {
      const asciiName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'file';
      const path = `${teacherId}/${subFolder}/${crypto.randomUUID()}_${asciiName}`;
      const { error } = await client.storage.from(PARENT_PORTAL_BUCKET).upload(path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || 'application/octet-stream',
      });
      if (error) {
        if (uploaded.length > 0) {
          await client.storage
            .from(PARENT_PORTAL_BUCKET)
            .remove(uploaded.map((u) => u.path))
            .catch(() => undefined);
        }
        throw error;
      }
      uploaded.push({
        id: crypto.randomUUID(),
        name: file.name,
        path,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      });
    }
    return uploaded;
  },

  async addStudentWork(input: {
    studentId: string;
    title: string;
    description: string;
    category: StudentWorkCategory;
    itemDate: string;
    attachments: PortalAttachment[];
  }): Promise<StudentPortfolioItem> {
    const client = requireClient();
    const { data, error } = await client.rpc('teacher_add_student_work', {
      p_student_id: input.studentId,
      p_title: input.title,
      p_description: input.description,
      p_category: input.category,
      p_item_date: input.itemDate,
      p_attachments: input.attachments,
    });
    if (error) throw error;
    return data as StudentPortfolioItem;
  },

  async deleteStudentWork(work: StudentPortfolioItem): Promise<void> {
    const client = requireClient();
    const { error } = await client.from('student_portfolio_items').delete().eq('id', work.id);
    if (error) throw error;
    const paths = (work.attachments ?? []).map((a) => a.path).filter(Boolean);
    if (paths.length > 0) {
      await client.storage.from(PARENT_PORTAL_BUCKET).remove(paths).catch(() => undefined);
    }
  },

  async sendTeacherParentMessage(
    conversationId: string,
    body: string,
    attachments: PortalAttachment[] = []
  ): Promise<ParentMessage> {
    const client = requireClient();
    const { data, error } = await client.rpc('teacher_send_parent_message', {
      p_conversation_id: conversationId,
      p_body: body,
      p_attachments: attachments,
    });
    if (error) throw error;
    return data as ParentMessage;
  },

  async sendTeacherNoteToStudentParents(
    studentId: string,
    title: string,
    message: string
  ): Promise<number> {
    const client = requireClient();
    const { data, error } = await client.rpc('teacher_send_student_note', {
      p_student_id: studentId,
      p_title: title,
      p_message: message,
    });
    if (error) throw error;
    return Number(data ?? 0);
  },

  async markTeacherMessagesRead(conversationId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('teacher_mark_conversation_read', {
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  },

  async getSignedParentPortalFileUrl(
    storagePath: string,
    expiresInSeconds = 1800
  ): Promise<string> {
    const client = requireClient();
    const { data, error } = await client.storage
      .from(PARENT_PORTAL_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error) throw error;
    return data.signedUrl;
  },

  async registerParentAccount(input: {
    studentName: string;
    parentName: string;
    relation: ParentRelation;
    linkCode: string;
    password: string;
  }): Promise<ParentSessionPayload> {
    const client = requireClient();
    const { data, error } = await client.rpc('register_parent_account', {
      p_student_name: input.studentName,
      p_parent_name: input.parentName,
      p_relation: input.relation,
      p_link_code: input.linkCode.trim().toUpperCase(),
      p_password: input.password,
    });
    if (error) throw error;
    return { ...(data as ParentSessionPayload), isNewlyCreated: true };
  },

  async loginParentAccount(accessCode: string, password: string): Promise<ParentSessionPayload> {
    const client = requireClient();
    const { data, error } = await client.rpc('login_parent_account', {
      p_access_code: accessCode.trim().toUpperCase(),
      p_password: password,
    });
    if (error) throw error;
    return data as ParentSessionPayload;
  },

  async recoverParentAccess(input: {
    studentName: string;
    parentName: string;
    relation: ParentRelation;
    linkCode: string;
    newPassword: string;
  }): Promise<ParentSessionPayload> {
    const client = requireClient();
    const { data, error } = await client.rpc('recover_parent_access', {
      p_student_name: input.studentName,
      p_parent_name: input.parentName,
      p_relation: input.relation,
      p_link_code: input.linkCode.trim().toUpperCase(),
      p_new_password: input.newPassword,
    });
    if (error) throw error;
    return data as ParentSessionPayload;
  },

  async fetchParentPortalData(sessionToken: string): Promise<ParentSessionPayload> {
    const client = requireClient();
    const { data, error } = await client.rpc('get_parent_portal_data', {
      p_session_token: sessionToken,
    });
    if (error) throw error;
    return data as ParentSessionPayload;
  },

  async linkStudentToParent(
    sessionToken: string,
    input: { studentName: string; linkCode: string; relation: ParentRelation }
  ): Promise<ParentSessionPayload> {
    const client = requireClient();
    const { data, error } = await client.rpc('link_student_to_parent', {
      p_session_token: sessionToken,
      p_student_name: input.studentName,
      p_link_code: input.linkCode.trim().toUpperCase(),
      p_relation: input.relation,
    });
    if (error) throw error;
    return data as ParentSessionPayload;
  },

  async uploadParentChatAttachments(
    sessionToken: string,
    conversationId: string,
    files: File[]
  ): Promise<PortalAttachment[]> {
    const client = requireClient();
    const uploaded: PortalAttachment[] = [];
    for (const file of files) {
      const { data: ticketPath, error: ticketError } = await client.rpc(
        'create_parent_upload_ticket',
        {
          p_session_token: sessionToken,
          p_conversation_id: conversationId,
          p_file_name: file.name,
        }
      );
      if (ticketError || !ticketPath) {
        throw ticketError ?? new Error('تعذر تجهيز تصريح رفع المرفق.');
      }

      const storagePath = String(ticketPath);
      const { error: uploadError } = await client.storage
        .from(PARENT_PORTAL_BUCKET)
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || 'application/octet-stream',
        });
      if (uploadError) throw uploadError;

      uploaded.push({
        id: crypto.randomUUID(),
        name: file.name,
        path: storagePath,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      });
    }
    return uploaded;
  },

  async sendParentMessage(
    sessionToken: string,
    conversationId: string,
    body: string,
    attachments: PortalAttachment[] = []
  ): Promise<ParentMessage> {
    const client = requireClient();
    const { data, error } = await client.rpc('send_parent_message', {
      p_session_token: sessionToken,
      p_conversation_id: conversationId,
      p_body: body,
      p_attachments: attachments,
    });
    if (error) throw error;
    return data as ParentMessage;
  },

  async markParentMessagesRead(sessionToken: string, conversationId: string): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('mark_parent_messages_read', {
      p_session_token: sessionToken,
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  },

  async markParentNotificationsRead(
    sessionToken: string,
    notificationId?: string
  ): Promise<void> {
    const client = requireClient();
    const { error } = await client.rpc('mark_parent_notifications_read', {
      p_session_token: sessionToken,
      p_notification_id: notificationId ?? null,
    });
    if (error) throw error;
  },

  async logoutParentSession(sessionToken: string): Promise<void> {
    if (!supabase || !sessionToken) return;
    await supabase.rpc('logout_parent_session', { p_session_token: sessionToken });
  },
};


