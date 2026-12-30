import React, { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Project, ProjectDeliverable, TaskItem, TaskChecklistItem, Employee, Department, PositionRequirementItem, TodayWorkReportResponse } from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { DateInput } from '../../components/DateInput';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { formatDateVN } from '../../utils/dateFormat';
import {
  FolderKanban,
  Kanban,
  List,
  Plus,
  Search,
  Clock,
  AlertTriangle,
  AlertCircle,
  Calendar,
  CheckSquare,
  Square,
  ArrowRight,
  RefreshCw,
  FolderPlus,
  X,
  CheckCircle2,
  FileCheck2,
  Target,
  Award,
  TrendingUp,
  Play,
  Eye,
  Sun,
  Users,
} from 'lucide-react';

const PROJECT_STATUS_META: Record<Project['status'], { label: string; badgeClass: string }> = {
  PLANNING: { label: 'Lập kế hoạch', badgeClass: 'bg-violet-50 text-violet-800 border-violet-200' },
  ACTIVE: { label: 'Đang triển khai', badgeClass: 'bg-blue-50 text-[#0056B3] border-blue-200' },
  ON_HOLD: { label: 'Tạm dừng', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  COMPLETED: { label: 'Hoàn thành', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  CANCELLED: { label: 'Đã hủy', badgeClass: 'bg-red-50 text-red-700 border-red-200' },
};

const getProjectStatusMeta = (status?: string) =>
  PROJECT_STATUS_META[(status?.toUpperCase() || 'PLANNING') as Project['status']] || {
    label: status || 'Lập kế hoạch',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  };

const COMPLETION_RATING_META: Record<string, { label: string; badgeClass: string }> = {
  EXCEEDED: { label: 'Vượt mục tiêu', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  ACHIEVED: { label: 'Đạt mục tiêu', badgeClass: 'bg-blue-100 text-[#0056B3] border-blue-200' },
  PARTIAL: { label: 'Đạt một phần', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  NOT_ACHIEVED: { label: 'Chưa đạt', badgeClass: 'bg-red-100 text-red-800 border-red-200' },
};

const TASK_STATUS_OPTIONS: {
  id: TaskItem['status'];
  label: string;
  columnTitle: string;
  badgeColor: string;
  headerBorder: string;
  columnBg: string;
  listBadgeColor: string;
}[] = [
    {
      id: 'BACKLOG',
      label: 'Chờ xếp lịch',
      columnTitle: 'Chờ xếp lịch (Backlog)',
      badgeColor: 'bg-violet-100 text-violet-800 border-violet-200',
      headerBorder: 'border-t-4 border-t-violet-500',
      columnBg: 'bg-violet-50/40 border-violet-100',
      listBadgeColor: 'bg-violet-50 text-violet-800 border-violet-200'
    },
    {
      id: 'TODO',
      label: 'Cần làm',
      columnTitle: 'Cần làm',
      badgeColor: 'bg-slate-100 text-slate-700 border-slate-300',
      headerBorder: 'border-t-4 border-t-slate-400',
      columnBg: 'bg-slate-50/70 border-slate-200',
      listBadgeColor: 'bg-slate-100 text-slate-700 border-slate-200'
    },
    {
      id: 'IN_PROGRESS',
      label: 'Đang làm',
      columnTitle: 'Đang thực hiện',
      badgeColor: 'bg-blue-100 text-[#0056B3] border-blue-200',
      headerBorder: 'border-t-4 border-t-[#0056B3]',
      columnBg: 'bg-blue-50/40 border-blue-100',
      listBadgeColor: 'bg-blue-50 text-[#0056B3] border-blue-200'
    },
    {
      id: 'BLOCKED',
      label: 'Vướng mắc',
      columnTitle: 'Vướng mắc (Blocker)',
      badgeColor: 'bg-red-100 text-red-700 border-red-200',
      headerBorder: 'border-t-4 border-t-red-500',
      columnBg: 'bg-red-50/40 border-red-200/80',
      listBadgeColor: 'bg-red-50 text-red-800 border-red-200'
    },
    {
      id: 'DONE',
      label: 'Hoàn thành',
      columnTitle: 'Hoàn thành',
      badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      headerBorder: 'border-t-4 border-t-emerald-500',
      columnBg: 'bg-emerald-50/30 border-emerald-200/70',
      listBadgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200'
    }
  ];

interface WorkProjectsManagerProps {
  onBack?: () => void;
}

export const WorkProjectsManager: React.FC<WorkProjectsManagerProps> = ({ onBack: _onBack }) => {
  const { selectedCompany, user } = useAuth();
  const toast = useToast();
  const toastError = toast.error;
  const normalizedRole = user?.role?.toUpperCase() || '';
  const isDirectorOrAdmin = ['ADMIN', 'DIRECTOR'].includes(normalizedRole);
  const workScopeLevel = user?.workScopeLevel
    ?? (isDirectorOrAdmin
      ? 'GLOBAL'
      : user?.isManagementDepartment
        ? 'MANAGEMENT_DEPARTMENT'
        : user?.isDepartmentManager
          ? 'POSITION_MANAGER'
          : 'SELF');
  const isGlobalScope = workScopeLevel === 'GLOBAL';
  const isManagementDeptScope = workScopeLevel === 'MANAGEMENT_DEPARTMENT';
  const isPositionManagerScope = workScopeLevel === 'POSITION_MANAGER';
  const isSelfScope = workScopeLevel === 'SELF'; // Gồm Employee thường và HR không quản lý
  const isFullCompanyWorkScope = isGlobalScope || isManagementDeptScope;
  const canManageProjects = isFullCompanyWorkScope;
  const canManageTasks = isFullCompanyWorkScope || isPositionManagerScope;
  const canCreateProjects = isFullCompanyWorkScope || !!user?.departmentId;
  const currentEmployeeCode = user?.employeeCode?.toUpperCase() || '';
  const isClosedProject = (project?: Project | null) =>
    project?.status === 'COMPLETED' || project?.status === 'CANCELLED';
  const isProjectOwner = (project?: Project | null) =>
    !isFullCompanyWorkScope && !!currentEmployeeCode && project?.ownerCode?.toUpperCase() === currentEmployeeCode;
  const canManageProject = (project?: Project | null) =>
    !isClosedProject(project) && (isFullCompanyWorkScope || isProjectOwner(project));
  const canEditTask = (task?: TaskItem | null) => {
    if (!task) return false;
    if (task.projectId && projects.find(project => project.id === task.projectId)?.status !== 'ACTIVE') return false;
    if (canManageTasks || isProjectOwner(projects.find(project => project.id === task.projectId))) return true;
    return isSelfScope && !!currentEmployeeCode &&
      [task.assigneeCode, task.backupCode].some(code => code?.toUpperCase() === currentEmployeeCode);
  };
  const hasTaskAttachment = (task?: TaskItem | null) =>
    task?.attachmentType === 'FILE'
      ? !!task.attachmentName
      : task?.attachmentType === 'LINK' && !!task.attachmentUrl;
  const canCreateTaskOnProject = (projectId: number) => {
    if (projectId === 0) return canManageTasks || (isSelfScope && !!currentEmployeeCode);
    const project = projects.find(item => item.id === projectId);
    return project?.status === 'ACTIVE' && (canManageTasks || isProjectOwner(project));
  };

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'today' | 'projects'>('kanban');
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [taskAssignees, setTaskAssignees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragOverColumnId, setDragOverColumnId] = useState<string | null>(null);
  const draggedTaskIdRef = useRef<number | null>(null);

  // Filters
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const [filterAssigneeId, setFilterAssigneeId] = useState<string>('ALL');
  const [filterPriority, setFilterPriority] = useState<string>('ALL');
  const [filterOnlyToday, setFilterOnlyToday] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Today Focus & Manager/Director Daily Report
  const [togglingTodayId, setTogglingTodayId] = useState<number | null>(null);
  const [todayNoteDraft, setTodayNoteDraft] = useState('');
  const [todayReport, setTodayReport] = useState<TodayWorkReportResponse | null>(null);
  const [loadingTodayReport, setLoadingTodayReport] = useState(false);
  const [todayReportDate, setTodayReportDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [todayReportDeptId, setTodayReportDeptId] = useState<string>('ALL');
  const [todayReportStatusFilter, setTodayReportStatusFilter] = useState<'ALL' | 'WITH_TASKS' | 'WITHOUT_TASKS' | 'BLOCKED'>('ALL');

  // Task Modal (Create / Edit)
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    taskType: 'TODO',
    projectId: 0,
    deliverableId: 0,
    requirementItemId: 0,
    companyId: selectedCompany?.id || user?.companyId || user?.assignedCompanyIds[0] || 1,
    departmentId: 0,
    assigneeId: 0,
    backupAssigneeId: 0,
    startDate: '',
    dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    priority: 'MEDIUM',
    status: 'TODO',
    requireAttachment: false,
    markForToday: false,
    todayFocusNote: ''
  });
  const [savingTask, setSavingTask] = useState(false);

  // Task Detail & Checklist Modal
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [checklists, setChecklists] = useState<TaskChecklistItem[]>([]);
  const [newChecklistTitle, setNewChecklistTitle] = useState('');
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailAttachmentMode, setDetailAttachmentMode] = useState<'FILE' | 'LINK'>('FILE');
  const [detailAttachmentFile, setDetailAttachmentFile] = useState<File | null>(null);
  const [detailAttachmentLink, setDetailAttachmentLink] = useState('');
  const [savingTaskAttachment, setSavingTaskAttachment] = useState(false);

  // Blocker Reason Modal
  const [showBlockerModal, setShowBlockerModal] = useState(false);
  const [blockerTaskId, setBlockerTaskId] = useState<number | null>(null);
  const [blockerReason, setBlockerReason] = useState('');

  // Project Modal
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectForm, setProjectForm] = useState({
    code: '',
    name: '',
    description: '',
    objectives: '',
    expectedBenefits: '',
    actualOutcomes: '',
    companyId: selectedCompany?.id || user?.companyId || user?.assignedCompanyIds[0] || 1,
    departmentId: 0,
    departmentIds: [] as number[],
    ownerEmployeeId: 0,
    startDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    priority: 'MEDIUM',
    status: 'PLANNING'
  });
  const [savingProject, setSavingProject] = useState(false);
  const [projectDetail, setProjectDetail] = useState<{
    project: Project;
    owner?: { id: number; employeeCode: string; fullName: string } | null;
    company?: { id: number; code: string; name: string } | null;
    evaluatedByName?: string | null;
    tasks: TaskItem[];
    totalTasks?: number;
    completedTasks?: number;
    blockedTasks?: number;
    onTimeTasksCount?: number;
    overdueTasksCount?: number;
    doneRatePercent?: number;
    scheduleStatus?: string;
  } | null>(null);
  const [loadingProjectDetail, setLoadingProjectDetail] = useState(false);
  const [showReviewEditor, setShowReviewEditor] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [outcomesDraft, setOutcomesDraft] = useState('');
  const [savingOutcomes, setSavingOutcomes] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    actualOutcomes: '',
    completionScore: 100,
    completionRating: 'ACHIEVED',
    evaluationNotes: '',
    markCompleted: true,
  });
  const [taskDeliverables, setTaskDeliverables] = useState<ProjectDeliverable[]>([]);
  const [taskRequirements, setTaskRequirements] = useState<PositionRequirementItem[]>([]);

  // Fetch initial data
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const companyId = !isGlobalScope
        ? user?.companyId || user?.assignedCompanyIds[0]
        : selectedCompany?.id || user?.companyId || user?.assignedCompanyIds[0];
      const companyQuery = isGlobalScope && companyId ? `?companyId=${companyId}` : '';
      const [resTasks, resProjects, resEmployees, resDepts] = await Promise.all([
        api.get<TaskItem[]>(`/hrm/tasks${companyQuery}`),
        api.get<Project[]>(`/hrm/projects${companyQuery}`),
        isGlobalScope
          ? api.get<Employee[]>(companyId ? `/companies/${companyId}/employees` : '/employees')
          : canManageTasks
            ? api.get<Employee[]>('/hrm/tasks/department-assignees')
            : Promise.resolve({ data: [] as Employee[] }),
        isGlobalScope
          ? api.get<Department[]>(companyId ? `/companies/${companyId}/departments` : '/departments')
          : canCreateProjects
            ? api.get<Department[]>('/hrm/projects/available-departments')
            : Promise.resolve({ data: [] as Department[] })
      ]);

      setTasks(Array.isArray(resTasks.data) ? resTasks.data : []);
      setProjects(Array.isArray(resProjects.data) ? resProjects.data : []);
      setEmployees(Array.isArray(resEmployees.data) ? resEmployees.data : []);
      setDepartments(Array.isArray(resDepts.data) ? resDepts.data : []);
    } catch (error: any) {
      setTasks([]);
      setProjects([]);
      setEmployees([]);
      setDepartments([]);
      toastError(error.response?.data?.message || 'Không thể tải dữ liệu Dự án và Công việc.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?.id, user?.companyId, user?.assignedCompanyIds, isGlobalScope, canManageTasks, canCreateProjects, toastError]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    let active = true;
    const loadTaskOptions = async () => {
      setTaskDeliverables([]);
      setTaskRequirements([]);
      if (!showTaskModal) return;

      const selectedProject = projects.find(project => project.id === taskForm.projectId);
      const projectDepartmentIds = selectedProject?.departmentIds?.length
        ? selectedProject.departmentIds
        : selectedProject?.departmentId ? [selectedProject.departmentId] : [];
      let projectEligibleEmployees = selectedProject
        ? employees.filter(employee => projectDepartmentIds.includes(employee.departmentId || 0))
        : employees;
      if (isSelfScope && selectedProject) {
        try {
          const response = await api.get<Employee[]>(`/hrm/tasks/department-assignees?projectId=${selectedProject.id}`);
          projectEligibleEmployees = response.data;
        } catch (error: any) {
          if (active) toastError(error.response?.data?.message || 'Không thể tải nhân sự tham gia dự án.');
          projectEligibleEmployees = [];
        }
      } else if (isSelfScope) {
        projectEligibleEmployees = [];
      }
      if (active) setTaskAssignees(projectEligibleEmployees);
      if (selectedProject?.useDeliverables) {
        try {
          const response = await api.get<ProjectDeliverable[]>(`/projects/${selectedProject.id}/deliverables`);
          if (active) {
            setTaskDeliverables(response.data);
            const selectedDeliverable = response.data.find(item => item.id === taskForm.deliverableId);
            const eligibleEmployees = selectedDeliverable
              ? projectEligibleEmployees.filter(employee => employee.departmentId === selectedDeliverable.departmentId)
              : projectEligibleEmployees;
            setTaskForm(current => ({
              ...current,
              assigneeId: eligibleEmployees.some(employee => employee.id === current.assigneeId)
                ? current.assigneeId
                : eligibleEmployees[0]?.id || 0,
              departmentId: eligibleEmployees.find(employee => employee.id === current.assigneeId)?.departmentId
                || eligibleEmployees[0]?.departmentId
                || current.departmentId
            }));
          }
        } catch (error: any) {
          if (active) toastError(error.response?.data?.message || 'Không thể tải hạng mục bàn giao của dự án.');
        }
      } else if (!(isSelfScope && !selectedProject)) {
        setTaskForm(current => ({
          ...current,
          assigneeId: projectEligibleEmployees.some(employee => employee.id === current.assigneeId)
            ? current.assigneeId
            : projectEligibleEmployees[0]?.id || 0,
          departmentId: projectEligibleEmployees.find(employee => employee.id === current.assigneeId)?.departmentId
            || projectEligibleEmployees[0]?.departmentId
            || current.departmentId
        }));
      }

      if (taskForm.assigneeId) {
        try {
          const response = await api.get<{ duties: PositionRequirementItem[] }>(
            `/position-requirements/effective-duties?employeeId=${taskForm.assigneeId}`
          );
          if (active) setTaskRequirements(response.data.duties || []);
        } catch (error: any) {
          if (active) toastError(error.response?.data?.message || 'Không thể tải yêu cầu công việc của nhân viên.');
        }
      }
    };

    void loadTaskOptions();
    return () => { active = false; };
  }, [showTaskModal, taskForm.assigneeId, taskForm.deliverableId, taskForm.projectId, projects, employees, isSelfScope, toastError]);

  // Open Task Detail Modal
  const openTaskDetail = async (task: TaskItem) => {
    setSelectedTask(task);
    setTodayNoteDraft(task.todayFocusNote || '');
    setDetailAttachmentMode('FILE');
    setDetailAttachmentFile(null);
    setDetailAttachmentLink('');
    setLoadingDetail(true);
    try {
      const res = await api.get<{ checklists: TaskChecklistItem[] }>(`/hrm/tasks/${task.id}`);
      setChecklists(res.data.checklists || []);
    } catch {
      toast.error('Không thể tải chi tiết checklist.');
    } finally {
      setLoadingDetail(false);
    }
  };

  // Toggle checklist
  const handleToggleChecklist = async (checklistId: number) => {
    if (!selectedTask || !canEditTask(selectedTask)) return;
    try {
      const res = await api.put<{ item: TaskChecklistItem; task: TaskItem }>(`/hrm/tasks/${selectedTask.id}/checklists/${checklistId}/toggle`, {});
      setChecklists(prev => prev.map(c => c.id === checklistId ? res.data.item : c));
      setSelectedTask(prev => prev ? { ...prev, ...res.data.task } : res.data.task);
      setTasks(prev => prev.map(t => t.id === selectedTask.id ? { ...t, ...res.data.task } : t));
    } catch {
      toast.error('Lỗi cập nhật tiến độ checklist.');
    }
  };

  // Add checklist step
  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !canEditTask(selectedTask) || !newChecklistTitle.trim()) return;

    try {
      const res = await api.post<{ checklist: TaskChecklistItem }>(`/hrm/tasks/${selectedTask.id}/checklists`, {
        itemTitle: newChecklistTitle.trim(),
        stepOrder: checklists.length + 1
      });
      setChecklists(prev => [...prev, res.data.checklist]);
      setNewChecklistTitle('');
      fetchData(); // refresh progress
    } catch {
      toast.error('Lỗi khi thêm bước checklist.');
    }
  };

  // Quick Status Update
  const handleUpdateStatus = async (taskId: number, newStatus: string) => {
    const task = tasks.find(item => item.id === taskId);
    if (!canEditTask(task)) return;
    if (newStatus === 'DONE' && task?.requireAttachment && !hasTaskAttachment(task)) {
      toast.error('Tải file hoặc thêm liên kết Drive trước khi hoàn thành công việc.');
      return;
    }
    if (newStatus === 'BLOCKED') {
      setBlockerTaskId(taskId);
      setBlockerReason('');
      setShowBlockerModal(true);
      return;
    }

    try {
      const res = await api.put<{ task: TaskItem }>(`/hrm/tasks/${taskId}/status`, {
        status: newStatus
      });
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...res.data.task } : t));
      if (selectedTask?.id === taskId) {
        setSelectedTask(prev => prev ? { ...prev, ...res.data.task } : null);
      }
      toast.success(`Đã chuyển trạng thái sang ${newStatus}.`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi cập nhật trạng thái.');
    }
  };

  const handleDownloadTaskAttachment = async (task: TaskItem) => {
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

  const handleSaveTaskAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !canEditTask(selectedTask)) return;
    if (detailAttachmentMode === 'FILE' && !detailAttachmentFile) {
      toast.error('Vui lòng chọn file đính kèm.');
      return;
    }
    if (detailAttachmentFile && detailAttachmentFile.size > 20 * 1024 * 1024) {
      toast.error('File đính kèm không được vượt quá 20 MB.');
      return;
    }
    if (detailAttachmentMode === 'LINK') {
      let driveUrl: URL | null = null;
      try {
        driveUrl = new URL(detailAttachmentLink.trim());
      } catch {
        driveUrl = null;
      }
      if (!driveUrl || driveUrl.protocol !== 'https:' ||
        !['drive.google.com', 'docs.google.com'].includes(driveUrl.hostname.toLowerCase())) {
        toast.error('Vui lòng nhập liên kết Google Drive hoặc Google Docs hợp lệ.');
        return;
      }
    }

    setSavingTaskAttachment(true);
    const formData = new FormData();
    if (detailAttachmentMode === 'FILE' && detailAttachmentFile) {
      formData.append('file', detailAttachmentFile);
    } else {
      formData.append('link', detailAttachmentLink.trim());
    }

    try {
      const response = await api.put<{
        attachment: Pick<TaskItem, 'attachmentType' | 'attachmentName' | 'attachmentUrl'>
      }>(`/hrm/tasks/${selectedTask.id}/attachment`, formData);
      const attachment = response.data.attachment;
      setSelectedTask(prev => prev ? { ...prev, ...attachment } : null);
      setTasks(prev => prev.map(task => task.id === selectedTask.id ? { ...task, ...attachment } : task));
      setDetailAttachmentFile(null);
      setDetailAttachmentLink(attachment.attachmentUrl || '');
      toast.success('Đã cập nhật file đính kèm.');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể cập nhật file đính kèm.');
    } finally {
      setSavingTaskAttachment(false);
    }
  };

  const handleDeleteTaskAttachment = async () => {
    if (!selectedTask || !canEditTask(selectedTask)) return;
    try {
      await api.delete(`/hrm/tasks/${selectedTask.id}/attachment`);
      const clearedAttachment = { attachmentType: null, attachmentName: null, attachmentUrl: null };
      setSelectedTask(prev => prev ? { ...prev, ...clearedAttachment } : null);
      setTasks(prev => prev.map(task => task.id === selectedTask.id ? { ...task, ...clearedAttachment } : task));
      toast.success('Đã xóa file đính kèm.');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể xóa file đính kèm.');
    }
  };

  const handleTaskDragStart = (event: React.DragEvent<HTMLDivElement>, taskId: number) => {
    if (!canEditTask(tasks.find(task => task.id === taskId))) return;
    draggedTaskIdRef.current = taskId;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(taskId));
  };

  const handleColumnDragOver = (event: React.DragEvent<HTMLDivElement>, columnId: string) => {
    if (!canEditTask(tasks.find(task => task.id === draggedTaskIdRef.current))) return;
    if (draggedTaskIdRef.current === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOverColumnId(columnId);
  };

  const handleColumnDrop = (event: React.DragEvent<HTMLDivElement>, status: string) => {
    event.preventDefault();
    const taskId = Number(event.dataTransfer.getData('text/plain'));
    const task = tasks.find((item) => item.id === taskId);
    draggedTaskIdRef.current = null;
    setDragOverColumnId(null);

    if (!Number.isInteger(taskId) || !task || !canEditTask(task) || task.status === status) return;
    void handleUpdateStatus(taskId, status);
  };

  const handleTaskDragEnd = () => {
    draggedTaskIdRef.current = null;
    setDragOverColumnId(null);
  };

  // Fetch Today Work Report (for Managers / Directors / Staff)
  const fetchTodayReport = useCallback(async () => {
    setLoadingTodayReport(true);
    try {
      const companyId = !isGlobalScope
        ? user?.companyId || user?.assignedCompanyIds[0]
        : selectedCompany?.id || user?.companyId || user?.assignedCompanyIds[0];
      const params: Record<string, string | number> = { date: todayReportDate };
      if (isGlobalScope && companyId) params.companyId = companyId;
      if (todayReportDeptId !== 'ALL') params.departmentId = Number(todayReportDeptId);
      const res = await api.get<TodayWorkReportResponse>('/hrm/tasks/today-report', { params });
      setTodayReport(res.data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể tải báo cáo công việc hôm nay.');
    } finally {
      setLoadingTodayReport(false);
    }
  }, [isGlobalScope, selectedCompany?.id, user?.companyId, user?.assignedCompanyIds, todayReportDate, todayReportDeptId, toast]);

  useEffect(() => {
    if (viewMode === 'today') {
      void fetchTodayReport();
    }
  }, [viewMode, fetchTodayReport]);

  // Đánh dấu / bỏ đánh dấu công việc làm hôm nay (1-click)
  const handleToggleTodayFocus = async (task: TaskItem, nextIsToday: boolean, note?: string) => {
    if (!canEditTask(task)) return;
    setTogglingTodayId(task.id);
    try {
      const payload: { isToday: boolean; note?: string } = { isToday: nextIsToday };
      if (note !== undefined) payload.note = note;
      const res = await api.patch<{
        id: number;
        todayFocusDate?: string | null;
        todayFocusNote?: string | null;
        todayMarkedAt?: string | null;
        isMarkedToday: boolean;
        message: string;
      }>(`/hrm/tasks/${task.id}/today-focus`, payload);

      const patch = {
        todayFocusDate: res.data.todayFocusDate ?? null,
        todayFocusNote: res.data.todayFocusNote ?? null,
        todayMarkedAt: res.data.todayMarkedAt ?? null,
        isMarkedToday: res.data.isMarkedToday,
      };
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, ...patch } : t));
      setSelectedTask(prev => prev && prev.id === task.id ? { ...prev, ...patch } : prev);
      toast.success(res.data.message);
      if (viewMode === 'today') {
        void fetchTodayReport();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể cập nhật đánh dấu công việc hôm nay.');
    } finally {
      setTogglingTodayId(null);
    }
  };

  // Submit Blocker
  const handleSubmitBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditTask(tasks.find(task => task.id === blockerTaskId)) || !blockerTaskId || !blockerReason.trim()) return;

    try {
      const res = await api.put<{ task: TaskItem }>(`/hrm/tasks/${blockerTaskId}/status`, {
        status: 'BLOCKED',
        blockerReason: blockerReason.trim()
      });
      setTasks(prev => prev.map(t => t.id === blockerTaskId ? { ...t, ...res.data.task } : t));
      setShowBlockerModal(false);
      setBlockerTaskId(null);
      toast.warning('Đã báo cờ vướng mắc (Blocker) cho công việc.');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi báo vướng mắc.');
    }
  };

  // Open Create Task with optional default status
  const openCreateTaskModal = (defaultStatus: string = 'TODO') => {
    const ownedProjects = projects.filter(project => project.status === 'ACTIVE' && isProjectOwner(project));
    if (!canManageTasks && !(isSelfScope && !!currentEmployeeCode) && ownedProjects.length === 0) return;
    setEditingTask(null);
    const defaultAssignee = safeEmployees[0];
    const defaultProject = ownedProjects[0];
    setTaskForm({
      title: '',
      description: '',
      taskType: 'TODO',
      projectId: defaultProject?.id || 0,
      deliverableId: 0,
      requirementItemId: 0,
      companyId: !isGlobalScope
        ? user?.companyId || user?.assignedCompanyIds[0] || 1
        : selectedCompany?.id || user?.companyId || user?.assignedCompanyIds[0] || 1,
      departmentId: defaultAssignee?.departmentId || defaultProject?.departmentId || user?.departmentId || safeDepartments[0]?.id || 0,
      assigneeId: defaultAssignee?.id || 0,
      backupAssigneeId: 0,
      startDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      priority: 'MEDIUM',
      status: defaultStatus,
      requireAttachment: false,
      markForToday: viewMode === 'today',
      todayFocusNote: ''
    });
    setShowTaskModal(true);
  };

  // Open Edit Task Modal
  const openEditTaskModal = (task: TaskItem) => {
    if (!canEditTask(task)) return;
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      description: task.description || '',
      taskType: task.taskType || 'TODO',
      projectId: task.projectId || 0,
      deliverableId: task.deliverableId || 0,
      requirementItemId: task.requirementItemId || 0,
      companyId: task.companyId || selectedCompany?.id || 1,
      departmentId: task.departmentId || 0,
      assigneeId: task.assigneeId || 0,
      backupAssigneeId: task.backupAssigneeId || 0,
      startDate: task.startDate ? new Date(task.startDate).toISOString().split('T')[0] : '',
      dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : new Date(Date.now() + 86400000).toISOString().split('T')[0],
      priority: task.priority || 'MEDIUM',
      status: task.status || 'TODO',
      requireAttachment: task.requireAttachment,
      markForToday: !!task.isMarkedToday,
      todayFocusNote: task.todayFocusNote || ''
    });
    setShowTaskModal(true);
  };

  // Save Task
  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingTask ? !canEditTask(editingTask) : !canCreateTaskOnProject(taskForm.projectId)) return;
    const personalEmployeeTask = isSelfScope && taskForm.projectId === 0 && !editingTask;
    if (!taskForm.title.trim() || (!taskForm.assigneeId && !personalEmployeeTask)) {
      toast.error('Vui lòng nhập tiêu đề và chọn người nhận việc.');
      return;
    }
    setSavingTask(true);
    const payload = {
      ...taskForm,
      assigneeId: personalEmployeeTask ? 0 : taskForm.assigneeId,
      status: editingTask?.status || taskForm.status,
      projectId: taskForm.projectId || null,
      deliverableId: taskForm.deliverableId || null,
      requirementItemId: taskForm.requirementItemId || null,
      departmentId: personalEmployeeTask ? user?.departmentId || null : taskForm.departmentId || null,
      backupAssigneeId: personalEmployeeTask ? null : taskForm.backupAssigneeId || null
    };
    try {
      if (editingTask) {
        await api.put(`/hrm/tasks/${editingTask.id}`, payload);
      } else {
        await api.post('/hrm/tasks', payload);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi lưu công việc.');
      setSavingTask(false);
      return;
    }

    toast.success(editingTask ? 'Cập nhật công việc thành công.' : 'Tạo công việc mới thành công.');
    setShowTaskModal(false);
    setEditingTask(null);
    void fetchData();
    setSavingTask(false);
  };

  // Save Project
  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingProject ? !canManageProject(editingProject) : !canCreateProjects) return;
    if (!projectForm.code.trim() || !projectForm.name.trim() || (canManageProjects && !projectForm.ownerEmployeeId)) {
      toast.error('Vui lòng nhập đầy đủ mã, tên dự án và người phụ trách.');
      return;
    }

    setSavingProject(true);
    const payload = {
      ...projectForm,
      departmentId: projectForm.departmentId || null,
      departmentIds: projectForm.departmentIds
    };
    try {
      if (editingProject) {
        await api.put(`/hrm/projects/${editingProject.id}`, payload);
        toast.success('Cập nhật dự án thành công.');
      } else {
        await api.post('/hrm/projects', payload);
        toast.success('Tạo dự án mới thành công.');
      }
      setShowProjectModal(false);
      setEditingProject(null);
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi lưu dự án.');
    } finally {
      setSavingProject(false);
    }
  };

  const handleQuickUpdateProjectStatus = async (
    project: Project,
    nextStatus: 'PLANNING' | 'ACTIVE' | 'ON_HOLD'
  ) => {
    if (!canManageProject(project) || project.status === nextStatus) return;
    const departmentIds = project.departmentIds?.length
      ? project.departmentIds
      : project.departmentId
        ? [project.departmentId]
        : [];
    try {
      await api.put(`/hrm/projects/${project.id}`, {
        code: project.code,
        name: project.name,
        description: project.description || '',
        objectives: project.objectives || project.description || '',
        expectedBenefits: project.expectedBenefits || '',
        actualOutcomes: project.actualOutcomes || '',
        companyId: project.companyId || selectedCompany?.id || 1,
        departmentId: project.departmentId || null,
        departmentIds,
        ownerEmployeeId: project.ownerEmployeeId,
        startDate: project.startDate,
        dueDate: project.dueDate,
        priority: project.priority || 'MEDIUM',
        status: nextStatus,
      });
      toast.success(
        nextStatus === 'ACTIVE'
          ? `Đã chuyển dự án "${project.name}" sang trạng thái Đang triển khai.`
          : `Đã cập nhật trạng thái dự án "${project.name}" thành "${getProjectStatusMeta(nextStatus).label}".`
      );
      await fetchData();
      if (projectDetail?.project.id === project.id) {
        await openProjectDetail(project.id);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể cập nhật trạng thái dự án.');
    }
  };

  const openCreateProjectModal = () => {
    if (!canCreateProjects) return;
    setEditingProject(null);
    const defaultDepartmentId = !canManageProjects ? user?.departmentId || 0 : safeDepartments[0]?.id || 0;
    setProjectForm({
      code: `PRJ-${Date.now().toString().slice(-4)}`,
      name: '',
      description: '',
      objectives: '',
      expectedBenefits: '',
      actualOutcomes: '',
      companyId: !isGlobalScope
        ? user?.companyId || user?.assignedCompanyIds[0] || 1
        : selectedCompany?.id || user?.companyId || user?.assignedCompanyIds[0] || 1,
      departmentId: defaultDepartmentId,
      departmentIds: defaultDepartmentId ? [defaultDepartmentId] : [],
      ownerEmployeeId: !canManageProjects
        ? 0
        : safeEmployees.find(employee => employee.departmentId === defaultDepartmentId)?.id || 0,
      startDate: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      priority: 'MEDIUM',
      status: 'PLANNING'
    });
    setShowProjectModal(true);
  };

  const openProjectDetail = async (projectId: number) => {
    setLoadingProjectDetail(true);
    setProjectDetail(null);
    setShowReviewEditor(false);
    try {
      const response = await api.get<{
        project: Project;
        owner?: { id: number; employeeCode: string; fullName: string } | null;
        company?: { id: number; code: string; name: string } | null;
        evaluatedByName?: string | null;
        tasks: TaskItem[];
        totalTasks?: number;
        completedTasks?: number;
        blockedTasks?: number;
        onTimeTasksCount?: number;
        overdueTasksCount?: number;
        doneRatePercent?: number;
        scheduleStatus?: string;
      }>(`/hrm/projects/${projectId}`);
      const detail = response.data;
      setProjectDetail(detail);
      const proj = detail.project;
      setOutcomesDraft(proj.actualOutcomes || '');
      const suggestedScore = proj.completionScore ?? Math.round(detail.doneRatePercent ?? proj.progressPercent ?? 100);
      setReviewForm({
        actualOutcomes: proj.actualOutcomes || '',
        completionScore: suggestedScore,
        completionRating: proj.completionRating || (suggestedScore >= 95 ? 'EXCEEDED' : suggestedScore >= 75 ? 'ACHIEVED' : suggestedScore >= 40 ? 'PARTIAL' : 'NOT_ACHIEVED'),
        evaluationNotes: proj.evaluationNotes || '',
        markCompleted: proj.status !== 'COMPLETED',
      });
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải chi tiết dự án.');
    } finally {
      setLoadingProjectDetail(false);
    }
  };

  const handleSaveProjectOutcomes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectDetail) return;
    setSavingOutcomes(true);
    try {
      await api.put(`/hrm/projects/${projectDetail.project.id}/outcomes`, {
        actualOutcomes: outcomesDraft,
      });
      toast.success('Đã lưu báo cáo kết quả đạt được.');
      await Promise.all([openProjectDetail(projectDetail.project.id), fetchData()]);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể lưu báo cáo kết quả.');
    } finally {
      setSavingOutcomes(false);
    }
  };

  const handleCompleteAndReviewProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectDetail) return;
    if (!reviewForm.actualOutcomes.trim()) {
      toast.error('Vui lòng nhập kết quả thực tế đạt được của dự án.');
      return;
    }
    setSavingReview(true);
    try {
      await api.post(`/hrm/projects/${projectDetail.project.id}/complete-review`, reviewForm);
      toast.success('Đã lưu đánh giá mức độ hoàn thành dự án.');
      setShowReviewEditor(false);
      await Promise.all([openProjectDetail(projectDetail.project.id), fetchData()]);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể lưu đánh giá dự án.');
    } finally {
      setSavingReview(false);
    }
  };

  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  const inProgressProjects = safeProjects.filter(project => project.status === 'ACTIVE');
  const projectTabProjects = safeProjects;
  const inProgressProjectIds = new Set(inProgressProjects.map(project => project.id));
  const selectedProjectFilter = filterProjectId === 'ALL'
    ? undefined
    : safeProjects.find(project => project.id.toString() === filterProjectId);
  const readOnlyKanbanProjectId = viewMode === 'kanban' && selectedProjectFilter?.status !== 'ACTIVE'
    ? selectedProjectFilter?.id
    : undefined;
  const visibleTasks = safeTasks.filter(task =>
    !task.projectId ||
    inProgressProjectIds.has(task.projectId) ||
    task.projectId === readOnlyKanbanProjectId
  );
  const safeEmployees = Array.isArray(employees) ? employees : [];
  const safeTaskAssignees = isSelfScope ? taskAssignees : safeEmployees;
  const safeDepartments = Array.isArray(departments) ? departments : [];
  const ownedProjects = inProgressProjects.filter(project => isProjectOwner(project));
  const projectAttachments = projectDetail?.tasks.filter(task =>
    task.attachmentType === 'FILE' || (task.attachmentType === 'LINK' && !!task.attachmentUrl)
  ) || [];
  const canCreateTasks = canManageTasks || (isSelfScope && !!currentEmployeeCode) || ownedProjects.length > 0;
  const canCreateTasksInCurrentView = canCreateTasks && readOnlyKanbanProjectId === undefined;
  const taskProjectOptions = isSelfScope
    ? editingTask
      ? inProgressProjects.filter(project => project.id === taskForm.projectId)
      : ownedProjects
    : inProgressProjects;
  const lockTaskProjectFields = isSelfScope && !!editingTask;
  const selectedTaskProject = inProgressProjects.find(project => project.id === taskForm.projectId);
  const selectedTaskDeliverable = taskDeliverables.find(item => item.id === taskForm.deliverableId);
  const taskProjectDepartmentIds = selectedTaskProject?.departmentIds?.length
    ? selectedTaskProject.departmentIds
    : selectedTaskProject?.departmentId ? [selectedTaskProject.departmentId] : [];
  const taskAssigneeOptions = safeTaskAssignees.filter(employee =>
    (!selectedTaskProject || taskProjectDepartmentIds.includes(employee.departmentId || 0)) &&
    (!selectedTaskDeliverable || selectedTaskDeliverable.departmentId === employee.departmentId)
  );
  // Filtered Tasks
  const filteredTasks = visibleTasks.filter(t => {
    if (filterProjectId !== 'ALL' && t.projectId?.toString() !== filterProjectId) return false;
    if (filterAssigneeId !== 'ALL' && t.assigneeId?.toString() !== filterAssigneeId) return false;
    if (filterPriority !== 'ALL' && t.priority !== filterPriority) return false;
    if (filterOnlyToday && !t.isMarkedToday) return false;
    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      const matchTitle = t.title?.toLowerCase().includes(s);
      const matchAssignee = t.assigneeName?.toLowerCase().includes(s);
      const matchProj = t.projectName?.toLowerCase().includes(s);
      if (!matchTitle && !matchAssignee && !matchProj) return false;
    }
    return true;
  });

  // Kanban Columns with Superbrain colors
  const columns = TASK_STATUS_OPTIONS;

  // Stats
  const activeProjectsCount = inProgressProjects.length;
  const inProgressTasksCount = visibleTasks.filter(t => t.status === 'IN_PROGRESS').length;
  const blockedTasksCount = visibleTasks.filter(t => t.status === 'BLOCKED').length;
  const overdueTasksCount = visibleTasks.filter(t => t.isOverdue).length;
  const todayMarkedTasksCount = visibleTasks.filter(t => t.isMarkedToday).length;

  const hasActiveFilters = filterProjectId !== 'ALL'
    || filterAssigneeId !== 'ALL'
    || filterPriority !== 'ALL'
    || filterOnlyToday
    || searchTerm.trim() !== '';

  const clearFilters = () => {
    setFilterProjectId('ALL');
    setFilterAssigneeId('ALL');
    setFilterPriority('ALL');
    setFilterOnlyToday(false);
    setSearchTerm('');
  };

  return (
    <div className="admin-page-shell space-y-6 animate-in fade-in duration-200">
      <PageHeader
        className="admin-page-header"
        title="Quản lý Dự án & Đầu việc"
        subtitle="Quản lý dự án, theo dõi đầu việc và kiểm soát điểm nghẽn theo thời gian thực."
        icon={FolderKanban}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Chế độ xem công việc"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '4px',
                backgroundColor: '#f1f5f9',
                padding: '4px',
                borderRadius: '8px'
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                aria-pressed={viewMode === 'kanban'}
                className={`btn btn-sm ${viewMode === 'kanban' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Kanban className="w-3.5 h-3.5" />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedProjectFilter && selectedProjectFilter.status !== 'ACTIVE')
                    setFilterProjectId('ALL');
                  setViewMode('list');
                }}
                aria-pressed={viewMode === 'list'}
                className={`btn btn-sm ${viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <List className="w-3.5 h-3.5" />
                <span>Danh sách</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('today')}
                aria-pressed={viewMode === 'today'}
                className={`btn btn-sm ${viewMode === 'today' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                title="Theo dõi danh sách công việc nhân viên đánh dấu thực hiện hôm nay"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Hôm nay ({todayMarkedTasksCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('projects')}
                aria-pressed={viewMode === 'projects'}
                className={`btn btn-sm ${viewMode === 'projects' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>Dự án ({projectTabProjects.length})</span>
              </button>
            </div>
            {canCreateProjects && (
              <button
                type="button"
                onClick={openCreateProjectModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-xs font-bold rounded-xl shadow-xs hover:bg-slate-50 transition focus:outline-none focus:ring-2 focus:ring-[#0056B3]"
              >
                <FolderPlus className="w-4 h-4 text-[#0056B3]" />
                <span>Dự án mới</span>
              </button>
            )}
            {canCreateTasksInCurrentView && <button
              type="button"
              onClick={() => openCreateTaskModal('TODO')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold rounded-xl shadow-sm transition transform active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:ring-offset-2"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo việc mới</span>
            </button>}
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              className="p-2 border border-slate-200 bg-white rounded-xl hover:bg-slate-50 text-slate-600 transition shadow-xs disabled:opacity-50"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#0056B3]' : ''}`} />
            </button>
          </div>
        }
      />

      {/* KPI METRIC CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4 mt-4">
        {/* Active Projects */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Dự án đang chạy</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{activeProjectsCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">/ {safeProjects.length} tổng số</span>
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <FolderKanban className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>

        {/* In Progress */}
        <div className="card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Đang thực hiện</span>
            <div className="text-2xl font-black text-[#0056B3] mt-1">{inProgressTasksCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">tiến trình chạy</span>
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-2xs">
            <Clock className="w-5 h-5 text-[#0056B3]" />
          </div>
        </div>

        {/* Blocker Alert */}
        <div className={`card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between ${blockedTasksCount > 0
          ? 'border-red-300 bg-red-50/40'
          : ''
          }`}>
          <div>
            <span className={`text-[11px] font-bold uppercase tracking-wider block ${blockedTasksCount > 0 ? 'text-red-700' : 'text-slate-500'}`}>Vướng mắc (Blocker)</span>
            <div className={`text-2xl font-black mt-1 ${blockedTasksCount > 0 ? 'text-red-700' : 'text-slate-900'}`}>
              {blockedTasksCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">cần tháo gỡ ngay</span>
            </div>
          </div>
          <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${blockedTasksCount > 0 ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'
            }`}>
            <AlertTriangle className={`w-5 h-5 ${blockedTasksCount > 0 ? 'text-red-600' : 'text-slate-400'}`} />
          </div>
        </div>

        {/* Overdue */}
        <div className={`card p-4 hover:shadow-md transition-all shadow-xs flex items-center justify-between ${overdueTasksCount > 0
          ? 'border-amber-300 bg-amber-50/40'
          : ''
          }`}>
          <div>
            <span className={`text-[11px] font-bold uppercase tracking-wider block ${overdueTasksCount > 0 ? 'text-amber-800' : 'text-slate-500'}`}>Quá hạn (Overdue)</span>
            <div className={`text-2xl font-black mt-1 ${overdueTasksCount > 0 ? 'text-amber-800' : 'text-slate-900'}`}>
              {overdueTasksCount}
              <span className="text-sm font-semibold text-slate-500 ml-1.5">chậm tiến độ</span>
            </div>
          </div>
          <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${overdueTasksCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200'
            }`}>
            <Calendar className={`w-5 h-5 ${overdueTasksCount > 0 ? 'text-amber-700' : 'text-slate-400'}`} />
          </div>
        </div>
      </div>

      {/* FILTERS TOOLBAR */}
      <div className="admin-control-bar bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Search Box */}
          <div className="relative min-w-[220px] flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm theo việc, dự án, người làm..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                type="button"
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold whitespace-nowrap">Dự án:</span>
            <select
              value={filterProjectId}
              onChange={(e) => setFilterProjectId(e.target.value)}
              disabled={readOnlyKanbanProjectId !== undefined}
              className="min-w-[145px] max-w-[230px] border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              <option value="ALL">Tất cả dự án</option>
              {selectedProjectFilter && selectedProjectFilter.status !== 'ACTIVE' && (
                <option value={selectedProjectFilter.id.toString()} disabled>
                  {selectedProjectFilter.name} (chỉ xem)
                </option>
              )}
              {inProgressProjects.map(p => (
                <option key={p.id} value={p.id.toString()}>{p.name} ({p.code})</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold whitespace-nowrap">Nhân sự:</span>
            <select
              value={filterAssigneeId}
              onChange={(e) => setFilterAssigneeId(e.target.value)}
              className="min-w-[155px] max-w-[230px] border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] cursor-pointer"
            >
              <option value="ALL">Tất cả nhân sự</option>
              {safeEmployees.map(e => (
                <option key={e.id} value={e.id.toString()}>{e.fullName} ({e.employeeCode})</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold whitespace-nowrap">Ưu tiên:</span>
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              className="min-w-[145px] border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] cursor-pointer"
            >
              <option value="ALL">Tất cả ưu tiên</option>
              <option value="URGENT">Khẩn cấp</option>
              <option value="HIGH">Cao</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="LOW">Thấp</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setFilterOnlyToday(prev => !prev)}
            aria-pressed={filterOnlyToday}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
              filterOnlyToday
                ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Việc hôm nay ({todayMarkedTasksCount})</span>
          </button>

          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-[#0056B3] font-bold hover:underline ml-auto flex items-center gap-1 text-xs whitespace-nowrap"
            >
              <X className="w-3 h-3" />
              <span>Xóa bộ lọc ({filteredTasks.length} kết quả)</span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* ========================================================================= */}
      {/* 1. KANBAN BOARD VIEW (5 FLUID COLUMNS FITTING STANDARD SCREENS) */}
      {/* ========================================================================= */}
      {viewMode === 'kanban' && (
        <div className="overflow-x-auto pb-4 pt-1 scroll-smooth scrollbar-thin">
          <div
            className="grid gap-2.5 items-start"
            style={{ gridTemplateColumns: 'repeat(5, minmax(185px, 1fr))' }}
          >
          {columns.map(col => {
            const colTasks = filteredTasks.filter(t => t.status === col.id);
            return (
              <div
                key={col.id}
                onDragOver={(event) => handleColumnDragOver(event, col.id)}
                onDrop={(event) => handleColumnDrop(event, col.id)}
                className={`${col.columnBg} ${col.headerBorder} rounded-2xl p-2.5 flex flex-col min-w-0 max-h-[820px] shadow-xs border transition-shadow ${dragOverColumnId === col.id ? 'ring-2 ring-[#0056B3] ring-offset-2' : ''
                  }`}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-xs text-slate-800 tracking-tight">{col.columnTitle}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${col.badgeColor}`}>
                      {colTasks.length}
                    </span>
                  </div>
                  {canCreateTasksInCurrentView && <button
                    onClick={() => openCreateTaskModal(col.id)}
                    className="w-6 h-6 flex items-center justify-center rounded-lg bg-white/90 hover:bg-white text-slate-500 hover:text-[#0056B3] border border-slate-200 transition shadow-2xs"
                    title={`Thêm việc vào cột ${col.columnTitle}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>}
                </div>

                {/* Column Cards */}
                <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                  {colTasks.length === 0 ? (
                    <div className="text-center py-10 px-3 bg-white/60 rounded-xl border border-dashed border-slate-200 flex flex-col items-center justify-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <span className="text-xs text-slate-400 font-medium">Chưa có công việc nào</span>
                      {canCreateTasksInCurrentView && <button
                        onClick={() => openCreateTaskModal(col.id)}
                        className="text-[11px] font-bold text-[#0056B3] hover:underline inline-flex items-center gap-1 mt-0.5"
                      >
                        <Plus className="w-3 h-3" /> Thêm việc
                      </button>}
                    </div>
                  ) : (
                    colTasks.map(task => (
                      <div
                        key={task.id}
                        onClick={() => openTaskDetail(task)}
                        draggable={canEditTask(task)}
                        onDragStart={(event) => handleTaskDragStart(event, task.id)}
                        onDragEnd={handleTaskDragEnd}
                        title={canEditTask(task) ? 'Kéo thẻ sang cột khác để đổi trạng thái' : 'Nhấn để xem chi tiết'}
                        className={`bg-white rounded-xl p-3.5 border shadow-xs hover:shadow-md transition-all duration-200 ${canEditTask(task) ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          } group hover:border-[#0056B3]/40 hover:-translate-y-0.5 ${task.status === 'BLOCKED'
                            ? 'border-l-4 border-l-red-500 border-red-200 bg-red-50/20'
                            : task.isOverdue
                              ? 'border-l-4 border-l-amber-500 border-slate-200'
                              : 'border-slate-200/90'
                          }`}
                      >
                        {/* Tags: Priority & Project */}
                        <div className="flex items-center justify-between gap-1 mb-2">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black tracking-wider uppercase ${task.priority === 'URGENT' ? 'bg-red-600 text-white shadow-2xs' :
                            task.priority === 'HIGH' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                              task.priority === 'MEDIUM' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
                                'bg-slate-100 text-slate-600'
                            }`}>
                            {task.priority === 'URGENT' ? '🔥 KHẨN CẤP' : task.priority === 'HIGH' ? 'CAO' : task.priority === 'MEDIUM' ? 'TRUNG BÌNH' : 'THẤP'}
                          </span>
                          {task.projectName && (
                            <span className="text-[10px] font-bold text-[#0056B3] bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md truncate max-w-[130px]">
                              {task.projectCode || task.projectName}
                            </span>
                          )}
                        </div>

                        {/* Task Title */}
                        <h4 className="text-xs font-extrabold text-slate-900 line-clamp-2 mb-2 group-hover:text-[#0056B3] transition-colors leading-snug">
                          {task.title}
                        </h4>

                        {/* Today Focus Badge / 1-click toggle */}
                        <div className="mb-2 flex items-center justify-between gap-1.5">
                          {canEditTask(task) ? (
                            <button
                              type="button"
                              aria-pressed={!!task.isMarkedToday}
                              disabled={togglingTodayId === task.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleTodayFocus(task, !task.isMarkedToday);
                              }}
                              title={task.isMarkedToday ? 'Bỏ đánh dấu công việc hôm nay' : 'Đánh dấu là công việc làm hôm nay (báo cáo Trưởng phòng / BGĐ)'}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                task.isMarkedToday
                                  ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
                              }`}
                            >
                              <Sun className="w-3 h-3" />
                              <span>{task.isMarkedToday ? 'Làm hôm nay' : 'Đánh dấu hôm nay'}</span>
                            </button>
                          ) : task.isMarkedToday ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                              <Sun className="w-3 h-3" />
                              <span>Làm hôm nay</span>
                            </span>
                          ) : null}
                        </div>

                        {task.isMarkedToday && task.todayFocusNote && (
                          <div className="mb-2 px-2 py-1.5 rounded-lg bg-amber-50/80 border border-amber-200/80 text-[10.5px] text-amber-900 font-medium line-clamp-2">
                            📌 {task.todayFocusNote}
                          </div>
                        )}

                        {/* Blocker Reason Alert if any */}
                        {task.status === 'BLOCKED' && task.blockerReason && (
                          <div className="mb-2.5 p-2 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-800 font-semibold flex items-start gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{task.blockerReason}</span>
                          </div>
                        )}

                        {/* Checklist Progress Bar (Crisp & Accurate) */}
                        <div className="mb-2.5 bg-slate-50/80 p-2 rounded-lg border border-slate-100">
                          <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold mb-1">
                            <span className="flex items-center gap-1">
                              <CheckSquare className="w-3 h-3 text-slate-400" />
                              Checklist: {task.completedChecklists || 0}/{task.totalChecklists || 0}
                            </span>
                            <span className={`font-black ${task.progressPercent === 100 ? 'text-emerald-700' : 'text-slate-800'
                              }`}>
                              {task.progressPercent}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${task.progressPercent === 100
                                ? 'bg-emerald-500'
                                : task.status === 'BLOCKED'
                                  ? 'bg-red-500'
                                  : 'bg-[#0056B3]'
                                }`}
                              style={{ width: `${task.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        {/* Footer: Assignee & Due Date */}
                        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                          <div className="flex items-center gap-1.5 truncate max-w-[130px]">
                            <div className="w-5 h-5 rounded-full bg-blue-100 text-[#0056B3] flex items-center justify-center font-bold text-[9px] shrink-0">
                              {task.assigneeName ? task.assigneeName.charAt(0) : 'U'}
                            </div>
                            <span className="font-semibold text-slate-700 truncate">{task.assigneeName}</span>
                          </div>
                          <span className={`font-bold flex items-center gap-1 ${task.isOverdue ? 'text-red-600' : 'text-slate-500'
                            }`}>
                            <Calendar className="w-3 h-3" />
                            {formatDateVN(task.dueDate, '-')}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. LIST VIEW */}
      {/* ========================================================================= */}
      {viewMode === 'list' && (
        <DataTable<TaskItem>
          data={filteredTasks}
          emptyMessage="Không có công việc nào phù hợp với bộ lọc."
          emptySubMessage="Hãy điều chỉnh bộ lọc hoặc bấm Xóa bộ lọc để xem toàn bộ công việc."
          rowKey={(t) => t.id}
          itemLabel="công việc"
          columns={[
            {
              key: 'title',
              header: 'Công việc',
              render: (t) => (
                <div>
                  <div
                    className="font-extrabold text-slate-900 cursor-pointer hover:text-[#0056B3] transition-colors flex items-center gap-1.5 flex-wrap"
                    onClick={() => openTaskDetail(t)}
                  >
                    <span>{t.title}</span>
                    {t.isMarkedToday && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                        <Sun className="w-2.5 h-2.5" /> Hôm nay
                      </span>
                    )}
                  </div>
                  {t.isMarkedToday && t.todayFocusNote && (
                    <div className="text-[11px] text-amber-800 mt-0.5">📌 {t.todayFocusNote}</div>
                  )}
                  <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                    <span className="font-semibold text-slate-600">{t.taskType}</span>
                    <span>•</span>
                    <span>
                      Checklist: {t.completedChecklists || 0}/{t.totalChecklists || 0}
                    </span>
                  </div>
                </div>
              ),
            },
            {
              key: 'project',
              header: 'Dự án',
              render: (t) =>
                t.projectName ? (
                  <span className="font-bold text-[#0056B3] bg-blue-50 border border-blue-100 px-2 py-0.5 rounded text-[11px]">
                    {t.projectName}
                  </span>
                ) : (
                  <span className="text-slate-400 italic">Việc độc lập</span>
                ),
            },
            {
              key: 'assignee',
              header: 'Người làm & Dự phòng',
              render: (t) => (
                <div>
                  <div className="font-bold text-slate-800">{t.assigneeName}</div>
                  {t.backupName && <div className="text-[11px] text-amber-700 font-medium">Backup: {t.backupName}</div>}
                </div>
              ),
            },
            {
              key: 'progress',
              header: 'Tiến độ',
              align: 'center',
              nowrap: true,
              render: (t) => (
                <div>
                  <span className="font-black text-slate-900">{t.progressPercent}%</span>
                  <div className="w-20 h-1.5 bg-slate-100 rounded-full mx-auto mt-1 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${t.progressPercent === 100 ? 'bg-emerald-500' : 'bg-[#0056B3]'}`}
                      style={{ width: `${t.progressPercent}%` }}
                    />
                  </div>
                </div>
              ),
            },
            {
              key: 'dueDate',
              header: 'Hạn chót',
              nowrap: true,
              render: (t) => (
                <span className={`font-semibold ${t.isOverdue ? 'text-red-600 font-bold' : 'text-slate-700'}`}>
                  {formatDateVN(t.dueDate, '-')}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              nowrap: true,
              render: (t) => (
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    TASK_STATUS_OPTIONS.find((status) => status.id === t.status)?.listBadgeColor
                  }`}
                >
                  {TASK_STATUS_OPTIONS.find((status) => status.id === t.status)?.label || t.status}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Thao tác',
              width: 100,
              align: 'right',
              nowrap: true,
              render: (t) => (
                <TableActionButtons
                  onEdit={canEditTask(t) ? () => openEditTaskModal(t) : undefined}
                  editTitle="Chỉnh sửa công việc"
                  extraActions={[
                    {
                      key: 'toggle-today',
                      label: t.isMarkedToday ? 'Bỏ đánh dấu việc hôm nay' : 'Đánh dấu làm hôm nay',
                      icon: <Sun size={14} />,
                      variant: t.isMarkedToday ? 'warning' : 'success',
                      hidden: !canEditTask(t),
                      onClick: () => void handleToggleTodayFocus(t, !t.isMarkedToday),
                    },
                    {
                      key: 'detail',
                      label: 'Xem chi tiết & Checklist',
                      icon: <Eye size={14} />,
                      variant: 'primary',
                      onClick: () => openTaskDetail(t),
                    },
                  ]}
                />
              ),
            },
          ] as DataTableColumn<TaskItem>[]}
        />
      )}

      {/* ========================================================================= */}
      {/* 2.5. TODAY FOCUS REPORT VIEW (BÁO CÁO CÔNG VIỆC HÔM NAY CHO QUẢN LÝ / BGĐ) */}
      {/* ========================================================================= */}
      {viewMode === 'today' && (
        <div className="space-y-4">
          {/* Toolbar & Filters */}
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Sun className="w-4 h-4 text-amber-500" />
                  Báo cáo công việc hôm nay theo nhân sự
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Theo dõi nhanh các đầu việc nhân viên đã đánh dấu thực hiện trong ngày (phục vụ Trưởng phòng & Ban Giám Đốc).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <label htmlFor="today-report-date" className="font-semibold text-slate-600 whitespace-nowrap">Ngày:</label>
                <DateInput
                  id="today-report-date"
                  value={todayReportDate}
                  onChange={setTodayReportDate}
                  className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white"
                />
                <button
                  type="button"
                  onClick={() => setTodayReportDate(new Date().toISOString().split('T')[0])}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold transition"
                >
                  Hôm nay
                </button>
              </div>

              {safeDepartments.length > 1 && (
                <select
                  aria-label="Lọc theo bộ phận"
                  value={todayReportDeptId}
                  onChange={(e) => setTodayReportDeptId(e.target.value)}
                  className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white"
                >
                  <option value="ALL">Tất cả bộ phận</option>
                  {safeDepartments.map((d) => (
                    <option key={d.id} value={d.id.toString()}>{d.name}</option>
                  ))}
                </select>
              )}

              <select
                aria-label="Lọc trạng thái báo cáo"
                value={todayReportStatusFilter}
                onChange={(e) => setTodayReportStatusFilter(e.target.value as 'ALL' | 'WITH_TASKS' | 'WITHOUT_TASKS' | 'BLOCKED')}
                className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-white"
              >
                <option value="ALL">Tất cả nhân sự</option>
                <option value="WITH_TASKS">Đã đánh dấu việc</option>
                <option value="WITHOUT_TASKS">Chưa đánh dấu việc</option>
                <option value="BLOCKED">Đang có vướng mắc</option>
              </select>

              <button
                type="button"
                onClick={() => void fetchTodayReport()}
                disabled={loadingTodayReport}
                className="p-1.5 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 text-slate-600 transition"
                title="Làm mới báo cáo hôm nay"
              >
                <RefreshCw className={`w-4 h-4 ${loadingTodayReport ? 'animate-spin text-[#0056B3]' : ''}`} />
              </button>
            </div>
          </div>

          {/* Summary KPI Row */}
          {todayReport && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="card p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Nhân sự đã đánh dấu</div>
                  <div className="text-xl font-black text-[#0056B3] mt-0.5">
                    {todayReport.employeesWithTodayTasks}
                    <span className="text-xs font-semibold text-slate-400 ml-1">/ {todayReport.totalEmployeesInScope}</span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#0056B3] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="card p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Tổng việc hôm nay</div>
                  <div className="text-xl font-black text-amber-700 mt-0.5">{todayReport.totalTodayTasks}</div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Sun className="w-4 h-4" />
                </div>
              </div>
              <div className="card p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Đã hoàn thành</div>
                  <div className="text-xl font-black text-emerald-700 mt-0.5">{todayReport.completedTodayTasks}</div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="card p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Chưa đánh dấu / Nghẽn</div>
                  <div className="text-xl font-black text-rose-700 mt-0.5">
                    {todayReport.employeesWithoutTodayTasks}
                    <span className="text-xs font-semibold text-slate-400 ml-1">NV · {todayReport.blockedTodayTasks} nghẽn</span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
            </div>
          )}

          {/* Employee Daily Work List */}
          {loadingTodayReport ? (
            <div className="card p-10 text-center text-xs text-slate-500 font-semibold">
              Đang tải báo cáo công việc ngày {formatDateVN(todayReportDate)}...
            </div>
          ) : !todayReport || todayReport.employees.length === 0 ? (
            <div className="card p-10 text-center text-xs text-slate-500">
              Không có nhân sự nào trong phạm vi hiển thị.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {todayReport.employees
                .filter((emp) => {
                  if (todayReportStatusFilter === 'WITH_TASKS') return emp.hasTodayTasks;
                  if (todayReportStatusFilter === 'WITHOUT_TASKS') return !emp.hasTodayTasks;
                  if (todayReportStatusFilter === 'BLOCKED') return emp.blockedCount > 0;
                  return true;
                })
                .filter((emp) => {
                  const q = searchTerm.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    emp.fullName.toLowerCase().includes(q) ||
                    emp.employeeCode.toLowerCase().includes(q) ||
                    emp.departmentName.toLowerCase().includes(q) ||
                    emp.tasks.some((t) => t.title.toLowerCase().includes(q))
                  );
                })
                .map((emp) => (
                  <div
                    key={emp.employeeId}
                    className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col gap-3 ${
                      emp.blockedCount > 0
                        ? 'border-red-200 border-l-4 border-l-red-500'
                        : emp.hasTodayTasks
                        ? 'border-slate-200 border-l-4 border-l-amber-400'
                        : 'border-slate-200/80 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                          emp.hasTodayTasks ? 'bg-blue-100 text-[#0056B3]' : 'bg-slate-200 text-slate-500'
                        }`}>
                          {emp.fullName.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-slate-900 truncate">
                            {emp.fullName} <span className="text-xs font-mono text-slate-400">({emp.employeeCode})</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {emp.departmentName}{emp.positionTitle ? ` · ${emp.positionTitle}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {emp.hasTodayTasks ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                            {emp.totalTodayTasks} việc · {emp.avgProgress}%
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                            Chưa đánh dấu
                          </span>
                        )}
                      </div>
                    </div>

                    {emp.tasks.length === 0 ? (
                      <div className="text-xs text-slate-400 italic py-2">
                        Nhân viên chưa đánh dấu công việc nào cho ngày {formatDateVN(todayReportDate)}.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {emp.tasks.map((item) => {
                          const statusMeta = TASK_STATUS_OPTIONS.find((s) => s.id === item.status);
                          const fullTask = tasks.find((t) => t.id === item.id);
                          return (
                            <div
                              key={item.id}
                              onClick={() => fullTask && openTaskDetail(fullTask)}
                              className={`p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-white hover:border-[#0056B3]/40 transition ${
                                fullTask ? 'cursor-pointer' : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black uppercase ${
                                      item.priority === 'URGENT' ? 'bg-red-600 text-white' :
                                      item.priority === 'HIGH' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                                      item.priority === 'MEDIUM' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
                                      'bg-slate-100 text-slate-600'
                                    }`}>
                                      {item.priority}
                                    </span>
                                    {item.projectName && (
                                      <span className="text-[10px] font-bold text-[#0056B3] bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded truncate max-w-[160px]">
                                        {item.projectCode || item.projectName}
                                      </span>
                                    )}
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta?.listBadgeColor || 'bg-slate-100 text-slate-700'}`}>
                                      {statusMeta?.label || item.status}
                                    </span>
                                  </div>
                                  <div className="text-xs font-extrabold text-slate-900 leading-snug">
                                    {item.title}
                                  </div>
                                  {item.todayFocusNote && (
                                    <div className="text-[11px] text-amber-900 bg-amber-50/90 border border-amber-200/80 rounded-md px-2 py-1 mt-1.5">
                                      📌 {item.todayFocusNote}
                                    </div>
                                  )}
                                  {item.status === 'BLOCKED' && item.blockerReason && (
                                    <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2 py-1 mt-1.5 font-semibold">
                                      ⚠️ Vướng mắc: {item.blockerReason}
                                    </div>
                                  )}
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-xs font-black text-slate-900">{item.progressPercent}%</div>
                                  <div className="w-14 h-1.5 bg-slate-200 rounded-full mt-1 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${item.progressPercent === 100 ? 'bg-emerald-500' : 'bg-[#0056B3]'}`}
                                      style={{ width: `${item.progressPercent}%` }}
                                    />
                                  </div>
                                  {item.totalChecklists > 0 && (
                                    <div className="text-[10px] text-slate-500 mt-1">
                                      ✓ {item.completedChecklists}/{item.totalChecklists}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. PROJECTS VIEW */}
      {/* ========================================================================= */}
      {viewMode === 'projects' && (
        projectTabProjects.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-100 text-[#0056B3] flex items-center justify-center mx-auto mb-3 shadow-xs">
              <FolderKanban className="w-8 h-8" />
            </div>
            <h3 className="text-base font-extrabold text-slate-800">Chưa có dự án nào</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Các dự án bạn có quyền truy cập, bao gồm cả dự án đã kết thúc, sẽ được hiển thị tại đây để xem lại.
            </p>
            {canCreateProjects && <button
              onClick={openCreateProjectModal}
              className="mt-4 px-4 py-2 bg-[#0056B3] hover:bg-[#004494] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition shadow-sm"
            >
              <Plus className="w-4 h-4" /> Khởi tạo Dự Án Mới
            </button>}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projectTabProjects.map(p => (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition space-y-3.5 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg text-xs font-black bg-blue-50 text-[#0056B3] border border-blue-200">
                      {p.code}
                    </span>
                    <span
                      title={`Mã trạng thái: ${p.status}`}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getProjectStatusMeta(p.status).badgeClass}`}
                    >
                      {getProjectStatusMeta(p.status).label}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 line-clamp-1">{p.name}</h3>
                    <div className="mt-2 space-y-1.5 text-xs">
                      <div className="rounded-lg bg-slate-50 border border-slate-100 p-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Mục tiêu dự án</span>
                        {(p.objectives || p.description) ? (
                          <p className="text-slate-700 line-clamp-2 mt-0.5">{p.objectives || p.description}</p>
                        ) : (
                          <p className="text-slate-400 italic mt-0.5">Chưa nhập mục tiêu dự án.</p>
                        )}
                      </div>
                      {p.expectedBenefits && (
                        <div className="rounded-lg bg-blue-50/50 border border-blue-100 p-2">
                          <span className="text-[10px] font-bold uppercase text-blue-600 block">Lợi ích triển khai</span>
                          <p className="text-slate-700 line-clamp-2 mt-0.5">{p.expectedBenefits}</p>
                        </div>
                      )}
                      {p.actualOutcomes && (
                        <div className="rounded-lg bg-emerald-50/60 border border-emerald-100 p-2">
                          <span className="text-[10px] font-bold uppercase text-emerald-700 block">Kết quả đạt được</span>
                          <p className="text-slate-800 line-clamp-2 mt-0.5">{p.actualOutcomes}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {p.completionRating && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs">
                      <span className="font-semibold text-slate-600 flex items-center gap-1">
                        <Award className="w-3.5 h-3.5 text-[#0056B3]" />
                        Đánh giá:
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${COMPLETION_RATING_META[p.completionRating]?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {COMPLETION_RATING_META[p.completionRating]?.label || p.completionRating}
                        {p.completionScore !== undefined && p.completionScore !== null ? ` · ${p.completionScore}%` : ''}
                      </span>
                    </div>
                  )}

                  {/* Progress Bar */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold mb-1">
                      <span className="text-slate-500">Tiến độ dự án</span>
                      <span className="font-extrabold text-slate-900">{p.progressPercent}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0056B3] rounded-full transition-all duration-300"
                        style={{ width: `${p.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Task Counters */}
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center text-xs">
                    <div className="p-1.5 rounded-lg bg-slate-50">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase">Tổng việc</span>
                      <strong className="text-slate-900 font-extrabold">{p.totalTasks || 0}</strong>
                    </div>
                    <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-800">
                      <span className="block text-[10px] text-emerald-600 font-bold uppercase">Đã xong</span>
                      <strong className="font-extrabold">{p.completedTasks || 0}</strong>
                    </div>
                    <div className={`p-1.5 rounded-lg ${p.blockedTasks ? 'bg-red-50 text-red-800' : 'bg-slate-50 text-slate-600'}`}>
                      <span className="block text-[10px] text-slate-400 font-bold uppercase">Vướng mắc</span>
                      <strong className="font-extrabold">{p.blockedTasks || 0}</strong>
                    </div>
                  </div>
                </div>

                {/* Owner & Date & Actions */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Chủ trì: <strong className="text-slate-800">{p.ownerName}</strong></span>
                    <span>Hạn: <strong className="text-slate-800">{formatDateVN(p.dueDate, '-')}</strong></span>
                  </div>
                  {(p.departmentNames?.length || p.departmentName) && (
                    <div className="text-[11px] text-slate-500">
                      Bộ phận tham gia: <strong className="text-slate-700">
                        {p.departmentNames?.join(', ') || p.departmentName}
                      </strong>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      onClick={() => {
                        setFilterProjectId(p.id.toString());
                        setViewMode('kanban');
                      }}
                      className="text-xs font-bold text-[#0056B3] hover:underline flex items-center gap-1"
                    >
                      <span>{p.status === 'ACTIVE' ? 'Xem việc Kanban' : 'Xem Kanban (chỉ xem)'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canManageProject(p) && (p.status === 'PLANNING' || p.status === 'ON_HOLD') && (
                        <button
                          type="button"
                          onClick={() => void handleQuickUpdateProjectStatus(p, 'ACTIVE')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-[#0056B3] hover:bg-[#004494] rounded-lg transition shadow-2xs"
                        >
                          <Play className="w-3 h-3" />
                          <span>{p.status === 'ON_HOLD' ? 'Tiếp tục triển khai' : 'Triển khai'}</span>
                        </button>
                      )}
                      <button
                        onClick={() => void openProjectDetail(p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0056B3] border-1 border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-lg transition"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        {p.status === 'COMPLETED' ? 'Tổng kết & Đánh giá' : isDirectorOrAdmin ? 'Chi tiết & Đánh giá' : 'Chi tiết & Kết quả'}
                      </button>
                      {canManageProject(p) && <button
                        onClick={() => {
                          setEditingProject(p);
                          setProjectForm({
                            code: p.code,
                            name: p.name,
                            description: p.description || '',
                            objectives: p.objectives || p.description || '',
                            expectedBenefits: p.expectedBenefits || '',
                            actualOutcomes: p.actualOutcomes || '',
                            companyId: p.companyId || selectedCompany?.id || 1,
                            departmentId: p.departmentId || 0,
                            departmentIds: p.departmentIds?.length
                              ? p.departmentIds
                              : p.departmentId ? [p.departmentId] : [],
                            ownerEmployeeId: p.ownerEmployeeId || 0,
                            startDate: p.startDate ? new Date(p.startDate).toISOString().split('T')[0] : '',
                            dueDate: p.dueDate ? new Date(p.dueDate).toISOString().split('T')[0] : '',
                            priority: p.priority || 'MEDIUM',
                            status: p.status || 'PLANNING'
                          });
                          setShowProjectModal(true);
                        }}
                        className="px-2.5 py-1 text-xs font-semibold text-slate-600 border-1 border-slate-200 hover:bg-slate-100 rounded-lg transition"
                      >
                        Sửa dự án
                      </button>}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: TASK DETAIL & CHECKLIST (CASCADE PROGRESS) */}
      {/* ========================================================================= */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-blue-50/50 to-white">
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-md text-xs font-black uppercase ${selectedTask.priority === 'URGENT' ? 'bg-red-600 text-white' :
                  selectedTask.priority === 'HIGH' ? 'bg-rose-100 text-rose-800' :
                    selectedTask.priority === 'MEDIUM' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-800'
                  }`}>
                  {selectedTask.priority}
                </span>
                <span className="text-xs font-extrabold text-[#0056B3] bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-md">
                  {selectedTask.projectName || 'Công việc độc lập'}
                </span>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-sm font-bold transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div>
                <h2 className="text-base font-black text-slate-900 leading-snug">{selectedTask.title}</h2>
                {selectedTask.description && (
                  <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                    {selectedTask.description}
                  </p>
                )}
              </div>

              {/* Đánh dấu công việc hôm nay (báo cáo Trưởng phòng / BGĐ) */}
              <div className={`rounded-xl border p-3 space-y-2 ${
                selectedTask.isMarkedToday ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
                    <Sun className={`w-4 h-4 ${selectedTask.isMarkedToday ? 'text-amber-500' : 'text-slate-400'}`} />
                    <span>
                      {selectedTask.isMarkedToday
                        ? 'Đã đánh dấu là công việc thực hiện hôm nay'
                        : 'Chưa đánh dấu làm hôm nay'}
                    </span>
                  </div>
                  {canEditTask(selectedTask) && (
                    <button
                      type="button"
                      disabled={togglingTodayId === selectedTask.id}
                      onClick={() => void handleToggleTodayFocus(selectedTask, !selectedTask.isMarkedToday, todayNoteDraft)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        selectedTask.isMarkedToday
                          ? 'bg-white border border-amber-300 text-amber-800 hover:bg-amber-100'
                          : 'bg-amber-500 text-white hover:bg-amber-600'
                      }`}
                    >
                      {selectedTask.isMarkedToday ? 'Bỏ đánh dấu hôm nay' : 'Đánh dấu làm hôm nay'}
                    </button>
                  )}
                </div>
                {canEditTask(selectedTask) ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Ghi chú ngắn mục tiêu hôm nay (tùy chọn)..."
                      value={todayNoteDraft}
                      onChange={(e) => setTodayNoteDraft(e.target.value)}
                      maxLength={500}
                      className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                    />
                    {selectedTask.isMarkedToday && (
                      <button
                        type="button"
                        disabled={togglingTodayId === selectedTask.id}
                        onClick={() => void handleToggleTodayFocus(selectedTask, true, todayNoteDraft)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0056B3] text-white text-xs font-bold hover:bg-[#004494]"
                      >
                        Lưu ghi chú
                      </button>
                    )}
                  </div>
                ) : selectedTask.todayFocusNote ? (
                  <p className="text-xs text-amber-900">📌 {selectedTask.todayFocusNote}</p>
                ) : null}
              </div>

              {selectedTask.status === 'BLOCKED' && selectedTask.blockerReason && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                  <strong className="block mb-1 flex items-center gap-1 font-bold">
                    <AlertTriangle className="w-4 h-4 text-red-600" /> Lý do vướng mắc (Blocker):
                  </strong>
                  <span className="leading-relaxed">{selectedTask.blockerReason}</span>
                </div>
              )}

              <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
                <div>
                  <h3 className="text-xs font-black text-slate-900">
                    File hoặc link đính kèm {selectedTask.requireAttachment && <span className="text-red-600">(bắt buộc)</span>}
                  </h3>
                  {selectedTask.requireAttachment && !hasTaskAttachment(selectedTask) && (
                    <p className="mt-1 text-xs text-amber-700">
                      Cần đính kèm file hoặc link Drive trước khi chuyển task sang hoàn thành.
                    </p>
                  )}
                </div>
                {selectedTask.attachmentType === 'FILE' && selectedTask.attachmentName && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 p-2 text-xs">
                    <span className="truncate text-slate-700">{selectedTask.attachmentName}</span>
                    <button
                      type="button"
                      onClick={() => void handleDownloadTaskAttachment(selectedTask)}
                      className="shrink-0 font-semibold text-[#0056B3] hover:underline"
                    >
                      Tải xuống
                    </button>
                  </div>
                )}
                {selectedTask.attachmentType === 'LINK' && selectedTask.attachmentUrl && (
                  <a
                    href={selectedTask.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate text-xs font-semibold text-[#0056B3] hover:underline"
                  >
                    {selectedTask.attachmentName || 'Mở liên kết Google Drive'}
                  </a>
                )}
                {canEditTask(selectedTask) && (
                  <form onSubmit={handleSaveTaskAttachment} className="space-y-2">
                    <div className="flex gap-4 text-xs text-slate-700">
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="radio"
                          name="detailAttachmentMode"
                          checked={detailAttachmentMode === 'FILE'}
                          onChange={() => setDetailAttachmentMode('FILE')}
                        />
                        Tải file
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="radio"
                          name="detailAttachmentMode"
                          checked={detailAttachmentMode === 'LINK'}
                          onChange={() => setDetailAttachmentMode('LINK')}
                        />
                        Link Drive
                      </label>
                    </div>
                    {detailAttachmentMode === 'FILE' ? (
                      <input
                        type="file"
                        accept=".csv,.doc,.docx,.jpg,.jpeg,.pdf,.png,.ppt,.pptx,.txt,.xls,.xlsx"
                        onChange={event => setDetailAttachmentFile(event.target.files?.[0] || null)}
                        className="w-full text-xs text-slate-600 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-blue-50 file:text-[#0056B3] file:font-semibold"
                      />
                    ) : (
                      <input
                        type="url"
                        value={detailAttachmentLink}
                        onChange={event => setDetailAttachmentLink(event.target.value)}
                        placeholder="https://drive.google.com/..."
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                      />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingTaskAttachment}
                        className="rounded-lg bg-[#0056B3] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {savingTaskAttachment ? 'Đang tải...' : 'Lưu đính kèm'}
                      </button>
                      {hasTaskAttachment(selectedTask) &&
                        !(selectedTask.requireAttachment && selectedTask.status === 'DONE') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTaskAttachment()}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600"
                          >
                            Gỡ file/link
                          </button>
                        )}
                    </div>
                  </form>
                )}
              </section>

              {/* Checklist Section */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4 text-[#0056B3]" />
                    Danh mục Checklist các bước ({checklists.filter(c => c.isCompleted).length}/{checklists.length})
                  </h3>
                  <span className="text-[11px] text-slate-400">Tick chọn để tự động tăng tiến độ %</span>
                </div>

                {/* Checklist List */}
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                  {loadingDetail ? (
                    <div className="text-center py-4 text-xs text-slate-400">Đang tải checklist...</div>
                  ) : checklists.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 italic bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      Chưa có bước checklist nào. Thêm bước để phân rã công việc nhỏ hơn.
                    </div>
                  ) : (
                    checklists.map(c => (
                      <div
                        key={c.id}
                        onClick={canEditTask(selectedTask) ? () => handleToggleChecklist(c.id) : undefined}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border transition-all ${canEditTask(selectedTask) ? 'cursor-pointer' : 'cursor-default'
                          } ${c.isCompleted
                            ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                          }`}
                      >
                        {c.isCompleted ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className={`text-xs font-bold flex-1 ${c.isCompleted ? 'line-through text-slate-400 font-normal' : ''}`}>
                          {c.itemTitle}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Step Input */}
                {canEditTask(selectedTask) && <form onSubmit={handleAddChecklist} className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Thêm bước checklist mới..."
                    value={newChecklistTitle}
                    onChange={(e) => setNewChecklistTitle(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold rounded-xl transition shadow-xs"
                  >
                    Thêm bước
                  </button>
                </form>}
              </div>

              {/* Assignee & Dates */}
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-400 block text-[11px] font-medium">Người làm chính:</span>
                  <span className="font-extrabold text-slate-800">{selectedTask.assigneeName}</span>
                  {selectedTask.backupName && (
                    <span className="block text-[11px] text-amber-700 mt-0.5">Dự phòng: {selectedTask.backupName}</span>
                  )}
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-slate-400 block text-[11px] font-medium">Hạn chót hoàn thành:</span>
                  <span className={`font-extrabold ${selectedTask.isOverdue ? 'text-red-600 font-black' : 'text-slate-800'}`}>
                    {formatDateVN(selectedTask.dueDate, '-')}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50/70 flex justify-end gap-2">
              {canEditTask(selectedTask) && <button
                onClick={() => {
                  openEditTaskModal(selectedTask);
                  setSelectedTask(null);
                }}
                className="px-4 py-2 border border-slate-200 bg-white text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-50 transition"
              >
                Chỉnh sửa công việc
              </button>}
              <button
                onClick={() => setSelectedTask(null)}
                className="px-4 py-2 bg-slate-800 text-white text-xs font-bold rounded-xl hover:bg-slate-900 transition"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: BLOCKER REASON POPUP */}
      {/* ========================================================================= */}
      {showBlockerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 border border-red-200">
            <div className="flex items-center gap-2 text-red-600 font-extrabold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>Báo Cờ Vướng Mắc (Blocker)</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Vui lòng nêu rõ lý do hoặc điểm nghẽn khiến công việc bị tạm dừng để Trưởng bộ phận hỗ trợ tháo gỡ kịp thời:
            </p>
            <textarea
              rows={3}
              placeholder="VD: Thiếu tài liệu đề thi từ khối chuyên môn / Chưa duyệt kinh phí mua giáo cụ..."
              value={blockerReason}
              onChange={(e) => setBlockerReason(e.target.value)}
              className="w-full p-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowBlockerModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSubmitBlocker}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl transition shadow-xs"
              >
                Xác nhận Blocker
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: CREATE / EDIT TASK */}
      {/* ========================================================================= */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900">
                {editingTask ? 'Cập nhật Đầu việc' : 'Tạo Công Việc Mới'}
              </h3>
              <button
                onClick={() => setShowTaskModal(false)}
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Tiêu đề công việc *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Soạn giáo án mẫu Khóa toán trí tuệ hè"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold transition"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Thuộc Dự án</label>
                  <select
                    value={taskForm.projectId}
                    onChange={(e) => {
                      const projectId = Number(e.target.value);
                      setTaskForm(current => ({
                        ...current,
                        projectId,
                        deliverableId: 0,
                        requirementItemId: 0,
                        ...(isSelfScope && projectId === 0
                          ? { assigneeId: 0, backupAssigneeId: 0, departmentId: user?.departmentId || 0 }
                          : {})
                      }));
                    }}
                    disabled={lockTaskProjectFields}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  >
                    <option value={0}>{isSelfScope ? 'Công việc cá nhân (không thuộc dự án)' : '-- Không thuộc dự án --'}</option>
                    {taskProjectOptions.map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Mức độ ưu tiên</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition font-bold"
                  >
                    <option value="LOW">Thấp (LOW)</option>
                    <option value="MEDIUM">Trung bình (MEDIUM)</option>
                    <option value="HIGH">Cao (HIGH)</option>
                    <option value="URGENT">Khẩn cấp (URGENT)</option>
                  </select>
                </div>
              </div>

              {projects.find(project => project.id === taskForm.projectId)?.useDeliverables && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Hạng mục bàn giao (không bắt buộc)</label>
                  <select
                    value={taskForm.deliverableId}
                    disabled={lockTaskProjectFields}
                    onChange={(e) => {
                      const deliverableId = Number(e.target.value);
                      const deliverable = taskDeliverables.find(item => item.id === deliverableId);
                      setTaskForm({
                        ...taskForm,
                        deliverableId,
                        requirementItemId: deliverable?.requirementItemId || taskForm.requirementItemId
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  >
                    <option value={0}>Không cần bàn giao</option>
                    {taskDeliverables.map(item => (
                      <option key={item.id} value={item.id}>{item.title} ({item.departmentName || 'Bộ phận'})</option>
                    ))}
                  </select>
                </div>
              )}

              <div className={`grid ${isSelfScope && taskForm.projectId === 0 ? 'grid-cols-1' : 'grid-cols-2'} gap-3`}>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Người làm chính *</label>
                  {isSelfScope && taskForm.projectId === 0 ? (
                    <div className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-bold text-slate-700">
                      {user?.fullName || 'Bạn'} (tự giao cho bản thân)
                    </div>
                  ) : (
                    <select
                      required
                      value={taskForm.assigneeId}
                      onChange={(e) => {
                        const assigneeId = Number(e.target.value);
                        const assignee = taskAssigneeOptions.find(employee => employee.id === assigneeId);
                        setTaskForm(current => ({
                          ...current,
                          assigneeId,
                          departmentId: assignee?.departmentId || current.departmentId
                        }));
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold transition"
                    >
                      <option value={0}>-- Chọn nhân sự --</option>
                      {taskAssigneeOptions.map(e => (
                        <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                      ))}
                    </select>
                  )}
                </div>

                {!(isSelfScope && taskForm.projectId === 0) && (
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Người dự phòng (Backup)</label>
                    <select
                      value={taskForm.backupAssigneeId}
                      onChange={(e) => setTaskForm({ ...taskForm, backupAssigneeId: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                    >
                      <option value={0}>-- Không có --</option>
                      {taskAssigneeOptions.map(e => (
                        <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {taskRequirements.length > 0 && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Yêu cầu công việc liên quan</label>
                  <select
                    value={taskForm.requirementItemId}
                    disabled={lockTaskProjectFields}
                    onChange={(e) => setTaskForm({ ...taskForm, requirementItemId: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  >
                    <option value={0}>-- Không gắn yêu cầu --</option>
                    {taskRequirements.map(item => (
                      <option key={item.id} value={item.id}>{item.requirementTitle}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Hạn chót hoàn thành (Due Date) *</label>
                <DateInput
                  required
                  value={taskForm.dueDate || ''}
                  onChange={(val) => setTaskForm({ ...taskForm, dueDate: val })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-semibold transition"
                />
              </div>

              <div>
                <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taskForm.requireAttachment}
                    onChange={event => setTaskForm({ ...taskForm, requireAttachment: event.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0056B3] focus:ring-[#0056B3]"
                  />
                  <span>
                    <span className="block text-sm font-bold text-slate-800">Yêu cầu file hoặc link đính kèm</span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Người thực hiện có thể cập nhật checklist bình thường; cần đính kèm trước khi hoàn thành task.
                    </span>
                  </span>
                </label>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={taskForm.markForToday}
                    onChange={event => setTaskForm({ ...taskForm, markForToday: event.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>
                    <span className="block text-sm font-bold text-amber-900">Đánh dấu là công việc làm hôm nay</span>
                    <span className="mt-0.5 block text-xs text-amber-800/80">
                      Hiển thị trong báo cáo công việc hôm nay để Trưởng phòng và Ban Giám Đốc theo dõi tiến độ trong ngày.
                    </span>
                  </span>
                </label>
                {taskForm.markForToday && (
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="Ghi chú ngắn mục tiêu cần làm hôm nay (tùy chọn)..."
                    value={taskForm.todayFocusNote}
                    onChange={(e) => setTaskForm({ ...taskForm, todayFocusNote: e.target.value })}
                    className="w-full px-3 py-1.5 bg-white border border-amber-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mô tả chi tiết</label>
                <textarea
                  rows={2}
                  placeholder="Mô tả yêu cầu đầu ra của công việc..."
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTaskModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-slate-700 font-bold hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingTask}
                  className="px-5 py-2 bg-[#0056B3] hover:bg-[#004494] text-white font-bold rounded-xl disabled:opacity-50 transition shadow-xs"
                >
                  {savingTask ? 'Đang lưu...' : 'Lưu công việc'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: CREATE / EDIT PROJECT */}
      {/* ========================================================================= */}
      {showProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900">
                {editingProject ? 'Cập nhật Dự án' : 'Khởi tạo Dự án Mới'}
              </h3>
              <button
                onClick={() => setShowProjectModal(false)}
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Mã dự án *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: PRJ-SUMMER26"
                    value={projectForm.code}
                    onChange={(e) => setProjectForm({ ...projectForm, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold uppercase transition"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Trạng thái dự án</label>
                  <select
                    value={projectForm.status}
                    onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold transition"
                  >
                    <option value="PLANNING">Lập kế hoạch (PLANNING)</option>
                    <option value="ACTIVE">Đang triển khai (ACTIVE)</option>
                    <option value="ON_HOLD">Tạm dừng (ON_HOLD)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Mức độ ưu tiên</label>
                  <select
                    value={projectForm.priority}
                    onChange={(e) => setProjectForm({ ...projectForm, priority: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold transition"
                  >
                    <option value="LOW">Thấp (LOW)</option>
                    <option value="MEDIUM">Trung bình (MEDIUM)</option>
                    <option value="HIGH">Cao (HIGH)</option>
                    <option value="CRITICAL">Tối quan trọng (CRITICAL)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Tên dự án / Kế hoạch *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Chiến dịch Tuyển sinh Khóa hè Superbrain 2026"
                  value={projectForm.name}
                  onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold transition"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Bộ phận tham gia dự án *</label>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 space-y-1.5">
                  {safeDepartments.map(department => (
                    <label key={department.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={projectForm.departmentIds.includes(department.id)}
                        disabled={!canManageProjects && department.id === projectForm.departmentId}
                        onChange={(event) => setProjectForm(current => {
                          const nextDepartmentIds = event.target.checked
                            ? Array.from(new Set([...current.departmentIds, department.id]))
                            : current.departmentIds.filter(id => id !== department.id);
                          if (!canManageProjects) return { ...current, departmentIds: nextDepartmentIds };
                          const currentOwner = safeEmployees.find(employee => employee.id === current.ownerEmployeeId);
                          const nextOwner = currentOwner && nextDepartmentIds.includes(currentOwner.departmentId || 0)
                            ? currentOwner
                            : safeEmployees.find(employee => nextDepartmentIds.includes(employee.departmentId || 0));
                          return {
                            ...current,
                            departmentIds: nextDepartmentIds,
                            departmentId: nextOwner?.departmentId || nextDepartmentIds[0] || 0,
                            ownerEmployeeId: nextOwner?.id || 0
                          };
                        })}
                        className="h-4 w-4 rounded border-slate-300 text-[#0056B3] focus:ring-[#0056B3]"
                      />
                      <span className="text-xs font-medium text-slate-700">{department.name}</span>
                    </label>
                  ))}
                  {safeDepartments.length === 0 && (
                    <p className="px-2 py-1.5 text-xs text-slate-500">Không có bộ phận khả dụng.</p>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {!canManageProjects
                    ? 'Bộ phận của bạn luôn tham gia dự án; có thể chọn thêm các bộ phận khác.'
                    : 'Chọn ít nhất một bộ phận; bộ phận của người chủ trì phải nằm trong danh sách.'}
                </p>
              </div>

              {!canManageProjects ? (
                <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs text-blue-900">
                  <p><strong>Chủ dự án:</strong> {user?.fullName}</p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Người chủ trì dự án (Owner) *</label>
                    <select
                      required
                      value={projectForm.ownerEmployeeId}
                      onChange={(e) => {
                        const ownerEmployeeId = Number(e.target.value);
                        const owner = safeEmployees.find(employee => employee.id === ownerEmployeeId);
                        setProjectForm(current => ({
                          ...current,
                          ownerEmployeeId,
                          departmentId: owner?.departmentId || current.departmentId
                        }));
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white font-bold transition"
                    >
                      <option value={0}>-- Chọn người phụ trách --</option>
                      {safeEmployees
                        .filter(employee => projectForm.departmentIds.includes(employee.departmentId || 0))
                        .map(e => (
                          <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                        ))}
                    </select>
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Ngày bắt đầu *</label>
                  <DateInput
                    required
                    value={projectForm.startDate || ''}
                    onChange={(val) => setProjectForm({ ...projectForm, startDate: val })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Ngày kết thúc *</label>
                  <DateInput
                    required
                    value={projectForm.dueDate || ''}
                    onChange={(val) => setProjectForm({ ...projectForm, dueDate: val })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mục tiêu dự án *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Dự án cần đạt những mục tiêu định lượng / định tính cụ thể nào?"
                  value={projectForm.objectives}
                  onChange={(e) => setProjectForm({ ...projectForm, objectives: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Lợi ích khi triển khai *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Giá trị mang lại cho hội sở / doanh nghiệp (doanh thu, tiết kiệm chi phí/thời gian, chất lượng...)"
                  value={projectForm.expectedBenefits}
                  onChange={(e) => setProjectForm({ ...projectForm, expectedBenefits: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mô tả phạm vi bổ sung</label>
                <textarea
                  rows={2}
                  placeholder="Phạm vi, đầu mối phối hợp hoặc lưu ý thêm..."
                  value={projectForm.description}
                  onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                />
              </div>

              {editingProject && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kết quả thực tế đạt được (tổng kết tạm thời)</label>
                  <textarea
                    rows={2}
                    placeholder="Cập nhật kết quả thực tế đã đạt được cho tới hiện tại..."
                    value={projectForm.actualOutcomes}
                    onChange={(e) => setProjectForm({ ...projectForm, actualOutcomes: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0056B3] focus:border-[#0056B3] focus:bg-white transition"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProjectModal(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-slate-700 font-bold hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingProject}
                  className="px-5 py-2 bg-[#0056B3] hover:bg-[#004494] text-white font-bold rounded-xl disabled:opacity-50 transition shadow-xs"
                >
                  {savingProject ? 'Đang lưu...' : 'Lưu dự án'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {(projectDetail || loadingProjectDetail) && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-blue-50/60 to-white">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-black text-slate-900">
                    {projectDetail?.project.name || 'Đang tải dự án...'}
                  </h2>
                  {projectDetail && (
                    <>
                      <span
                        title={`Mã trạng thái: ${projectDetail.project.status}`}
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getProjectStatusMeta(projectDetail.project.status).badgeClass}`}
                      >
                        {getProjectStatusMeta(projectDetail.project.status).label}
                      </span>
                      {canManageProject(projectDetail.project) &&
                        (projectDetail.project.status === 'PLANNING' || projectDetail.project.status === 'ON_HOLD') && (
                          <button
                            type="button"
                            onClick={() => void handleQuickUpdateProjectStatus(projectDetail.project, 'ACTIVE')}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0056B3] hover:bg-[#004494] text-white transition"
                          >
                            <Play className="w-3 h-3" />
                            <span>{projectDetail.project.status === 'ON_HOLD' ? 'Tiếp tục triển khai' : 'Bắt đầu triển khai'}</span>
                          </button>
                        )}
                    </>
                  )}
                </div>
                {projectDetail && (
                  <p className="text-xs text-slate-500 mt-1">
                    {projectDetail.project.code} · Chủ trì: <strong>{projectDetail.owner?.fullName || '-'}</strong> · Thời gian: {formatDateVN(projectDetail.project.startDate)} → {formatDateVN(projectDetail.project.dueDate)}
                  </p>
                )}
              </div>
              <button
                onClick={() => setProjectDetail(null)}
                className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-slate-100 text-slate-500"
                aria-label="Đóng chi tiết dự án"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingProjectDetail || !projectDetail ? (
              <div className="p-10 text-center text-sm text-slate-500">Đang tải hồ sơ dự án...</div>
            ) : (
              <div className="p-5 overflow-y-auto space-y-5">
                {/* 1. Chỉ số đo lường tự động */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">Tiến độ công việc</span>
                    <strong className="text-lg font-black text-[#0056B3]">
                      {projectDetail.completedTasks ?? 0}/{projectDetail.totalTasks ?? 0} việc
                    </strong>
                    <span className="text-[11px] text-slate-500 block">
                      Tỉ lệ hoàn thành: <b>{projectDetail.doneRatePercent ?? projectDetail.project.progressPercent}%</b>
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">Đúng hạn công việc</span>
                    <strong className="text-lg font-black text-emerald-700">
                      {projectDetail.onTimeTasksCount ?? 0} đúng hạn
                    </strong>
                    <span className="text-[11px] text-slate-500 block">
                      Đang trễ hạn: <b className={(projectDetail.overdueTasksCount ?? 0) > 0 ? 'text-red-600' : ''}>{projectDetail.overdueTasksCount ?? 0}</b>
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[11px] font-bold uppercase text-slate-500 block">Trạng thái tiến độ</span>
                    <strong className={`text-sm font-black block mt-1 ${projectDetail.scheduleStatus === 'DELAYED' ? 'text-red-600' : 'text-emerald-700'}`}>
                      {projectDetail.scheduleStatus === 'ON_TIME' ? 'Hoàn thành đúng hạn' :
                        projectDetail.scheduleStatus === 'DELAYED' ? 'Quá hạn kế hoạch' : 'Đúng tiến độ'}
                    </strong>
                    {projectDetail.project.completedAtUtc && (
                      <span className="text-[11px] text-slate-500 block">
                        Đóng ngày: {formatDateVN(projectDetail.project.completedAtUtc)}
                      </span>
                    )}
                  </div>
                  <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3">
                    <span className="text-[11px] font-bold uppercase text-[#0056B3] block">Mức độ hoàn thành</span>
                    {projectDetail.project.completionRating ? (
                      <>
                        <strong className="text-lg font-black text-[#0056B3]">
                          {projectDetail.project.completionScore ?? 0}%
                        </strong>
                        <span className="text-[11px] font-bold text-slate-700 block">
                          {COMPLETION_RATING_META[projectDetail.project.completionRating]?.label || projectDetail.project.completionRating}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-slate-500 block mt-1">Chưa đánh giá chính thức</span>
                    )}
                  </div>
                </div>

                {/* 2. Mục tiêu & Lợi ích khi triển khai */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                    <h3 className="text-xs font-black uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-[#0056B3]" />
                      Mục tiêu dự án
                    </h3>
                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {projectDetail.project.objectives || projectDetail.project.description || 'Chưa cập nhật mục tiêu dự án.'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 space-y-1.5">
                    <h3 className="text-xs font-black uppercase tracking-wide text-[#0056B3] flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-[#0056B3]" />
                      Lợi ích khi triển khai
                    </h3>
                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {projectDetail.project.expectedBenefits || 'Chưa cập nhật lợi ích kỳ vọng của dự án.'}
                    </p>
                  </div>
                </div>

                {/* 3. Kết quả đạt được & Đánh giá mức độ hoàn thành */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wide text-emerald-900 flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-emerald-700" />
                      Kết quả đạt được & Đánh giá sau dự án
                    </h3>
                    {isDirectorOrAdmin && projectDetail.project.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => setShowReviewEditor(v => !v)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#0056B3] text-white hover:bg-[#004494] transition"
                      >
                        {showReviewEditor
                          ? 'Thu gọn form đánh giá'
                          : projectDetail.project.completionRating
                            ? 'Chỉnh sửa đánh giá'
                            : 'Đánh giá & Kết thúc dự án'}
                      </button>
                    )}
                  </div>

                  {projectDetail.project.actualOutcomes || projectDetail.project.completionRating ? (
                    <div className="space-y-3 bg-white rounded-xl border border-emerald-100 p-3.5 text-sm">
                      <div>
                        <span className="text-xs font-bold text-slate-500 block mb-1">Kết quả đạt được thực tế:</span>
                        <p className="text-slate-800 whitespace-pre-line leading-relaxed">
                          {projectDetail.project.actualOutcomes || 'Chưa có báo cáo kết quả.'}
                        </p>
                      </div>
                      {projectDetail.project.completionRating && (
                        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${COMPLETION_RATING_META[projectDetail.project.completionRating]?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                              {COMPLETION_RATING_META[projectDetail.project.completionRating]?.label || projectDetail.project.completionRating}
                            </span>
                            <span className="text-xs font-extrabold text-slate-900">
                              Điểm hoàn thành: {projectDetail.project.completionScore ?? 0}%
                            </span>
                          </div>
                          {projectDetail.evaluatedByName && (
                            <span className="text-xs text-slate-500">
                              Đánh giá bởi <strong>{projectDetail.evaluatedByName}</strong>
                              {projectDetail.project.evaluatedAtUtc ? ` (${formatDateVN(projectDetail.project.evaluatedAtUtc)})` : ''}
                            </span>
                          )}
                        </div>
                      )}
                      {projectDetail.project.evaluationNotes && (
                        <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                          <strong>Nhận xét đánh giá:</strong> {projectDetail.project.evaluationNotes}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      Dự án chưa có báo cáo kết quả thực tế và đánh giá mức độ hoàn thành.
                    </p>
                  )}

                  {/* Form cập nhật kết quả dành cho Chủ dự án / HR khi dự án đang chạy */}
                  {!isClosedProject(projectDetail.project) && !showReviewEditor && canManageProject(projectDetail.project) && (
                    <form onSubmit={handleSaveProjectOutcomes} className="space-y-2 pt-2 border-t border-emerald-200/70">
                      <label className="text-xs font-bold text-slate-700 block">
                        Báo cáo Kết quả đạt được (trước khi nghiệm thu)
                      </label>
                      <textarea
                        rows={2}
                        value={outcomesDraft}
                        onChange={(e) => setOutcomesDraft(e.target.value)}
                        placeholder="Tổng hợp số liệu, kết quả thực tế dự án đã đạt được..."
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingOutcomes}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                        >
                          {savingOutcomes ? 'Đang lưu...' : 'Lưu báo cáo kết quả'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Form Kết thúc & Đánh giá dành cho Giám đốc / Admin */}
                  {isDirectorOrAdmin && showReviewEditor && projectDetail.project.status !== 'CANCELLED' && (
                    <form onSubmit={handleCompleteAndReviewProject} className="space-y-3 pt-3 border-t border-emerald-200 bg-white rounded-xl p-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">Xếp loại mức độ hoàn thành *</label>
                          <select
                            value={reviewForm.completionRating}
                            onChange={(e) => setReviewForm({ ...reviewForm, completionRating: e.target.value })}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                          >
                            <option value="EXCEEDED">Vượt mục tiêu (EXCEEDED)</option>
                            <option value="ACHIEVED">Đạt mục tiêu (ACHIEVED)</option>
                            <option value="PARTIAL">Đạt một phần (PARTIAL)</option>
                            <option value="NOT_ACHIEVED">Chưa đạt (NOT_ACHIEVED)</option>
                          </select>
                        </div>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">Điểm mức độ hoàn thành (0–100%) *</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            required
                            value={reviewForm.completionScore}
                            onChange={(e) => setReviewForm({ ...reviewForm, completionScore: Number(e.target.value) })}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                          />
                        </div>
                      </div>
                      <div className="text-xs">
                        <label className="font-bold text-slate-700 block mb-1">Kết quả đạt được khi kết thúc *</label>
                        <textarea
                          rows={3}
                          required
                          value={reviewForm.actualOutcomes}
                          onChange={(e) => setReviewForm({ ...reviewForm, actualOutcomes: e.target.value })}
                          placeholder="Ghi rõ kết quả thực tế đạt được sau khi triển khai dự án..."
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div className="text-xs">
                        <label className="font-bold text-slate-700 block mb-1">Nhận xét đánh giá chi tiết</label>
                        <textarea
                          rows={2}
                          value={reviewForm.evaluationNotes}
                          onChange={(e) => setReviewForm({ ...reviewForm, evaluationNotes: e.target.value })}
                          placeholder="Điểm làm tốt, điểm cần rút kinh nghiệm hoặc đề xuất tiếp theo..."
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                      </div>
                      {projectDetail.project.status !== 'COMPLETED' && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={reviewForm.markCompleted}
                            onChange={(e) => setReviewForm({ ...reviewForm, markCompleted: e.target.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-[#0056B3]"
                          />
                          Đánh dấu dự án Đã hoàn thành (COMPLETED)
                        </label>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowReviewEditor(false)}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          disabled={savingReview}
                          className="px-4 py-2 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold disabled:opacity-50"
                        >
                          {savingReview ? 'Đang lưu...' : 'Lưu đánh giá & Nghiệm thu'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* 4. Tệp đính kèm từ các công việc */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <h3 className="font-extrabold text-sm text-slate-900">File đính kèm theo công việc</h3>
                    <p className="text-xs text-slate-500 mt-1">Danh sách chỉ xem; file được thêm hoặc thay đổi trong task.</p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-[#0056B3] bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-lg">
                    {projectAttachments.length} tệp
                  </span>
                </div>

                {projectAttachments.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center text-sm text-slate-500">
                    Dự án chưa có file đính kèm trong các task.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {projectAttachments.map(task => (
                      <article key={task.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-white">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{task.title}</p>
                          <p className="text-xs text-slate-500 mt-1">
                            {task.attachmentType === 'LINK' ? 'Google Drive' : 'File'} · {task.attachmentName || 'Tệp đính kèm'}
                          </p>
                        </div>
                        {task.attachmentType === 'LINK' && task.attachmentUrl ? (
                          <a
                            href={task.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-[#0056B3] bg-blue-50 hover:bg-blue-100"
                          >
                            Mở link
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDownloadTaskAttachment(task)}
                            className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold text-[#0056B3] bg-blue-50 hover:bg-blue-100"
                          >
                            Tải file
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
