import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { DashboardTabSkeleton } from '../../components/ui/DesignPrimitives';
import { formatDateVN } from '../../utils/dateFormat';
import {
  CheckSquare,
  Square,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Plus,
  AlertCircle,
  FolderKanban,
  ShieldAlert,
  ChevronRight,
  X,
  ListTodo,
  Check,
  CalendarCheck,
  Paperclip,
  ExternalLink,
  Upload
} from 'lucide-react';

interface TaskChecklistItem {
  id: number;
  taskId: number;
  stepOrder: number;
  itemTitle: string;
  isCompleted: boolean;
}

interface EssTask {
  id: number;
  taskType: string;
  projectId?: number;
  projectName?: string;
  projectCode?: string;
  title: string;
  description?: string;
  dueDate: string;
  priority: string;
  status: string;
  blockerReason?: string;
  progressPercent: number;
  requireAttachment: boolean;
  attachmentType?: 'FILE' | 'LINK' | null;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  isBackup: boolean;
  checklists: TaskChecklistItem[];
  totalChecklists: number;
  completedChecklists: number;
  isOverdue: boolean;
  isToday: boolean;
  isUpcoming: boolean;
}

interface EssTasksData {
  date: string;
  stats: {
    totalActive: number;
    completedToday: number;
    blockedCount: number;
    overdueCount: number;
  };
  overdue: EssTask[];
  today: EssTask[];
  upcoming: EssTask[];
}

export const EssMyTodayTasksView: React.FC = () => {
  const toast = useToast();
  const [data, setData] = useState<EssTasksData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Quick Todo form
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [addingTodo, setAddingTodo] = useState(false);
  const quickInputRef = useRef<HTMLInputElement>(null);

  // Filter state for tasks view
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'OVERDUE' | 'BLOCKED' | 'DONE'>('ACTIVE');

  // Blocker Modal state
  const [blockingTask, setBlockingTask] = useState<EssTask | null>(null);
  const [blockerReasonInput, setBlockerReasonInput] = useState('');
  const [submittingBlocker, setSubmittingBlocker] = useState(false);
  const [attachmentDrafts, setAttachmentDrafts] = useState<Record<number, {
    mode: 'FILE' | 'LINK';
    file: File | null;
    link: string;
  }>>({});
  const [savingAttachmentTaskId, setSavingAttachmentTaskId] = useState<number | null>(null);

  // Expanded accordion state (collapsed by default so 8-10 daily tasks stay compact)
  const [expandedTasks, setExpandedTasks] = useState<Record<number, boolean>>({});

  const fetchMyTasks = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await api.get<EssTasksData>('/hrm/ess/my-today-tasks');
      setData(res.data);
    } catch {
      toast.error('Không thể tải danh sách công việc.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMyTasks();
  }, []);

  const focusQuickAdd = () => {
    if (quickInputRef.current) {
      quickInputRef.current.focus();
      quickInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Quick add todo
  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTodoTitle.trim()) return;

    setAddingTodo(true);
    try {
      await api.post('/hrm/ess/quick-todo', { title: newTodoTitle.trim() });
      setNewTodoTitle('');
      toast.success('Đã thêm đầu việc vào danh sách hôm nay!');
      fetchMyTasks(true);
    } catch {
      toast.error('Lỗi khi thêm việc.');
    } finally {
      setAddingTodo(false);
    }
  };

  // Toggle checklist item
  const handleToggleChecklist = async (taskId: number, checklistId: number) => {
    try {
      await api.put(`/hrm/ess/tasks/${taskId}/toggle-checklist/${checklistId}`, {});
      fetchMyTasks(true);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Lỗi cập nhật checklist.');
    }
  };

  const hasTaskAttachment = (task: EssTask) =>
    task.attachmentType === 'FILE'
      ? !!task.attachmentName
      : task.attachmentType === 'LINK' && !!task.attachmentUrl;

  const updateAttachmentDraft = (
    task: EssTask,
    patch: Partial<{ mode: 'FILE' | 'LINK'; file: File | null; link: string }>
  ) => {
    setAttachmentDrafts(prev => ({
      ...prev,
      [task.id]: {
        mode: prev[task.id]?.mode || (task.attachmentType === 'LINK' ? 'LINK' : 'FILE'),
        file: prev[task.id]?.file || null,
        link: prev[task.id]?.link ?? task.attachmentUrl ?? '',
        ...patch
      }
    }));
  };

  const handleDownloadTaskAttachment = async (task: EssTask) => {
    try {
      const response = await api.get(`/hrm/tasks/${task.id}/attachment/file`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const downloadLink = document.createElement('a');
      downloadLink.href = url;
      downloadLink.download = task.attachmentName || `task-${task.id}-attachment`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      window.URL.revokeObjectURL(url);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải file đính kèm.');
    }
  };

  const handleSaveTaskAttachment = async (task: EssTask) => {
    const draft = attachmentDrafts[task.id] || {
      mode: task.attachmentType === 'LINK' ? 'LINK' as const : 'FILE' as const,
      file: null,
      link: task.attachmentUrl || ''
    };
    if (draft.mode === 'FILE' && !draft.file) {
      toast.error('Vui lòng chọn file đính kèm.');
      return;
    }
    if (draft.file && draft.file.size > 20 * 1024 * 1024) {
      toast.error('File đính kèm không được vượt quá 20 MB.');
      return;
    }
    if (draft.mode === 'LINK') {
      let driveUrl: URL | null = null;
      try {
        driveUrl = new URL(draft.link.trim());
      } catch {
        driveUrl = null;
      }
      if (!driveUrl || driveUrl.protocol !== 'https:' ||
        !['drive.google.com', 'docs.google.com'].includes(driveUrl.hostname.toLowerCase())) {
        toast.error('Vui lòng nhập liên kết Google Drive hoặc Google Docs hợp lệ.');
        return;
      }
    }

    const formData = new FormData();
    if (draft.mode === 'FILE' && draft.file) formData.append('file', draft.file);
    else formData.append('link', draft.link.trim());

    setSavingAttachmentTaskId(task.id);
    try {
      await api.put(`/hrm/tasks/${task.id}/attachment`, formData);
      toast.success('Đã cập nhật file đính kèm.');
      setAttachmentDrafts(prev => ({
        ...prev,
        [task.id]: { mode: draft.mode, file: null, link: draft.link }
      }));
      fetchMyTasks(true);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể cập nhật file đính kèm.');
    } finally {
      setSavingAttachmentTaskId(null);
    }
  };

  // Mark task done
  const handleMarkDone = async (task: EssTask) => {
    if (task.requireAttachment && !hasTaskAttachment(task)) {
      toast.error('Công việc này yêu cầu file hoặc liên kết Google Drive trước khi hoàn thành.');
      return;
    }
    try {
      await api.put(`/hrm/ess/tasks/${task.id}/mark-done`, {});
      toast.success('Đã hoàn thành công việc!');
      fetchMyTasks(true);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Lỗi cập nhật hoàn thành.');
    }
  };

  // Open Blocker Modal
  const openBlockerModal = (task: EssTask) => {
    setBlockingTask(task);
    setBlockerReasonInput(task.blockerReason || '');
  };

  // Close Blocker Modal
  const closeBlockerModal = () => {
    setBlockingTask(null);
    setBlockerReasonInput('');
  };

  // Submit Blocker Report
  const handleReportBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingTask || !blockerReasonInput.trim()) return;

    setSubmittingBlocker(true);
    try {
      await api.put(`/hrm/ess/tasks/${blockingTask.id}/report-blocker`, {
        blockerReason: blockerReasonInput.trim()
      });
      toast.warning('Đã báo vướng mắc cho Quản lý / Điều phối.');
      closeBlockerModal();
      fetchMyTasks(true);
    } catch {
      toast.error('Lỗi khi báo vướng mắc.');
    } finally {
      setSubmittingBlocker(false);
    }
  };

  const setTaskExpanded = (taskId: number, open: boolean) => {
    setExpandedTasks(prev => (prev[taskId] === open ? prev : { ...prev, [taskId]: open }));
  };

  const getPriorityMeta = (priority: string) => {
    switch (priority) {
      case 'URGENT':
        return { label: 'Khẩn cấp', cls: 'bg-red-600 text-white shadow-2xs' };
      case 'HIGH':
        return { label: 'Cao', cls: 'bg-rose-50 text-rose-700 border border-rose-200' };
      case 'MEDIUM':
        return { label: 'Trung bình', cls: 'bg-amber-50 text-amber-800 border border-amber-200' };
      default:
        return { label: 'Thấp', cls: 'bg-slate-100 text-slate-600' };
    }
  };

  // Aggregate all tasks for filtering
  const allTasksList: EssTask[] = [
    ...(data?.overdue || []),
    ...(data?.today || []),
    ...(data?.upcoming || [])
  ];

  // Remove duplicates by ID if any
  const uniqueTasks = Array.from(new Map(allTasksList.map(t => [t.id, t])).values());

  const getFilteredTasks = () => {
    switch (activeTab) {
      case 'ACTIVE':
        return uniqueTasks.filter(t => t.status !== 'DONE');
      case 'OVERDUE':
        return uniqueTasks.filter(t => t.isOverdue && t.status !== 'DONE');
      case 'BLOCKED':
        return uniqueTasks.filter(t => t.status === 'BLOCKED');
      case 'DONE':
        return uniqueTasks.filter(t => t.status === 'DONE');
      default:
        return uniqueTasks;
    }
  };

  // Render compact accordion task row (1-2 lines collapsed; click to expand attachments & SOP)
  const renderTaskCard = (task: EssTask) => {
    const isExpanded = expandedTasks[task.id] === true;
    const isDone = task.status === 'DONE';
    const isBlocked = task.status === 'BLOCKED';
    const missingRequiredAttachment = task.requireAttachment && !hasTaskAttachment(task);
    const priorityMeta = getPriorityMeta(task.priority);

    const getProgressBarColor = () => {
      if (isDone || task.progressPercent === 100) return 'bg-emerald-500';
      if (isBlocked) return 'bg-red-500';
      return 'bg-[#0056B3]';
    };

    return (
      <details
        key={task.id}
        open={isExpanded}
        onToggle={(e) => setTaskExpanded(task.id, (e.currentTarget as HTMLDetailsElement).open)}
        className={`sb-task-accordion bg-white rounded-xl border transition-all duration-150 shadow-2xs hover:shadow-sm ${
          isDone
            ? 'border-slate-200 bg-slate-50/70 opacity-85'
            : isBlocked
            ? 'border-red-300 bg-red-50/20 border-l-4 border-l-red-500'
            : task.isOverdue
            ? 'border-amber-300 bg-amber-50/15 border-l-4 border-l-amber-500'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        {/* COMPACT 1-2 LINE HEADER: Chevron • Checkbox • Mã DA • Tên việc • Hạn chót • Thanh tiến độ • Badge Vướng mắc */}
        <summary className="px-3.5 py-2.5 select-none">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {/* Disclosure chevron placed directly before label for quick vertical scanning */}
            <ChevronRight className="sb-task-chevron w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />

            {/* Quick completion checkbox */}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleMarkDone(task);
              }}
              disabled={isDone || missingRequiredAttachment}
              title={
                isDone
                  ? 'Đã hoàn thành 100%'
                  : missingRequiredAttachment
                  ? 'Mở rộng để đính kèm minh chứng trước khi hoàn thành'
                  : 'Bấm để đánh dấu hoàn thành 100%'
              }
              className="shrink-0 transition transform active:scale-90 focus:outline-none disabled:cursor-default"
            >
              {isDone ? (
                <div className="w-5 h-5 rounded-md bg-emerald-600 text-white flex items-center justify-center">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </div>
              ) : (
                <div className="w-5 h-5 rounded-md border-2 border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/60 transition-all flex items-center justify-center text-transparent hover:text-emerald-500">
                  <Check className="w-3 h-3 stroke-[2.5]" />
                </div>
              )}
            </button>

            {/* Mã DA + Tên việc */}
            <div className="flex-1 min-w-[200px] flex flex-wrap items-center gap-x-2 gap-y-1">
              {task.projectName && (
                <span className="inline-flex items-center gap-1 bg-blue-50 text-[#0056B3] border border-blue-200 px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0">
                  <FolderKanban className="w-3 h-3 text-[#0056B3]" />
                  {task.projectCode || task.projectName}
                </span>
              )}
              <span
                className={`text-[13px] font-bold leading-snug line-clamp-1 ${
                  isDone ? 'line-through text-slate-400' : 'text-slate-900'
                }`}
                title={task.title}
              >
                {task.title}
              </span>
              {task.priority === 'URGENT' && !isDone && (
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase shrink-0 ${priorityMeta.cls}`}>
                  {priorityMeta.label}
                </span>
              )}
            </div>

            {/* Right compact metadata: Due Date • Progress Bar • Status/Blocker Badges */}
            <div className="flex flex-wrap items-center gap-2 ml-auto shrink-0">
              {/* Due Date (DD/MM/YYYY) */}
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold whitespace-nowrap ${
                  task.isOverdue && !isDone ? 'text-red-600' : 'text-slate-500'
                }`}
                title="Hạn chót hoàn thành"
              >
                <Calendar className="w-3 h-3 shrink-0" />
                {formatDateVN(task.dueDate, 'Không hạn')}
              </span>

              {/* Compact inline Progress bar */}
              <div
                className="flex items-center gap-1.5 min-w-[92px]"
                title={
                  task.totalChecklists > 0
                    ? `Hoàn thành ${task.completedChecklists}/${task.totalChecklists} bước (${task.progressPercent}%)`
                    : `Tiến độ ${task.progressPercent}%`
                }
              >
                <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getProgressBarColor()}`}
                    style={{ width: `${task.progressPercent}%` }}
                  />
                </div>
                <span
                  className={`text-[11px] font-extrabold tabular-nums ${
                    isDone || task.progressPercent === 100
                      ? 'text-emerald-600'
                      : isBlocked
                      ? 'text-red-600'
                      : 'text-slate-700'
                  }`}
                >
                  {task.progressPercent}%
                </span>
              </div>

              {/* Blocker / Overdue / Attachment / Done Badges */}
              {isBlocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-red-100 text-red-700 border border-red-200 whitespace-nowrap">
                  <AlertTriangle className="w-3 h-3" /> Vướng mắc (Blocker)
                </span>
              )}
              {task.isOverdue && !isDone && !isBlocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
                  <AlertCircle className="w-3 h-3" /> Quá hạn
                </span>
              )}
              {missingRequiredAttachment && !isDone && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap"
                  title="Bấm mở rộng để đính kèm minh chứng"
                >
                  <Paperclip className="w-3 h-3" /> Thiếu minh chứng
                </span>
              )}
              {isDone && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                  <CheckCircle2 className="w-3 h-3" /> Đã xong
                </span>
              )}
            </div>
          </div>
        </summary>

        {/* EXPANDED BODY: Description • Badges • Blocker Callout • Attachments • SOP Checklist • Actions */}
        <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3 bg-slate-50/30">
          {/* Secondary badges & Description */}
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
            <span className={`px-2 py-0.5 rounded-md uppercase tracking-wider font-extrabold ${priorityMeta.cls}`}>
              Ưu tiên: {priorityMeta.label}
            </span>
            {task.taskType === 'SOP' && (
              <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-bold">
                Quy trình chuẩn (SOP)
              </span>
            )}
            {task.isBackup && (
              <span className="bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-md font-bold">
                Làm thay (Dự phòng)
              </span>
            )}
            {task.totalChecklists > 0 && (
              <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-bold">
                Bước SOP: {task.completedChecklists}/{task.totalChecklists}
              </span>
            )}
          </div>

          {task.description && (
            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
              {task.description}
            </p>
          )}

          {/* Blocker Alert Callout if BLOCKED */}
          {isBlocked && task.blockerReason && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="block text-[11px] font-black text-red-700 uppercase tracking-wide">
                  Đang gặp vướng mắc (Blocker):
                </strong>
                <p className="mt-0.5 font-medium leading-relaxed">{task.blockerReason}</p>
              </div>
            </div>
          )}

          {/* Minh chứng đính kèm */}
          <section className={`rounded-xl border p-3 ${missingRequiredAttachment ? 'border-amber-300 bg-amber-50/70' : 'border-slate-200 bg-white'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Paperclip className="h-3.5 w-3.5 text-slate-500" />
                Minh chứng đính kèm
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${task.requireAttachment ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                  {task.requireAttachment ? 'Bắt buộc' : 'Không bắt buộc'}
                </span>
              </div>
              {task.attachmentType === 'FILE' && task.attachmentName && (
                <button type="button" onClick={() => handleDownloadTaskAttachment(task)} className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-900">
                  <ExternalLink className="h-3.5 w-3.5" /> {task.attachmentName}
                </button>
              )}
              {task.attachmentType === 'LINK' && task.attachmentUrl && (
                <a href={task.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-[11px] font-bold text-blue-700 hover:text-blue-900">
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" /> Mở liên kết
                </a>
              )}
            </div>
            {missingRequiredAttachment && (
              <p className="mt-1.5 text-[11px] font-semibold text-amber-800">
                Cần đính kèm tệp hoặc liên kết Google Drive/Docs để hoàn tất công việc.
              </p>
            )}
            {!isDone && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  {(['FILE', 'LINK'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateAttachmentDraft(task, { mode })}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                        (attachmentDrafts[task.id]?.mode || (task.attachmentType === 'LINK' ? 'LINK' : 'FILE')) === mode
                          ? 'bg-white text-blue-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {mode === 'FILE' ? 'Tải tệp' : 'Liên kết Drive'}
                    </button>
                  ))}
                </div>
                <div className="flex-1 min-w-[200px]">
                  {(attachmentDrafts[task.id]?.mode || (task.attachmentType === 'LINK' ? 'LINK' : 'FILE')) === 'FILE' ? (
                    <input
                      type="file"
                      onChange={event => updateAttachmentDraft(task, { file: event.target.files?.[0] || null })}
                      className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border file:border-slate-200 file:bg-white file:px-2.5 file:py-1 file:text-[11px] file:font-bold file:text-slate-700"
                    />
                  ) : (
                    <input
                      type="url"
                      value={attachmentDrafts[task.id]?.link ?? task.attachmentUrl ?? ''}
                      onChange={event => updateAttachmentDraft(task, { link: event.target.value })}
                      placeholder="https://drive.google.com/..."
                      className="form-control form-control-sm w-full text-xs"
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveTaskAttachment(task)}
                  disabled={savingAttachmentTaskId === task.id}
                  className="btn btn-secondary btn-sm inline-flex items-center gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {savingAttachmentTaskId === task.id ? 'Đang lưu...' : 'Lưu minh chứng'}
                </button>
              </div>
            )}
          </section>

          {/* SOP Step-by-Step Checklist */}
          {task.checklists && task.checklists.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-2">
                <span className="flex items-center gap-1.5">
                  <ListTodo className="w-3.5 h-3.5 text-[#0056B3]" />
                  <span>Các bước quy trình SOP ({task.completedChecklists}/{task.totalChecklists})</span>
                </span>
                <span className="text-[11px] font-extrabold text-[#0056B3]">{task.progressPercent}%</span>
              </div>
              <div className="space-y-1.5">
                {task.checklists.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleToggleChecklist(task.id, c.id)}
                    className={`w-full text-left flex items-center gap-2.5 p-2 rounded-lg text-xs cursor-pointer border transition-all ${
                      c.isCompleted
                        ? 'bg-emerald-50/50 border-emerald-100 text-slate-400'
                        : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-800'
                    }`}
                  >
                    <span className="shrink-0">
                      {c.isCompleted ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </span>
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      {c.stepOrder || idx + 1}
                    </span>
                    <span className={`font-semibold flex-1 ${c.isCompleted ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                      {c.itemTitle}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Actions Row */}
          {!isDone && (
            <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => openBlockerModal(task)}
                className={
                  isBlocked
                    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-700 bg-red-100/80 hover:bg-red-100 rounded-lg border border-red-200 transition'
                    : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-600 hover:text-white bg-red-50 hover:bg-red-600 rounded-lg border border-red-200 hover:border-red-600 transition'
                }
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{isBlocked ? 'Cập nhật vướng mắc' : 'Báo vướng mắc (Blocker)'}</span>
              </button>
            </div>
          )}
        </div>
      </details>
    );
  };

  if (loading) {
    return (
      <div className="admin-page-shell min-w-0 space-y-5">
        <PageHeader
          icon={CheckSquare}
          title="Việc cần làm"
          subtitle="Hệ thống đang đồng bộ công việc và quy trình SOP của bạn."
        />
        <DashboardTabSkeleton cards={4} label="Đang tải danh sách việc hôm nay..." />
      </div>
    );
  }

  const filteredTasks = getFilteredTasks();
  const allExpanded = filteredTasks.length > 0 && filteredTasks.every(t => expandedTasks[t.id] === true);
  const handleToggleAllTasks = () => {
    const nextOpen = !allExpanded;
    const nextState: Record<number, boolean> = {};
    filteredTasks.forEach(t => { nextState[t.id] = nextOpen; });
    setExpandedTasks(prev => ({ ...prev, ...nextState }));
  };

  return (
    <div className="admin-page-shell min-w-0 space-y-4 animate-in fade-in duration-200">
      {/* 1. STANDARDIZED PAGE HEADER */}
      <PageHeader
        icon={CheckSquare}
        title="Việc Hôm Nay"
        subtitle="Bấm vào từng đầu việc để mở rộng minh chứng và các bước quy trình (SOP)."
      />

      {/* QUICK TO-DO INPUT */}
      <form
        onSubmit={handleQuickAdd}
        className="bg-white p-2.5 sm:p-3 rounded-2xl border border-slate-200 shadow-xs hover:border-slate-300 focus-within:ring-2 focus-within:ring-[#0056B3] focus-within:border-[#0056B3] transition-all flex items-center gap-3 mt-4"
      >
        <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center shrink-0 ml-1">
          <CalendarCheck className="w-4 h-4" />
        </div>
        <input
          ref={quickInputRef}
          type="text"
          placeholder="Thêm nhanh việc cần làm hôm nay... (Gõ nội dung công việc và bấm Enter)"
          value={newTodoTitle}
          onChange={(e) => setNewTodoTitle(e.target.value)}
          className="flex-1 text-xs sm:text-sm font-bold text-slate-900 border-none outline-none focus:ring-0 placeholder:text-slate-400 placeholder:font-normal bg-transparent"
        />
        <button
          type="submit"
          disabled={addingTodo || !newTodoTitle.trim()}
          className="px-4 py-2.5 bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold rounded-xl disabled:opacity-50 transition transform active:scale-95 shadow-xs flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{addingTodo ? 'Đang thêm...' : 'Thêm việc'}</span>
        </button>
      </form>

      {/* TASK FILTERS */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('ACTIVE')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              activeTab === 'ACTIVE'
                ? 'bg-white text-[#0056B3] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Cần làm ({uniqueTasks.filter(t => t.status !== 'DONE').length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('OVERDUE')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              activeTab === 'OVERDUE'
                ? 'bg-white text-amber-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Quá hạn ({data?.overdue.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('BLOCKED')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              activeTab === 'BLOCKED'
                ? 'bg-white text-red-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Vướng mắc ({data?.stats.blockedCount || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('DONE')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              activeTab === 'DONE'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã hoàn thành ({uniqueTasks.filter(t => t.status === 'DONE').length})
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs font-semibold text-slate-500">
          <span>
            Hiển thị <span className="font-extrabold text-slate-800">{filteredTasks.length}</span> công việc
          </span>
          {filteredTasks.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAllTasks}
              aria-expanded={allExpanded}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold transition"
            >
              {allExpanded ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}
            </button>
          )}
        </div>
      </div>

      <section aria-label="Danh sách việc hôm nay" className="space-y-2">
        {filteredTasks.length === 0 ? (
          <div className="bg-white rounded-lg p-8 text-center border border-dashed border-slate-200">
            <ListTodo className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-600">
              {activeTab === 'ACTIVE' ? 'Bạn đã hoàn thành tất cả công việc cần làm.' : 'Không có công việc nào trong danh mục này.'}
            </p>
            {activeTab === 'ACTIVE' && (
              <p className="text-[11px] text-slate-400 mt-0.5">Thêm việc mới ở thanh phía trên khi cần.</p>
            )}
          </div>
        ) : (
          filteredTasks.map(renderTaskCard)
        )}
      </section>

      {/* 6. MODAL BÁO CÁO VƯỚNG MẮC (BLOCKER MODAL) */}
      {blockingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-red-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-100 border border-red-200 text-red-600 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-red-900 leading-none">Báo Cáo Vướng Mắc (Blocker)</h3>
                  <p className="text-[11px] text-red-700 mt-1">Thông báo điểm nghẽn để Quản lý / Điều phối kịp thời hỗ trợ</p>
                </div>
              </div>
              <button
                onClick={closeBlockerModal}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleReportBlocker} className="p-5 space-y-4">
              {/* Task Preview */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <span className="text-[10px] text-slate-400 font-bold uppercase block mb-1">Công việc gặp trở ngại:</span>
                <strong className="text-slate-900 font-extrabold">{blockingTask.title}</strong>
                {blockingTask.projectName && (
                  <span className="block text-[11px] text-[#0056B3] font-semibold mt-1">
                    Dự án: {blockingTask.projectName}
                  </span>
                )}
              </div>

              {/* Blocker Reason Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1">
                  <span>Mô tả cụ thể lý do vướng mắc:</span>
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder="VD: Cần phụ huynh xác nhận đổi ca học / Thiếu tài liệu bài giảng tuần sau / Đang chờ quản lý phê duyệt file..."
                  value={blockerReasonInput}
                  onChange={(e) => setBlockerReasonInput(e.target.value)}
                  className="w-full p-3 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 transition leading-relaxed placeholder:text-slate-400"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
                💡 <strong>Lưu ý:</strong> Khi gửi báo cáo, công việc sẽ chuyển sang trạng thái <strong>Vướng mắc (Blocker)</strong> và thông báo cảnh báo đỏ trên bảng điều hành của Quản lý để được ưu tiên gỡ rối.
              </div>

              {/* Modal Actions */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeBlockerModal}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={submittingBlocker || !blockerReasonInput.trim()}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl transition disabled:opacity-50 shadow-xs flex items-center gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{submittingBlocker ? 'Đang gửi báo cáo...' : 'Gửi báo vướng mắc'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
