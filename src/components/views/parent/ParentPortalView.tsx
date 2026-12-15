import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  Copy,
  GraduationCap,
  Lock,
  LogOut,
  MessageCircle,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { usePlatform } from '../../../context/PlatformContext';
import { LogoMark } from '../../common/LogoMark';
import { Modal } from '../../common/Modal';
import { PortalAttachmentList } from '../../common/PortalAttachmentList';
import type { ParentRelation, ParentStudentCard } from '../../../types/platform';
import { formatDateArabic, formatDateTimeArabic } from '../../../utils/formatters';

type ParentTab = 'profile' | 'works' | 'chat' | 'notifications';

export const ParentPortalView: React.FC = () => {
  const {
    branding,
    parentSession,
    refreshParentPortal,
    linkAnotherStudentForParent,
    sendParentChatMessage,
    markParentChatRead,
    markParentNotificationRead,
    logoutParent,
    pushToast,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<ParentTab>('profile');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [workCategoryFilter, setWorkCategoryFilter] = useState<string>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [copiedAccessCode, setCopiedAccessCode] = useState(false);
  const [dismissNewBanner, setDismissNewBanner] = useState(false);

  // Chat composer state
  const [chatText, setChatText] = useState('');
  const [chatFiles, setChatFiles] = useState<File[]>([]);
  const [sendingChat, setSendingChat] = useState(false);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Link another daughter modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newLinkCode, setNewLinkCode] = useState('');
  const [newRelation, setNewRelation] = useState<ParentRelation>('الأم');
  const [linkingStudent, setLinkingStudent] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const students = parentSession?.students ?? [];
  const notifications = parentSession?.notifications ?? [];
  const unreadNotifsCount = parentSession?.unreadNotificationsCount ?? 0;

  const activeStudent: ParentStudentCard | null = useMemo(() => {
    if (students.length === 0) return null;
    return students.find((s) => s.studentId === selectedStudentId) ?? students[0];
  }, [students, selectedStudentId]);

  const filteredWorks = useMemo(() => {
    if (!activeStudent) return [];
    if (workCategoryFilter === 'all') return activeStudent.works;
    return activeStudent.works.filter((w) => w.category === workCategoryFilter);
  }, [activeStudent, workCategoryFilter]);

  useEffect(() => {
    if (
      activeTab === 'chat' &&
      activeStudent?.conversationId &&
      !activeStudent.portalPaused &&
      activeStudent.unreadMessagesCount > 0
    ) {
      void markParentChatRead(activeStudent.conversationId);
    }
  }, [
    activeTab,
    activeStudent?.conversationId,
    activeStudent?.portalPaused,
    activeStudent?.unreadMessagesCount,
    markParentChatRead,
  ]);

  useEffect(() => {
    if (activeTab === 'chat' && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, activeStudent?.messages.length]);

  if (!parentSession) return null;

  const handleCopyAccessCode = async () => {
    try {
      await navigator.clipboard.writeText(parentSession.parent.accessCode);
      setCopiedAccessCode(true);
      pushToast(`تم نسخ رمز الدخول الخاص بكِ: ${parentSession.parent.accessCode}`);
      window.setTimeout(() => setCopiedAccessCode(false), 2200);
    } catch {
      pushToast(`رمز الدخول الخاص بكِ: ${parentSession.parent.accessCode}`, 'info');
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshParentPortal(false);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudent?.conversationId || activeStudent.portalPaused) return;
    if (!chatText.trim() && chatFiles.length === 0) return;

    setSendingChat(true);
    try {
      await sendParentChatMessage(activeStudent.conversationId, chatText, chatFiles);
      setChatText('');
      setChatFiles([]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'تعذر إرسال الرسالة', 'warning');
    } finally {
      setSendingChat(false);
    }
  };

  const handleLinkAnotherStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);
    setLinkingStudent(true);
    try {
      await linkAnotherStudentForParent({
        studentName: newStudentName,
        linkCode: newLinkCode,
        relation: newRelation,
      });
      setLinkModalOpen(false);
      setNewStudentName('');
      setNewLinkCode('');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'تعذر ربط الطالبة');
    } finally {
      setLinkingStudent(false);
    }
  };

  const totalUnreadMessages = students.reduce((sum, s) => sum + (s.unreadMessagesCount || 0), 0);

  return (
    <div dir="rtl" className="min-h-screen bg-[#F7F5F0] text-[#454943] pb-24 sm:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#D9C9B5]/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <LogoMark size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-base sm:text-lg font-bold text-[#454943] truncate">
                  بوابة ولي الأمر
                </h1>
                <span className="hidden sm:inline-block text-xs text-[#666560]">
                  · {branding.platformName}
                </span>
              </div>
              <p className="text-xs text-[#666560] truncate">
                مرحباً، {parentSession.parent.fullName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyAccessCode()}
              title="رمز الدخول الخاص بك لتسجيل الدخول لاحقاً"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F7F5F0] border border-[#D9C9B5] text-xs font-medium text-[#454943] hover:bg-[#EFECE4]"
            >
              {copiedAccessCode ? <Check size={13} className="text-[#3F573C]" /> : <Copy size={13} />}
              <span className="font-mono-num font-bold" dir="ltr">
                {parentSession.parent.accessCode}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLinkError(null);
                setLinkModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#556952] text-white text-xs font-medium hover:bg-[#455742]"
            >
              <Plus size={14} />
              <span className="hidden xs:inline sm:inline">ربط ابنة أخرى</span>
            </button>

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              aria-label="تحديث"
              className="p-2 rounded-xl border border-[#D9C9B5] bg-[#F7F5F0] text-[#454943]"
            >
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
            </button>

            <button
              type="button"
              onClick={() => void logoutParent()}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#D9C9B5] bg-white text-xs font-medium text-[#7B4B43] hover:bg-[#D8BDB7]/20"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Newly Created Account Banner: Save PAR-XXXXXX code */}
        {parentSession.isNewlyCreated && !dismissNewBanner && (
          <div className="p-4 rounded-2xl bg-[#A8B9A5]/25 border border-[#556952]/50 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#3F573C] flex items-center gap-1.5">
                  <Sparkles size={16} />
                  <span>تم إنشاء حسابكِ بنجاح — احتفظي برمز الدخول الخاص بكِ</span>
                </p>
                <p className="text-xs text-[#3F573C] leading-relaxed">
                  للدخول الآمن في المرات القادمة دون الحاجة لرقم جوال أو بريد إلكتروني، استخدمي رمز الدخول التالي مع كلمة المرور التي اخترتِها:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDismissNewBanner(true)}
                className="p-1 text-[#3F573C]"
                aria-label="إغلاق التنبيه"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="px-3.5 py-1.5 rounded-xl bg-white border border-[#556952]/40 font-mono-num text-base font-bold text-[#3F573C] tracking-wider"
                dir="ltr"
              >
                {parentSession.parent.accessCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyAccessCode()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3F573C] text-white text-xs font-medium"
              >
                {copiedAccessCode ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedAccessCode ? 'تم النسخ' : 'نسخ رمز الدخول'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Daughter Switcher (Seamless switching when parent has 1+ daughters) */}
        {students.length > 0 && (
          <section className="bg-white border border-[#D9C9B5]/80 rounded-2xl p-3 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#666560]">
                {students.length > 1 ? `بناتي المرتبطات بالحساب (${students.length})` : 'ملف ابنتي'}
              </p>
              <button
                type="button"
                onClick={() => void handleCopyAccessCode()}
                className="sm:hidden inline-flex items-center gap-1 text-[11px] font-mono-num font-bold text-[#556952]"
                dir="ltr"
              >
                <Copy size={11} />
                <span>{parentSession.parent.accessCode}</span>
              </button>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {students.map((st) => {
                const isSelected = activeStudent?.studentId === st.studentId;
                return (
                  <button
                    key={st.studentId}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(st.studentId);
                      setWorkCategoryFilter('all');
                    }}
                    className={`shrink-0 px-3.5 py-2.5 rounded-xl border text-right transition-colors flex items-center gap-2.5 ${
                      isSelected
                        ? 'bg-[#556952] text-white border-[#556952]'
                        : 'bg-[#F7F5F0] text-[#454943] border-[#D9C9B5]/80 hover:bg-[#EFECE4]'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-[#A8B9A5]/30 text-[#3F573C]'
                      }`}
                    >
                      {st.studentName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold truncate max-w-[160px]">
                        {st.studentName}
                      </p>
                      <p
                        className={`text-[11px] truncate ${
                          isSelected ? 'text-white/80' : 'text-[#666560]'
                        }`}
                      >
                        {st.grade}
                        {st.classroom ? ` · ${st.classroom}` : ''}
                      </p>
                    </div>
                    {st.unreadMessagesCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#D8BDB7] text-[#454943] text-[10px] font-bold">
                        {st.unreadMessagesCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Desktop & iPad Tab Navigation */}
        <nav
          aria-label="أقسام بوابة ولي الأمر"
          className="hidden sm:grid grid-cols-4 gap-2 p-1.5 bg-white border border-[#D9C9B5]/80 rounded-2xl"
        >
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'profile' ? 'bg-[#454943] text-white' : 'text-[#666560] hover:bg-[#F7F5F0]'
            }`}
          >
            <GraduationCap size={16} />
            <span>ملف ابنتي</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('works')}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'works' ? 'bg-[#454943] text-white' : 'text-[#666560] hover:bg-[#F7F5F0]'
            }`}
          >
            <Award size={16} />
            <span>أعمال وإنجازات ابنتي</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'chat' ? 'bg-[#454943] text-white' : 'text-[#666560] hover:bg-[#F7F5F0]'
            }`}
          >
            <MessageCircle size={16} />
            <span>مراسلة المعلمة</span>
            {totalUnreadMessages > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#D8BDB7] text-[#454943] text-[10px] font-bold">
                {totalUnreadMessages}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'notifications'
                ? 'bg-[#454943] text-white'
                : 'text-[#666560] hover:bg-[#F7F5F0]'
            }`}
          >
            <Bell size={16} />
            <span>الإشعارات</span>
            {unreadNotifsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#D8BDB7] text-[#454943] text-[10px] font-bold">
                {unreadNotifsCount}
              </span>
            )}
          </button>
        </nav>

        {/* Paused Notice if current daughter's teacher turned OFF Parent Portal */}
        {activeStudent?.portalPaused && activeTab !== 'notifications' && (
          <div className="bg-white border border-[#D8BDB7] rounded-2xl p-6 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#D8BDB7]/30 text-[#8A5E56] flex items-center justify-center">
              <Lock size={22} />
            </div>
            <h2 className="font-display text-lg font-bold text-[#454943]">
              بوابة ولي الأمر متوقفة مؤقتاً من قِبل المعلمة
            </h2>
            <p className="text-xs sm:text-sm text-[#666560] max-w-md mx-auto leading-relaxed">
              قامت أ. {activeStudent.teacherName} بإيقاف استقبال الدخول مؤقتاً. جميع بيانات الطالبة ({activeStudent.studentName}) وأعمالها والمحادثات محفوظة بأمان ولن تُحذف، وسيعود الوصول فور إعادة التفعيل.
            </p>
          </div>
        )}

        {/* TAB 1: ملف ابنتي */}
        {activeTab === 'profile' && activeStudent && !activeStudent.portalPaused && (
          <section className="space-y-4">
            <div className="bg-white border border-[#D9C9B5]/80 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#A8B9A5]/30 text-[#3F573C] flex items-center justify-center font-display text-2xl font-bold shrink-0">
                    {activeStudent.studentName.charAt(0)}
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#454943]">
                      {activeStudent.studentName}
                    </h2>
                    <p className="text-sm text-[#666560]">
                      {activeStudent.grade}
                      {activeStudent.classroom ? ` · فصل ${activeStudent.classroom}` : ''}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#A8B9A5]/20 border border-[#A8B9A5]/50 text-xs font-semibold text-[#3F573C] self-start sm:self-center">
                  <UserCheck size={14} />
                  <span>صلة القرابة: {activeStudent.relation}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#D9C9B5]/50">
                <div className="p-3.5 rounded-xl bg-[#F7F5F0] space-y-1">
                  <p className="text-[11px] text-[#666560]">المعلمة المشرفة</p>
                  <p className="text-sm font-bold text-[#454943]">أ. {activeStudent.teacherName}</p>
                  <p className="text-xs text-[#666560]">
                    {activeStudent.teacherJobTitle}
                    {activeStudent.schoolName ? ` · ${activeStudent.schoolName}` : ''}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F7F5F0] space-y-1">
                  <p className="text-[11px] text-[#666560]">رمز ربط الطالبة الدائم</p>
                  <p className="font-mono-num text-sm font-bold text-[#3F573C]" dir="ltr">
                    {activeStudent.linkCode}
                  </p>
                  <p className="text-[11px] text-[#666560]">ثابت ودائم لربط الأسرة أو استعادة الوصول</p>
                </div>
              </div>

              {activeStudent.notes && (
                <div className="p-4 rounded-xl bg-[#A8B9A5]/15 border border-[#A8B9A5]/45 space-y-1">
                  <p className="text-xs font-semibold text-[#3F573C] flex items-center gap-1.5">
                    <BookOpen size={14} />
                    <span>ملاحظة المعلمة حول الطالبة</span>
                  </p>
                  <p className="text-sm text-[#454943] leading-relaxed">{activeStudent.notes}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('works')}
                  className="p-4 rounded-xl border border-[#D9C9B5]/80 bg-white hover:bg-[#F7F5F0] text-right space-y-1"
                >
                  <p className="text-xs text-[#666560]">الأعمال والإنجازات</p>
                  <p className="font-display text-xl font-bold text-[#556952] tabular-nums">
                    {activeStudent.works.length}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className="p-4 rounded-xl border border-[#D9C9B5]/80 bg-white hover:bg-[#F7F5F0] text-right space-y-1"
                >
                  <p className="text-xs text-[#666560]">رسائل غير مقروءة</p>
                  <p className="font-display text-xl font-bold text-[#8A5E56] tabular-nums">
                    {activeStudent.unreadMessagesCount}
                  </p>
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white border border-[#D9C9B5]/70 text-xs text-[#666560] flex items-center gap-2">
              <ShieldCheck size={15} className="text-[#556952] shrink-0" />
              <span>
                خصوصيتكِ محفوظة: يظهر لكِ ملف ابنتكِ وأعمالها ومحادثتكِ الخاصة مع المعلمة فقط.
              </span>
            </div>
          </section>
        )}

        {/* TAB 2: أعمال وإنجازات ابنتي */}
        {activeTab === 'works' && activeStudent && !activeStudent.portalPaused && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#D9C9B5]/80 rounded-2xl p-4">
              <h2 className="text-base font-bold text-[#454943]">
                أعمال وإنجازات {activeStudent.studentName}
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {['all', 'عمل مميز', 'إنجاز', 'شهادة شكر', 'مشاركة صفية', 'ملاحظة تربوية'].map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setWorkCategoryFilter(cat)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        workCategoryFilter === cat
                          ? 'bg-[#556952] text-white'
                          : 'bg-[#F7F5F0] text-[#666560] hover:bg-[#EFECE4]'
                      }`}
                    >
                      {cat === 'all' ? 'الكل' : cat}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredWorks.length === 0 ? (
              <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-10 text-center space-y-2">
                <Award size={26} className="mx-auto text-[#85847E]" />
                <p className="text-sm font-semibold text-[#454943]">
                  لا توجد أعمال أو إنجازات منشورة في هذا التصنيف حالياً
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredWorks.map((work) => (
                  <article
                    key={work.id}
                    className="bg-white border border-[#D9C9B5]/80 rounded-2xl p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#A8B9A5]/25 text-[#3F573C] text-xs font-semibold">
                        {work.category}
                      </span>
                      <span className="text-xs text-[#666560]">
                        {formatDateArabic(work.itemDate || work.createdAt)}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#454943]">{work.title}</h3>
                    {work.description && (
                      <p className="text-sm text-[#454943] leading-relaxed">{work.description}</p>
                    )}
                    <PortalAttachmentList attachments={work.attachments} />
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: مراسلة المعلمة */}
        {activeTab === 'chat' && activeStudent && !activeStudent.portalPaused && (
          <section className="bg-white border border-[#D9C9B5]/80 rounded-2xl overflow-hidden flex flex-col h-[70vh] min-h-[420px]">
            <div className="px-4 py-3.5 border-b border-[#D9C9B5]/60 bg-[#F7F5F0]/70 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#454943]">
                  محادثة خاصة مع أ. {activeStudent.teacherName}
                </h2>
                <p className="text-[11px] text-[#666560]">
                  بخصوص الطالبة: {activeStudent.studentName}
                </p>
              </div>
              <Lock size={15} className="text-[#556952] shrink-0" />
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F5F0]/50">
              {activeStudent.messages.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <MessageCircle size={26} className="mx-auto text-[#85847E]" />
                  <p className="text-xs sm:text-sm text-[#666560]">
                    هذه محادثتكِ الخاصة مع المعلمة. يمكنكِ إرسال رسالة أو استفسار أو صورة هنا.
                  </p>
                </div>
              ) : (
                activeStudent.messages.map((msg) => {
                  const isMine = msg.senderType === 'parent';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm space-y-1 ${
                          isMine
                            ? 'bg-[#556952] text-white rounded-tr-xs'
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
                            isMine ? 'text-white/75' : 'text-[#85847E]'
                          }`}
                        >
                          <span>{formatDateTimeArabic(msg.createdAt)}</span>
                          {isMine &&
                            (msg.isReadByTeacher ? (
                              <span className="inline-flex items-center gap-0.5 text-white">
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

            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-[#D9C9B5]/60 bg-white space-y-2"
            >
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
                  ref={chatInputRef}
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
                  onClick={() => chatInputRef.current?.click()}
                  aria-label="إرفاق ملف أو صورة"
                  className="p-2.5 rounded-xl bg-[#F7F5F0] border border-[#D9C9B5] text-[#454943] hover:bg-[#EFECE4] shrink-0"
                >
                  <Paperclip size={18} />
                </button>
                <textarea
                  rows={2}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="اكتبي رسالتكِ للمعلمة..."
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
          </section>
        )}

        {/* TAB 4: الإشعارات */}
        {activeTab === 'notifications' && (
          <section className="space-y-4">
            <div className="bg-white border border-[#D9C9B5]/80 rounded-2xl p-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#454943]">
                الإشعارات ({unreadNotifsCount} غير مقروءة)
              </h2>
              {unreadNotifsCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markParentNotificationRead()}
                  className="text-xs font-semibold text-[#556952] hover:underline"
                >
                  تحديد الكل كمقروء
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div className="bg-white border border-[#D9C9B5]/70 rounded-2xl p-10 text-center space-y-2">
                <Bell size={26} className="mx-auto text-[#85847E]" />
                <p className="text-sm font-semibold text-[#454943]">لا توجد إشعارات حالياً</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {notifications.map((notif) => (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => {
                      if (!notif.isRead) {
                        void markParentNotificationRead(notif.id);
                      }
                      if (notif.studentId) {
                        setSelectedStudentId(notif.studentId);
                      }
                      if (notif.kind === 'work') setActiveTab('works');
                      if (notif.kind === 'message' || notif.kind === 'note') setActiveTab('chat');
                    }}
                    className={`w-full text-right p-4 rounded-2xl border transition-colors space-y-1 ${
                      notif.isRead
                        ? 'bg-white border-[#D9C9B5]/70'
                        : 'bg-[#A8B9A5]/20 border-[#556952]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#454943]">{notif.title}</span>
                      <span className="text-[11px] text-[#666560] shrink-0">
                        {formatDateTimeArabic(notif.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#666560] leading-relaxed">
                      {notif.message}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Mobile Sticky Bottom Navigation */}
      <nav
        aria-label="تنقل الجوال"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#D9C9B5] grid grid-cols-4"
      >
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`py-2.5 flex flex-col items-center gap-1 text-[11px] font-medium ${
            activeTab === 'profile' ? 'text-[#3F573C] font-bold' : 'text-[#666560]'
          }`}
        >
          <GraduationCap size={18} />
          <span>ملف ابنتي</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('works')}
          className={`py-2.5 flex flex-col items-center gap-1 text-[11px] font-medium ${
            activeTab === 'works' ? 'text-[#3F573C] font-bold' : 'text-[#666560]'
          }`}
        >
          <Award size={18} />
          <span>الأعمال</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`py-2.5 flex flex-col items-center gap-1 text-[11px] font-medium relative ${
            activeTab === 'chat' ? 'text-[#3F573C] font-bold' : 'text-[#666560]'
          }`}
        >
          <MessageCircle size={18} />
          <span>المراسلة</span>
          {totalUnreadMessages > 0 && (
            <span className="absolute top-1.5 right-6 px-1.5 rounded-full bg-[#8A5E56] text-white text-[9px] font-bold">
              {totalUnreadMessages}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('notifications')}
          className={`py-2.5 flex flex-col items-center gap-1 text-[11px] font-medium relative ${
            activeTab === 'notifications' ? 'text-[#3F573C] font-bold' : 'text-[#666560]'
          }`}
        >
          <Bell size={18} />
          <span>الإشعارات</span>
          {unreadNotifsCount > 0 && (
            <span className="absolute top-1.5 right-6 px-1.5 rounded-full bg-[#8A5E56] text-white text-[9px] font-bold">
              {unreadNotifsCount}
            </span>
          )}
        </button>
      </nav>

      {/* Modal: Link Another Daughter */}
      {linkModalOpen && (
        <Modal
          isOpen={linkModalOpen}
          onClose={() => setLinkModalOpen(false)}
          title="ربط ابنة أخرى بحسابكِ"
          subtitle="يمكنكِ متابعة أكثر من ابنة والتنقل بين ملفاتهن من نفس الحساب"
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleLinkAnotherStudent} className="space-y-4">
            {linkError && (
              <div className="p-3 rounded-xl bg-[#D8BDB7]/30 border border-[#D8BDB7] text-xs text-[#7B4B43]">
                {linkError}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">اسم الطالبة</label>
              <input
                type="text"
                required
                value={newStudentName}
                onChange={(e) => setNewStudentName(e.target.value)}
                placeholder="الاسم كما هو مسجل لدى المعلمة"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">صلة القرابة</label>
              <select
                value={newRelation}
                onChange={(e) => setNewRelation(e.target.value as ParentRelation)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D9C9B5] rounded-xl"
              >
                <option value="الأم">الأم</option>
                <option value="الأب">الأب</option>
                <option value="أخرى">أخرى</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#454943] mb-1">
                رمز الربط الخاص بالطالبة
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={newLinkCode}
                onChange={(e) => setNewLinkCode(e.target.value.replace(/\s+/g, '').toUpperCase())}
                placeholder="STD-XXXXXX"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#D9C9B5] rounded-xl text-left uppercase"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="px-4 py-2 text-xs font-medium bg-[#F7F5F0] border border-[#D9C9B5] rounded-xl"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={linkingStudent}
                className="px-4 py-2 text-xs font-medium bg-[#556952] text-white rounded-xl hover:bg-[#455742] disabled:opacity-60"
              >
                {linkingStudent ? 'جاري الربط...' : 'ربط الطالبة'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
