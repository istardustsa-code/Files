import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCheck,
  Copy,
  Edit3,
  FilePlus2,
  FolderHeart,
  GraduationCap,
  ImagePlus,
  Lock,
  MessageCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { usePlatform } from '../../../context/PlatformContext';
import { Modal } from '../../common/Modal';
import { PortalAttachmentList } from '../../common/PortalAttachmentList';
import type {
  ParentConversation,
  StudentRecord,
  StudentWorkCategory,
} from '../../../types/platform';
import { formatDateArabic, formatDateTimeArabic } from '../../../utils/formatters';

const WORK_CATEGORIES: StudentWorkCategory[] = [
  'عمل مميز',
  'إنجاز',
  'شهادة شكر',
  'مشاركة صفية',
  'ملاحظة تربوية',
];

export const TeacherStudentsView: React.FC = () => {
  const {
    currentUser,
    parentPortalEnabled,
    toggleParentPortal,
    students,
    studentWorks,
    parentConversations,
    parentMessages,
    parentPortalLoading,
    loadTeacherParentPortalData,
    createStudent,
    updateStudent,
    deleteStudent,
    addStudentWork,
    deleteStudentWork,
    sendTeacherParentMessage,
    sendTeacherNoteToStudentParents,
    markTeacherMessagesRead,
    pushToast,
  } = usePlatform();

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add / Edit Student Modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentGrade, setStudentGrade] = useState('');
  const [studentClassroom, setStudentClassroom] = useState('');
  const [studentNotes, setStudentNotes] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);

  // Student Works Modal
  const [worksStudentId, setWorksStudentId] = useState<string | null>(null);
  const [workTitle, setWorkTitle] = useState('');
  const [workDesc, setWorkDesc] = useState('');
  const [workCategory, setWorkCategory] = useState<StudentWorkCategory>('عمل مميز');
  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [workFiles, setWorkFiles] = useState<File[]>([]);
  const [savingWork, setSavingWork] = useState(false);
  const workFilesInputRef = useRef<HTMLInputElement>(null);

  // Quick Note Modal
  const [noteStudent, setNoteStudent] = useState<StudentRecord | null>(null);
  const [noteTitle, setNoteTitle] = useState('ملاحظة تربوية');
  const [noteBody, setNoteBody] = useState('');
  const [sendingNote, setSendingNote] = useState(false);

  // Private Chat Modal
  const [chatStudentId, setChatStudentId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [chatFiles, setChatFiles] = useState<File[]>([]);
  const [sendingChat, setSendingChat] = useState(false);
  const chatFilesInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const uniqueGrades = useMemo(
    () => Array.from(new Set(students.map((s) => s.grade).filter(Boolean))),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (gradeFilter !== 'all' && s.grade !== gradeFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.grade.toLowerCase().includes(q) ||
        s.classroom.toLowerCase().includes(q) ||
        s.linkCode.toLowerCase().includes(q)
      );
    });
  }, [students, search, gradeFilter]);

  const totalLinkedParents = useMemo(
    () => students.reduce((acc, s) => acc + s.linkedParents.length, 0),
    [students]
  );

  const worksStudent = useMemo(
    () => students.find((s) => s.id === worksStudentId) ?? null,
    [students, worksStudentId]
  );

  const activeWorks = useMemo(
    () =>
      worksStudentId
        ? studentWorks.filter((w) => w.studentId === worksStudentId)
        : [],
    [studentWorks, worksStudentId]
  );

  const chatStudent = useMemo(
    () => students.find((s) => s.id === chatStudentId) ?? null,
    [students, chatStudentId]
  );

  const studentConversations = useMemo(
    () =>
      chatStudentId
        ? parentConversations.filter((c) => c.studentId === chatStudentId)
        : [],
    [parentConversations, chatStudentId]
  );

  const activeConversation: ParentConversation | null = useMemo(() => {
    if (studentConversations.length === 0) return null;
    return (
      studentConversations.find((c) => c.id === activeConversationId) ??
      studentConversations[0]
    );
  }, [studentConversations, activeConversationId]);

  const activeChatMessages = useMemo(
    () =>
      activeConversation
        ? parentMessages.filter((m) => m.conversationId === activeConversation.id)
        : [],
    [parentMessages, activeConversation]
  );

  useEffect(() => {
    if (activeConversation) {
      void markTeacherMessagesRead(activeConversation.id);
    }
  }, [activeConversation?.id, activeChatMessages.length, markTeacherMessagesRead]);

  useEffect(() => {
    if (chatStudentId && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatStudentId, activeChatMessages.length]);

  const openAddStudent = () => {
    setEditingStudent(null);
    setStudentName('');
    setStudentGrade('');
    setStudentClassroom('');
    setStudentNotes('');
    setStudentModalOpen(true);
  };

  const openEditStudent = (s: StudentRecord) => {
    setEditingStudent(s);
    setStudentName(s.fullName);
    setStudentGrade(s.grade);
    setStudentClassroom(s.classroom);
    setStudentNotes(s.notes);
    setStudentModalOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStudent(true);
    try {
      if (editingStudent) {
        await updateStudent(editingStudent.id, {
          fullName: studentName,
          grade: studentGrade,
          classroom: studentClassroom,
          notes: studentNotes,
        });
      } else {
        await createStudent({
          fullName: studentName,
          grade: studentGrade,
          classroom: studentClassroom,
          notes: studentNotes,
        });
      }
      setStudentModalOpen(false);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleCopyCode = async (student: StudentRecord) => {
    try {
      await navigator.clipboard.writeText(student.linkCode);
      setCopiedId(student.id);
      pushToast(`تم نسخ رمز الطالبة: ${student.linkCode}`);
      window.setTimeout(() => setCopiedId((prev) => (prev === student.id ? null : prev)), 2200);
    } catch {
      pushToast(`رمز الطالبة: ${student.linkCode}`, 'info');
    }
  };

  const handleShareInvite = async (student: StudentRecord) => {
    const inviteText = [
      `السلام عليكم ورحمة الله وبركاته،`,
      `أدعوكم للانضمام إلى «بوابة ولي الأمر» لمتابعة أعمال وإنجازات الطالبة (${student.fullName}) والتواصل المباشر مع أ. ${currentUser.fullName}.`,
      `• اسم الطالبة المسجل: ${student.fullName}`,
      `• الصف / الفصل: ${student.grade}${student.classroom ? ` — ${student.classroom}` : ''}`,
      `• رمز الربط الخاص والدائم: ${student.linkCode}`,
      `الدخول عبر صفحة المنصة ← تبويب «بوابة ولي الأمر» ← «تسجيل جديد» دون الحاجة لبريد إلكتروني أو رقم جوال.`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(inviteText);
      pushToast('تم نسخ رسالة الدعوة والرمز لمشاركتها مع ولي الأمر');
    } catch {
      pushToast(`رمز الربط الدائم: ${student.linkCode}`, 'info');
    }
  };

  const handleSaveWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!worksStudentId) return;
    setSavingWork(true);
    try {
      await addStudentWork({
        studentId: worksStudentId,
        title: workTitle,
        description: workDesc,
        category: workCategory,
        itemDate: workDate,
        files: workFiles,
      });
      setWorkTitle('');
      setWorkDesc('');
      setWorkFiles([]);
    } finally {
      setSavingWork(false);
    }
  };

  const handleSendNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteStudent) return;
    setSendingNote(true);
    try {
      await sendTeacherNoteToStudentParents(noteStudent.id, noteTitle, noteBody);
      setNoteBody('');
      setNoteStudent(null);
    } finally {
      setSendingNote(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation) return;
    if (!chatText.trim() && chatFiles.length === 0) return;
    setSendingChat(true);
    try {
      await sendTeacherParentMessage(activeConversation.id, chatText, chatFiles);
      setChatText('');
      setChatFiles([]);
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Per-Teacher Parent Portal Toggle */}
      <section className="bg-white border border-[#D9C9B5]/80 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#556952]">
              <ShieldCheck size={15} />
              <span>مساحة خاصة بكِ وبأولياء أمور طالباتك فقط</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#454943]">
              طالباتي وبوابة ولي الأمر
            </h2>
            <p className="text-xs sm:text-sm text-[#666560] leading-relaxed">
              أضيفي طالباتكِ وأنشئي لكل طالبة رمز ربط دائم وفريد لمشاركة أعمالهن وإنجازاتهن والتواصل الخاص مع أولياء الأمور.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void toggleParentPortal(!parentPortalEnabled)}
              className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                parentPortalEnabled
                  ? 'bg-[#A8B9A5]/25 border-[#556952]/50 text-[#3F573C] hover:bg-[#A8B9A5]/35'
                  : 'bg-[#D8BDB7]/25 border-[#D8BDB7] text-[#7B4B43] hover:bg-[#D8BDB7]/35'
              }`}
            >
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  parentPortalEnabled ? 'bg-[#556952] justify-start' : 'bg-[#85847E] justify-end'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
              </span>
              <span>
                {parentPortalEnabled
                  ? 'بوابة ولي الأمر: مفعّلة'
                  : 'بوابة ولي الأمر: متوقفة مؤقتاً'}
              </span>
            </button>

            <button
              type="button"
              onClick={openAddStudent}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#454943] text-white hover:bg-[#353833] text-xs sm:text-sm font-medium"
            >
              <Plus size={16} />
              <span>إضافة طالبة</span>
            </button>

            <button
              type="button"
              onClick={() => void loadTeacherParentPortalData(false)}
              disabled={parentPortalLoading}
              aria-label="تحديث بيانات الطالبات"
              className="p-2.5 rounded-xl border border-[#D9C9B5] bg-[#F7F5F0] text-[#454943] hover:bg-[#EFECE4] disabled:opacity-60"
            >
              <RefreshCw size={16} className={parentPortalLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {!parentPortalEnabled ? (
          <div className="p-3.5 rounded-xl bg-[#D8BDB7]/25 border border-[#D8BDB7] text-xs text-[#7B4B43] flex items-start gap-2.5 leading-relaxed">
            <Lock size={16} className="shrink-0 mt-0.5" />
            <div>
              <strong>البوابة متوقفة مؤقتاً من قِبلكِ:</strong> لا يمكن لأولياء الأمور الدخول أو إرسال رسائل جديدة الآن، مع{' '}
              <strong>الاحتفاظ الكامل بجميع بيانات الطالبات وأعمالهن وسجل المحادثات دون أي حذف</strong>، ويمكنكِ إعادة التفعيل في أي وقت.
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-[#F7F5F0] border border-[#D9C9B5]/60 text-xs text-[#666560] flex items-start gap-2">
            <Lock size={14} className="shrink-0 mt-0.5 text-[#556952]" />
            <span>
              <strong>خصوصية تامة:</strong> ملفاتكِ وشواهدكِ المهنية الخاصة لا تظهر لأي ولي أمر إطلاقاً، وكل ولي أمر يرى بيانات ابنته وأعمالها ومحادثته الخاصة فقط.
            </span>
          </div>
        )}
      </section>

      {/* Quick Stats */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#666560]">إجمالي الطالبات</p>
          <p className="font-display text-2xl font-bold text-[#454943] tabular-nums">
            {students.length}
          </p>
        </div>
        <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#666560]">حسابات أولياء الأمور المرتبطة</p>
          <p className="font-display text-2xl font-bold text-[#556952] tabular-nums">
            {totalLinkedParents}
          </p>
        </div>
        <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#666560]">الأعمال والإنجازات المشاركة</p>
          <p className="font-display text-2xl font-bold text-[#454943] tabular-nums">
            {studentWorks.length}
          </p>
        </div>
        <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-4 space-y-1">
          <p className="text-xs text-[#666560]">رسائل جديدة من أولياء الأمور</p>
          <p className="font-display text-2xl font-bold text-[#8A5E56] tabular-nums">
            {parentConversations.reduce((sum, c) => {
              const cnt = parentMessages.filter(
                (m) => m.conversationId === c.id && m.senderType === 'parent' && !m.isReadByTeacher
              ).length;
              return sum + cnt;
            }, 0)}
          </p>
        </div>
      </section>

      {/* Search & Grade Filter */}
      <section className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحثي باسم الطالبة، الصف، الفصل، أو رمز الربط..."
          className="flex-1 px-3.5 py-2 text-sm bg-[#F7F5F0]/60 border border-[#D9C9B5]/80 rounded-xl"
        />
        {uniqueGrades.length > 0 && (
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            aria-label="تصفية حسب الصف"
            className="sm:w-52 px-3.5 py-2 text-sm bg-[#F7F5F0]/60 border border-[#D9C9B5]/80 rounded-xl"
          >
            <option value="all">جميع الصفوف ({students.length})</option>
            {uniqueGrades.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        )}
      </section>

      {/* Students List */}
      {filteredStudents.length === 0 ? (
        <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F7F5F0] text-[#556952] flex items-center justify-center">
            <Users size={22} />
          </div>
          <p className="font-semibold text-[#454943]">
            {students.length === 0
              ? 'لم تضيفي أي طالبة بعد في قسم «طالباتي»'
              : 'لا توجد نتائج مطابقة للبحث'}
          </p>
          <p className="text-xs text-[#666560] max-w-md mx-auto">
            أضيفي اسم الطالبة والصف والفصل ليتم توليد رمز ربط خاص ودائم تشاركينه مع ولي أمرها.
          </p>
          {students.length === 0 && (
            <button
              type="button"
              onClick={openAddStudent}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#454943] text-white rounded-xl hover:bg-[#353833]"
            >
              <Plus size={15} />
              <span>إضافة أول طالبة الآن</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredStudents.map((student) => {
            const worksCount = studentWorks.filter((w) => w.studentId === student.id).length;
            const convs = parentConversations.filter((c) => c.studentId === student.id);
            const unreadCount = convs.reduce((sum, conv) => {
              return (
                sum +
                parentMessages.filter(
                  (m) =>
                    m.conversationId === conv.id &&
                    m.senderType === 'parent' &&
                    !m.isReadByTeacher
                ).length
              );
            }, 0);

            return (
              <article
                key={student.id}
                className="bg-white border border-[#D9C9B5]/80 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-[#A8B9A5]/25 text-[#3F573C] flex items-center justify-center font-display font-bold text-lg shrink-0">
                        {student.fullName.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[#454943] truncate">
                          {student.fullName}
                        </h3>
                        <p className="text-xs text-[#666560] flex items-center gap-1.5 mt-0.5">
                          <GraduationCap size={13} className="text-[#556952]" />
                          <span>
                            {student.grade}
                            {student.classroom ? ` · فصل ${student.classroom}` : ''}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditStudent(student)}
                        aria-label={`تعديل ${student.fullName}`}
                        className="p-2 rounded-lg text-[#666560] hover:bg-[#F7F5F0] hover:text-[#454943]"
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `هل تريدين حذف سجل الطالبة "${student.fullName}" وجميع أعمالها ومحادثاتها؟`
                            )
                          ) {
                            void deleteStudent(student.id);
                          }
                        }}
                        aria-label={`حذف ${student.fullName}`}
                        className="p-2 rounded-lg text-[#8A5E56] hover:bg-[#D8BDB7]/25"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {student.notes && (
                    <p className="text-xs text-[#666560] bg-[#F7F5F0]/70 px-3 py-2 rounded-xl leading-relaxed">
                      {student.notes}
                    </p>
                  )}

                  {/* Permanent Link Code Box */}
                  <div className="p-3 rounded-xl bg-[#F7F5F0] border border-[#D9C9B5]/80 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-[#666560]">
                        رمز الربط الخاص والدائم (لا تنتهي صلاحيته)
                      </p>
                      <p
                        className="font-mono-num text-base font-bold text-[#3F573C] tracking-wider mt-0.5"
                        dir="ltr"
                      >
                        {student.linkCode}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(student)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#D9C9B5] rounded-lg hover:bg-[#EFECE4]"
                      >
                        {copiedId === student.id ? (
                          <Check size={13} className="text-[#3F573C]" />
                        ) : (
                          <Copy size={13} />
                        )}
                        <span>{copiedId === student.id ? 'تم النسخ' : 'نسخ الرمز'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareInvite(student)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#556952] text-white rounded-lg hover:bg-[#455742]"
                      >
                        <Share2 size={13} />
                        <span>مشاركة الدعوة</span>
                      </button>
                    </div>
                  </div>

                  {/* Linked Parents (supports multiple parents per student) */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-[#666560]">
                      أولياء الأمور المرتبطون ({student.linkedParents.length})
                    </p>
                    {student.linkedParents.length === 0 ? (
                      <p className="text-xs text-[#85847E]">
                        لم يربط أي ولي أمر حسابه بهذه الطالبة بعد. شاركي الرمز أعلاه مع ولي الأمر.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {student.linkedParents.map((lp) => (
                          <span
                            key={lp.parentId}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#A8B9A5]/20 border border-[#A8B9A5]/50 text-xs text-[#3F573C]"
                          >
                            <UserCheck size={12} />
                            <span className="font-medium">{lp.parentName}</span>
                            <span className="text-[11px] opacity-80">({lp.relation})</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-[#D9C9B5]/50 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWorksStudentId(student.id);
                      setWorkTitle('');
                      setWorkDesc('');
                      setWorkFiles([]);
                    }}
                    className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#F7F5F0] border border-[#D9C9B5] text-[#454943] hover:bg-[#EFECE4] rounded-xl"
                  >
                    <Award size={14} className="text-[#556952]" />
                    <span>الأعمال والإنجازات ({worksCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setChatStudentId(student.id);
                      setActiveConversationId(convs[0]?.id ?? null);
                      setChatText('');
                      setChatFiles([]);
                    }}
                    className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#454943] text-white hover:bg-[#353833] rounded-xl relative"
                  >
                    <MessageCircle size={14} />
                    <span>مراسلة ولي الأمر</span>
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#D8BDB7] text-[#454943] text-[10px] font-bold tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNoteStudent(student);
                      setNoteTitle('ملاحظة تربوية');
                      setNoteBody('');
                    }}
                    disabled={student.linkedParents.length === 0}
                    title={
                      student.linkedParents.length === 0
                        ? 'يرتبط الزر بعد تسجيل ولي الأمر'
                        : 'إرسال ملاحظة سريعة'
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#D9C9B5] text-[#556952] hover:bg-[#F7F5F0] rounded-xl disabled:opacity-45"
                  >
                    <Sparkles size={14} />
                    <span>ملاحظة</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal 1: Add / Edit Student */}
      {studentModalOpen && (
        <Modal
          isOpen={studentModalOpen}
          onClose={() => setStudentModalOpen(false)}
          title={editingStudent ? 'تعديل بيانات الطالبة' : 'إضافة طالبة جديدة'}
          subtitle={
            editingStudent
              ? `رمز الربط الدائم (${editingStudent.linkCode}) يبقى ثابتاً لا يتغير`
              : 'سيُنشأ رمز ربط فريد ودائم تلقائياً لمشاركته مع ولي الأمر'
          }
          maxWidthClass="max-w-lg"
        >
          <form onSubmit={handleSaveStudent} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">
                اسم الطالبة الكامل
              </label>
              <input
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="مثال: جود خالد العتيبي"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#454943] mb-1">الصف</label>
                <input
                  type="text"
                  required
                  value={studentGrade}
                  onChange={(e) => setStudentGrade(e.target.value)}
                  placeholder="مثال: الصف الخامس"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D9C9B5] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#454943] mb-1">الفصل</label>
                <input
                  type="text"
                  value={studentClassroom}
                  onChange={(e) => setStudentClassroom(e.target.value)}
                  placeholder="مثال: أ أو 1"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D9C9B5] rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">
                ملاحظات تعريفية <span className="text-[#85847E] font-normal">(اختياري)</span>
              </label>
              <textarea
                rows={2}
                value={studentNotes}
                onChange={(e) => setStudentNotes(e.target.value)}
                placeholder="ملخص موجز أو ملاحظة عامة تظهر في ملف الطالبة..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="px-4 py-2 text-xs font-medium bg-[#F7F5F0] border border-[#D9C9B5] rounded-xl"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingStudent}
                className="px-5 py-2 text-xs font-medium bg-[#454943] text-white rounded-xl hover:bg-[#353833] disabled:opacity-60"
              >
                {savingStudent
                  ? 'جاري الحفظ...'
                  : editingStudent
                    ? 'حفظ التعديلات'
                    : 'إضافة وتوليد الرمز'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal 2: Student Works & Achievements */}
      {worksStudent && (
        <Modal
          isOpen={Boolean(worksStudent)}
          onClose={() => setWorksStudentId(null)}
          title={`أعمال وإنجازات: ${worksStudent.fullName}`}
          subtitle={`${worksStudent.grade}${worksStudent.classroom ? ` · فصل ${worksStudent.classroom}` : ''} — تصل إشعارات تلقائية لأولياء الأمور عند الإضافة`}
          maxWidthClass="max-w-2xl"
        >
          <div className="space-y-6">
            <form
              onSubmit={handleSaveWork}
              className="p-4 rounded-2xl bg-[#F7F5F0] border border-[#D9C9B5]/80 space-y-3"
            >
              <p className="text-sm font-semibold text-[#454943] flex items-center gap-2">
                <FolderHeart size={16} className="text-[#556952]" />
                <span>مشاركة عمل أو إنجاز جديد للطالبة</span>
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={workTitle}
                  onChange={(e) => setWorkTitle(e.target.value)}
                  placeholder="عنوان العمل أو الإنجاز"
                  className="px-3 py-2 text-sm bg-white border border-[#D9C9B5] rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={workCategory}
                    onChange={(e) => setWorkCategory(e.target.value as StudentWorkCategory)}
                    aria-label="تصنيف العمل"
                    className="px-2.5 py-2 text-xs sm:text-sm bg-white border border-[#D9C9B5] rounded-xl"
                  >
                    {WORK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="px-2.5 py-2 text-xs sm:text-sm bg-white border border-[#D9C9B5] rounded-xl"
                  />
                </div>
              </div>

              <textarea
                rows={2}
                value={workDesc}
                onChange={(e) => setWorkDesc(e.target.value)}
                placeholder="وصف العمل أو عبارات التشجيع والتعزيز..."
                className="w-full px-3 py-2 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <input
                    ref={workFilesInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.ppt,.pptx"
                    className="hidden"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []);
                      if (picked.length > 0) {
                        setWorkFiles((prev) => [...prev, ...picked]);
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => workFilesInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D9C9B5] rounded-xl hover:bg-[#EFECE4]"
                  >
                    <ImagePlus size={14} className="text-[#556952]" />
                    <span>إرفاق صور أو ملفات ({workFiles.length})</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={savingWork}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#556952] text-white rounded-xl hover:bg-[#455742] disabled:opacity-60"
                >
                  <FilePlus2 size={14} />
                  <span>{savingWork ? 'جاري النشر...' : 'حفظ ومشاركة مع ولي الأمر'}</span>
                </button>
              </div>

              {workFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {workFiles.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#D9C9B5] text-[11px]"
                    >
                      <span className="truncate max-w-[140px]">{f.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setWorkFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-[#8A5E56]"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </form>

            {/* Existing Works */}
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-[#454943]">
                الأعمال المنشورة ({activeWorks.length})
              </h4>
              {activeWorks.length === 0 ? (
                <p className="text-xs text-[#666560] py-4 text-center">
                  لا توجد أعمال أو إنجازات مضافة لهذه الطالبة بعد.
                </p>
              ) : (
                activeWorks.map((work) => (
                  <div
                    key={work.id}
                    className="p-4 rounded-xl border border-[#D9C9B5]/80 bg-white space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-block px-2 py-0.5 rounded-md bg-[#A8B9A5]/25 text-[#3F573C] text-[11px] font-medium mb-1">
                          {work.category}
                        </span>
                        <h5 className="text-sm font-bold text-[#454943]">{work.title}</h5>
                        <p className="text-[11px] text-[#666560]">
                          {formatDateArabic(work.itemDate || work.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteStudentWork(work)}
                        className="p-1.5 rounded-lg text-[#8A5E56] hover:bg-[#D8BDB7]/25"
                        aria-label={`حذف ${work.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {work.description && (
                      <p className="text-xs text-[#454943] leading-relaxed">{work.description}</p>
                    )}
                    <PortalAttachmentList attachments={work.attachments} />
                  </div>
                ))
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Modal 3: Send Quick Note to Student Parents */}
      {noteStudent && (
        <Modal
          isOpen={Boolean(noteStudent)}
          onClose={() => setNoteStudent(null)}
          title={`إرسال ملاحظة لأولياء أمور: ${noteStudent.fullName}`}
          subtitle="ستصل الملاحظة مباشرة في المحادثة الخاصة وضمن الإشعارات"
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleSendNote} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">
                عنوان الملاحظة
              </label>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">
                نص الملاحظة أو الرسالة
              </label>
              <textarea
                rows={4}
                required
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="اكتبي ملاحظتكِ أو رسالتكِ التربوية لولي الأمر..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteStudent(null)}
                className="px-4 py-2 text-xs font-medium bg-[#F7F5F0] border border-[#D9C9B5] rounded-xl"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={sendingNote}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#556952] text-white rounded-xl hover:bg-[#455742] disabled:opacity-60"
              >
                <Send size={14} />
                <span>{sendingNote ? 'جاري الإرسال...' : 'إرسال الملاحظة'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal 4: Private Teacher <-> Parent Chat */}
      {chatStudent && (
        <Modal
          isOpen={Boolean(chatStudent)}
          onClose={() => {
            setChatStudentId(null);
            setActiveConversationId(null);
          }}
          title={`المراسلة الخاصة — ${chatStudent.fullName}`}
          subtitle="محادثة خاصة ومؤمّنة بينكِ وبين ولي أمر الطالبة"
          maxWidthClass="max-w-2xl"
        >
          {studentConversations.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F7F5F0] text-[#556952] flex items-center justify-center">
                <MessageCircle size={22} />
              </div>
              <p className="font-semibold text-sm text-[#454943]">
                لا يوجد ولي أمر مرتبط بهذه الطالبة بعد
              </p>
              <p className="text-xs text-[#666560] max-w-md mx-auto leading-relaxed">
                بمجرد تسجيل ولي الأمر في «بوابة ولي الأمر» باستخدام اسم الطالبة ورمز الربط الدائم (
                <span className="font-mono-num font-semibold" dir="ltr">
                  {chatStudent.linkCode}
                </span>
                )، ستفتح المحادثة الخاصة تلقائياً هنا.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Switch between multiple parents linked to same student */}
              {studentConversations.length > 1 && (
                <div className="flex flex-wrap gap-2 pb-2 border-b border-[#D9C9B5]/60">
                  {studentConversations.map((conv) => {
                    const isSelected = activeConversation?.id === conv.id;
                    const unread = parentMessages.filter(
                      (m) =>
                        m.conversationId === conv.id &&
                        m.senderType === 'parent' &&
                        !m.isReadByTeacher
                    ).length;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => setActiveConversationId(conv.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-[#556952] text-white border-[#556952]'
                            : 'bg-[#F7F5F0] text-[#454943] border-[#D9C9B5]'
                        }`}
                      >
                        <span>
                          {conv.parentName} ({conv.relation})
                        </span>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#D8BDB7] text-[#454943] text-[10px] font-bold">
                            {unread}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Messages Thread */}
              <div className="h-80 overflow-y-auto bg-[#F7F5F0]/70 border border-[#D9C9B5]/70 rounded-2xl p-4 space-y-3">
                {activeChatMessages.length === 0 ? (
                  <p className="text-xs text-[#666560] text-center py-12">
                    ابدئي المحادثة الخاصة مع {activeConversation?.parentName}.
                  </p>
                ) : (
                  activeChatMessages.map((msg) => {
                    const isMine = msg.senderType === 'teacher';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-1 ${
                            isMine
                              ? 'bg-[#454943] text-white rounded-tr-xs'
                              : 'bg-white border border-[#D9C9B5]/80 text-[#454943] rounded-tl-xs'
                          }`}
                        >
                          <p
                            className={`text-[11px] font-semibold ${
                              isMine ? 'text-white/80' : 'text-[#556952]'
                            }`}
                          >
                            {msg.senderName}
                          </p>
                          {msg.body && (
                            <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                          )}
                          <PortalAttachmentList
                            attachments={msg.attachments}
                            compact
                            tone={isMine ? 'dark' : 'light'}
                          />
                          <div
                            className={`flex items-center justify-end gap-1.5 text-[10px] pt-0.5 ${
                              isMine ? 'text-white/70' : 'text-[#85847E]'
                            }`}
                          >
                            <span>{formatDateTimeArabic(msg.createdAt)}</span>
                            {isMine &&
                              (msg.isReadByParent ? (
                                <span className="inline-flex items-center gap-0.5 text-[#A8B9A5]">
                                  <CheckCheck size={12} />
                                  <span>تمت القراءة</span>
                                </span>
                              ) : (
                                <Check size={12} />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Composer */}
              <form onSubmit={handleSendChat} className="space-y-2">
                {chatFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {chatFiles.map((f, idx) => (
                      <span
                        key={`${f.name}-${idx}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7F5F0] border border-[#D9C9B5] text-[11px]"
                      >
                        <span className="truncate max-w-[140px]">{f.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setChatFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-[#8A5E56]"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <input
                    ref={chatFilesInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
                    className="hidden"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []);
                      if (picked.length > 0) setChatFiles((prev) => [...prev, ...picked]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => chatFilesInputRef.current?.click()}
                    aria-label="إرفاق صورة أو ملف"
                    className="p-2.5 rounded-xl bg-[#F7F5F0] border border-[#D9C9B5] text-[#454943] hover:bg-[#EFECE4] shrink-0"
                  >
                    <Paperclip size={18} />
                  </button>
                  <textarea
                    rows={2}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="اكتبي رسالتكِ لولي الأمر..."
                    className="flex-1 px-3.5 py-2 text-sm bg-white border border-[#D9C9B5] rounded-xl resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingChat}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-[#556952] text-white rounded-xl hover:bg-[#455742] disabled:opacity-60 shrink-0"
                  >
                    <Send size={15} />
                    <span>{sendingChat ? 'إرسال...' : 'إرسال'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
};
