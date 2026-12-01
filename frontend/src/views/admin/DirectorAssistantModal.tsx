import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { Company, Department, Employee, TaskItem } from '../../types';
import {
  Bot,
  Building2,
  CalendarDays,
  CircleAlert,
  Clock3,
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  Send,
  Sparkles,
  UserRound,
  X
} from 'lucide-react';

interface DirectorAssistantModalProps {
  companies: Company[];
  selectedCompany: Company | null;
  onClose: () => void;
}

interface AssistantData {
  tasks: TaskItem[];
  employees: Employee[];
  departments: Department[];
}

interface DepartmentSummary {
  key: number | string;
  name: string;
  activeTasks: number;
  averageProgress: number;
  blockedTasks: number;
  overdueTasks: number;
}

interface AssistantConversationContext {
  type: 'employee' | 'department';
  id: number;
  label: string;
}

interface QuestionSuggestion {
  label: string;
  question: string;
}

interface AssistantAnswer {
  summary: string;
  tasks: TaskItem[];
  departmentSummaries: DepartmentSummary[];
  metrics: Array<{ label: string; value: string }>;
  employeeOptions?: Employee[];
  departmentOptions?: Department[];
  context: AssistantConversationContext | null;
}

interface AssistantMessage {
  id: number;
  question: string;
  answer: AssistantAnswer;
}

const normalize = (value: string) => value
  .toLocaleLowerCase('vi')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const tokenize = (value: string) => normalize(value).split(' ').filter(Boolean);

const employeeQuestionStopWords = new Set([
  'nhan', 'vien', 'nhanvien', 'ma', 'nv', 'dang', 'lam', 'gi', 'khi', 'nao',
  'xong', 'tien', 'do', 'cua', 'anh', 'chi', 'ban', 'em', 'co', 'con', 'viec',
  'nhiem', 'vu', 'phu', 'trach', 'hoi', 'giup', 'cho', 'toi', 'cac', 'theo',
  'tinh', 'trang', 'han', 'qua', 'tre', 'sap', 'den', 'va', 'la', 'ai', 'mot',
  'nguoi', 'nhung', 'hay', 'bao', 'nhieu', 'tuan', 'thang', 'hom', 'nay',
  'cong', 'tong', 'quan', 'deadline', 'hoan', 'thanh', 'tat', 'vuong', 'nghen'
]);

const departmentQuestionStopWords = new Set([
  'phong', 'ban', 'bo', 'phan', 'cua', 'dang', 'co', 'con', 'viec', 'tien',
  'do', 'nao', 'nhung', 'theo', 'toi', 'tu', 'thang', 'ngay', 'qua', 'han',
  'sap', 'den', 'tre', 'gi', 'la', 'kiem', 'tra', 've', 'bao', 'nhieu', 'mot',
  'dang', 'cong', 'tong', 'quan', 'deadline', 'hoan', 'thanh', 'tat', 'vuong', 'nghen'
]);

const findEmployeeMatches = (question: string, employees: Employee[]) => {
  const normalizedQuestion = normalize(question);
  const codeMatches = employees.filter(employee => {
    const employeeCode = normalize(employee.employeeCode);
    return employeeCode.length > 2 && normalizedQuestion.includes(employeeCode);
  });
  if (codeMatches.length > 0) return codeMatches;

  const exactMatches = employees.filter(employee => {
    const fullName = normalize(employee.fullName);
    const shortName = normalize(employee.fullName.replace(/\s*\([^)]*\)\s*$/, ''));
    return (fullName.length > 2 && normalizedQuestion.includes(fullName))
      || (shortName.length > 2 && normalizedQuestion.includes(shortName));
  });
  if (exactMatches.length > 0) return exactMatches;

  const queryTokens = tokenize(normalizedQuestion)
    .filter(token => token.length > 2 && !employeeQuestionStopWords.has(token));
  if (queryTokens.length === 0) return [];

  const rankedMatches = employees.map(employee => {
    const nameTokens = tokenize(employee.fullName.replace(/\s*\([^)]*\)\s*$/, ''));
    const score = queryTokens.reduce((total, token) => (
      total + (nameTokens.includes(token) || token.length >= 3
        && nameTokens.some(nameToken => nameToken.startsWith(token)) ? 1 : 0)
    ), 0);
    return { employee, score };
  });
  const highestScore = Math.max(0, ...rankedMatches.map(match => match.score));
  return highestScore === 0
    ? []
    : rankedMatches.filter(match => match.score === highestScore).map(match => match.employee);
};

const findDepartmentMatches = (question: string, departments: Department[]) => {
  const normalizedQuestion = normalize(question);
  const exactMatches = departments.filter(department => {
    const name = normalize(department.name);
    return name.length > 2 && normalizedQuestion.includes(name);
  });
  if (exactMatches.length > 0) return exactMatches;

  const queryTokens = tokenize(normalizedQuestion)
    .filter(token => token.length > 2 && !departmentQuestionStopWords.has(token));
  if (queryTokens.length === 0) return [];

  const rankedMatches = departments.map(department => {
    const nameTokens = tokenize(department.name);
    const score = queryTokens.reduce((total, token) => (
      total + (nameTokens.includes(token) || token.length >= 3
        && nameTokens.some(nameToken => nameToken.startsWith(token)) ? 1 : 0)
    ), 0);
    return { department, score };
  });
  const highestScore = Math.max(0, ...rankedMatches.map(match => match.score));
  const hasDepartmentCue = normalizedQuestion.includes('phong ') || normalizedQuestion.includes('bo phan');
  const hasSpecificSingleToken = queryTokens.some(token => token.length >= 5);
  return highestScore === 0 || (!hasDepartmentCue && highestScore < 2 && !hasSpecificSingleToken)
    ? []
    : rankedMatches.filter(match => match.score === highestScore).map(match => match.department);
};

const isBlockedQuestion = (question: string) =>
  ['blocker', 'vuong', 'nghen', 'tac nghen', 'bi tac', 'mac ket', 'bi ket', 'bi chan', 'dang bi can tro', 'kho khan']
    .some(keyword => question.includes(keyword));

const isOverdueQuestion = (question: string) =>
  ['qua han', 'tre han', 'tre tien do', 'cham tien do', 'qua deadline', 'tre', 'cham deadline']
    .some(keyword => question.includes(keyword));

const isDueSoonQuestion = (question: string) =>
  ['sap den han', 'sap toi han', 'han sap toi', 'sap het han', 'gan den han', 'deadline', '7 ngay toi', 'tuan toi', 'trong tuan']
    .some(keyword => question.includes(keyword));

const isCompletedQuestion = (question: string) =>
  ['da hoan thanh', 'hoan thanh', 'hoan tat', 'da xong', 'xong roi', 'xong chua'].some(keyword => question.includes(keyword));

const isInProgressQuestion = (question: string) =>
  ['dang thuc hien', 'dang lam', 'dang trien khai', 'dang xu ly', 'in progress'].some(keyword => question.includes(keyword));

const isBacklogQuestion = (question: string) =>
  ['backlog', 'viec ton dong', 'cho xu ly', 'chua bat dau'].some(keyword => question.includes(keyword));

const isDepartmentOverviewQuestion = (question: string) =>
  ['cac phong ban', 'theo phong ban', 'tung phong ban', 'phong ban nao dang co viec']
    .some(keyword => question.includes(keyword));

const isGlobalQuestion = (question: string) =>
  ['tong quan', 'toan chuoi', 'tat ca hoi so', 'toan bo cong viec'].some(keyword => question.includes(keyword))
  || isDepartmentOverviewQuestion(question);

const questionTemplates: QuestionSuggestion[] = [
  { label: 'Tổng quan tiến độ', question: 'Tổng quan tiến độ công việc' },
  { label: 'Công việc đang vướng', question: 'Công việc nào đang bị vướng?' },
  { label: 'Công việc quá hạn', question: 'Việc nào đang quá hạn?' },
  { label: 'Việc sắp đến hạn', question: 'Việc nào sắp đến hạn trong 7 ngày tới?' },
  { label: 'Việc đang thực hiện', question: 'Những công việc nào đang được thực hiện?' },
  { label: 'Việc chờ duyệt', question: 'Công việc nào đang chờ duyệt?' },
  { label: 'Việc đã hoàn thành', question: 'Những công việc nào đã hoàn thành?' },
  { label: 'Tiến độ theo phòng ban', question: 'Tiến độ theo từng phòng ban?' }
];

const getQuestionSuggestions = (
  input: string,
  employees: Employee[],
  departments: Department[]
): QuestionSuggestion[] => {
  const normalizedInput = normalize(input);
  if (normalizedInput.length < 2) return [];

  const suggestions: QuestionSuggestion[] = [];
  const matchedEmployees = findEmployeeMatches(input, employees);
  const matchedDepartments = findDepartmentMatches(input, departments);
  const asksAboutEmployee = ['nhan vien', 'nhan su', 'ma nv'].some(term => normalizedInput.includes(term));
  const asksAboutDepartment = ['phong ', 'bo phan'].some(term => normalizedInput.includes(term));

  if (asksAboutEmployee && matchedEmployees.length === 0) {
    employees.slice(0, 5).forEach(employee => {
      suggestions.push({
        label: `${employee.fullName} • ${employee.employeeCode}`,
        question: `Nhân viên ${employee.fullName} (${employee.employeeCode}) đang làm gì?`
      });
    });
  } else if (asksAboutDepartment && matchedDepartments.length === 0) {
    departments.slice(0, 5).forEach(department => {
      suggestions.push({
        label: department.name,
        question: `Tiến độ công việc phòng ${department.name}?`
      });
    });
  } else if (matchedEmployees.length > 0) {
    matchedEmployees.slice(0, 4).forEach(employee => {
      const employeeRef = `${employee.fullName} (${employee.employeeCode})`;
      suggestions.push(
        { label: `Công việc của ${employee.fullName}`, question: `Nhân viên ${employeeRef} đang làm gì?` },
        { label: `Việc quá hạn của ${employee.fullName}`, question: `Việc nào quá hạn của nhân viên ${employeeRef}?` },
        { label: `Khi nào ${employee.fullName} xong việc?`, question: `Khi nào nhân viên ${employeeRef} hoàn thành công việc?` }
      );
    });
  } else if (matchedDepartments.length > 0) {
    matchedDepartments.slice(0, 4).forEach(department => {
      suggestions.push(
        { label: `Tiến độ ${department.name}`, question: `Tiến độ công việc phòng ${department.name}?` },
        { label: `Việc vướng của ${department.name}`, question: `Phòng ${department.name} có công việc nào đang bị vướng?` }
      );
    });
  }

  if (suggestions.length > 0) {
    return suggestions.filter((suggestion, index) =>
      suggestions.findIndex(item => item.question === suggestion.question) === index
    ).slice(0, 6);
  }

  const inputTokens = tokenize(normalizedInput).filter(token => token.length > 2);
  const matchingTemplates = questionTemplates.filter(template => {
    const templateTokens = tokenize(template.question);
    return inputTokens.some(token => templateTokens.includes(token));
  });
  return (matchingTemplates.length > 0 ? matchingTemplates : questionTemplates.slice(0, 4)).slice(0, 6);
};

const getStatusLabel = (status: TaskItem['status']) => {
  switch (status) {
    case 'BACKLOG': return 'Backlog';
    case 'TODO': return 'Cần làm';
    case 'IN_PROGRESS': return 'Đang thực hiện';
    case 'BLOCKED': return 'Vướng mắc';
    case 'DONE': return 'Hoàn thành';
  }
};

const formatDate = (date: string) => {
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? 'Chưa có hạn'
    : parsedDate.toLocaleDateString('vi-VN');
};

const getDepartmentSummaries = (tasks: TaskItem[], departments: Department[]) => {
  const activeTasks = tasks.filter(task => task.status !== 'DONE' && !task.isTemplate);
  const groupedTasks = new Map<number, TaskItem[]>();

  activeTasks.forEach(task => {
    if (task.departmentId == null) return;
    const departmentTasks = groupedTasks.get(task.departmentId) || [];
    departmentTasks.push(task);
    groupedTasks.set(task.departmentId, departmentTasks);
  });

  const summaries: DepartmentSummary[] = departments
    .map(department => {
      const departmentTasks = groupedTasks.get(department.id) || [];
      return {
        key: department.id,
        name: department.name,
        activeTasks: departmentTasks.length,
        averageProgress: departmentTasks.length
          ? Math.round(departmentTasks.reduce((sum, task) => sum + task.progressPercent, 0) / departmentTasks.length)
          : 0,
        blockedTasks: departmentTasks.filter(task => task.status === 'BLOCKED').length,
        overdueTasks: departmentTasks.filter(task => task.isOverdue).length
      };
    })
    .filter(summary => summary.activeTasks > 0)
    .sort((a, b) => b.activeTasks - a.activeTasks);

  const unassignedTasks = activeTasks.filter(task => task.departmentId == null);
  if (unassignedTasks.length > 0) {
    summaries.push({
      key: 'unassigned',
      name: 'Chưa phân phòng ban',
      activeTasks: unassignedTasks.length,
      averageProgress: Math.round(unassignedTasks.reduce((sum, task) => sum + task.progressPercent, 0) / unassignedTasks.length),
      blockedTasks: unassignedTasks.filter(task => task.status === 'BLOCKED').length,
      overdueTasks: unassignedTasks.filter(task => task.isOverdue).length
    });
  }

  return summaries;
};

const getAssistantAnswer = (
  question: string,
  tasks: TaskItem[],
  employees: Employee[],
  departments: Department[],
  selectedEmployeeId?: number,
  selectedDepartmentId?: number,
  conversationContext?: AssistantConversationContext | null
): AssistantAnswer => {
  const normalizedQuestion = normalize(question);
  const activeTasks = tasks.filter(task => task.status !== 'DONE' && !task.isTemplate);
  const completedTasks = tasks.filter(task => task.status === 'DONE' && !task.isTemplate);
  const blockedOnly = isBlockedQuestion(normalizedQuestion);
  const overdueOnly = isOverdueQuestion(normalizedQuestion);
  const dueSoonOnly = isDueSoonQuestion(normalizedQuestion);
  const completedOnly = isCompletedQuestion(normalizedQuestion);
  const inProgressOnly = isInProgressQuestion(normalizedQuestion);
  const backlogOnly = isBacklogQuestion(normalizedQuestion);
  const departmentOverview = isDepartmentOverviewQuestion(normalizedQuestion);
  const explicitEmployeeMatches = selectedEmployeeId == null
    ? findEmployeeMatches(question, employees)
    : employees.filter(employee => employee.id === selectedEmployeeId);
  const explicitDepartmentMatches = selectedDepartmentId == null
    ? findDepartmentMatches(question, departments)
    : departments.filter(department => department.id === selectedDepartmentId);
  const refersToPreviousEmployee = conversationContext?.type === 'employee'
    && ['nhan vien do', 'nguoi do', 'anh ay', 'chi ay'].some(term => normalizedQuestion.includes(term));
  const refersToPreviousDepartment = conversationContext?.type === 'department'
    && ['phong do', 'phong nay', 'bo phan do', 'bo phan nay'].some(term => normalizedQuestion.includes(term));
  const asksAboutEmployee = ['nhan vien', 'nhan su', 'ma nv']
    .some(term => normalizedQuestion.includes(term)) && !refersToPreviousEmployee;
  const asksAboutDepartment = (normalizedQuestion.includes('phong ') || normalizedQuestion.includes('bo phan'))
    && !departmentOverview && !refersToPreviousDepartment;
  const canReuseContext = conversationContext != null
    && !isGlobalQuestion(normalizedQuestion)
    && !asksAboutEmployee
    && !asksAboutDepartment
    && explicitEmployeeMatches.length === 0
    && explicitDepartmentMatches.length === 0;
  const departmentCueMatches = asksAboutDepartment && explicitDepartmentMatches.length > 0 && !asksAboutEmployee;
  const employeeMatches = departmentCueMatches
    ? []
    : explicitEmployeeMatches.length > 0
    ? explicitEmployeeMatches
    : canReuseContext && conversationContext.type === 'employee'
      ? employees.filter(employee => employee.id === conversationContext.id)
      : [];
  const departmentMatches = explicitDepartmentMatches.length > 0
    ? explicitDepartmentMatches
    : canReuseContext && conversationContext.type === 'department'
      ? departments.filter(department => department.id === conversationContext.id)
      : [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueSoonLimit = new Date(today);
  dueSoonLimit.setDate(dueSoonLimit.getDate() + 7);
  const filterTasks = (source: TaskItem[]) => {
    const nonTemplateTasks = source.filter(task => !task.isTemplate);
    if (completedOnly) return nonTemplateTasks.filter(task => task.status === 'DONE');
    const openTasks = nonTemplateTasks.filter(task => task.status !== 'DONE');
    if (overdueOnly) return openTasks.filter(task => task.isOverdue);
    if (dueSoonOnly) {
      return openTasks.filter(task => {
        const dueDate = new Date(task.dueDate);
        return !Number.isNaN(dueDate.getTime()) && dueDate >= today && dueDate <= dueSoonLimit;
      });
    }
    if (blockedOnly) return openTasks.filter(task => task.status === 'BLOCKED');
    if (inProgressOnly) return openTasks.filter(task => task.status === 'IN_PROGRESS');
    if (backlogOnly) return openTasks.filter(task => task.status === 'BACKLOG');
    return openTasks;
  };

  if (employeeMatches.length > 1) {
    return {
      summary: 'Có nhiều nhân viên phù hợp. Hãy chọn đúng người để mình tra cứu.',
      tasks: [],
      departmentSummaries: [],
      metrics: [],
      employeeOptions: employeeMatches,
      context: null
    };
  }

  const matchedEmployee = employeeMatches[0];
  if (matchedEmployee) {
    const employeeTasks = tasks.filter(task => task.assigneeId === matchedEmployee.id && !task.isTemplate);
    const relevantTasks = filterTasks(employeeTasks);
    const doneCount = employeeTasks.filter(task => task.status === 'DONE').length;
    const employeeDepartment = matchedEmployee.departmentName
      || departments.find(department => department.id === matchedEmployee.departmentId)?.name
      || 'Chưa phân phòng ban';
    const requestedWork = overdueOnly
      ? 'công việc quá hạn'
      : dueSoonOnly
        ? 'công việc đến hạn trong 7 ngày tới'
        : completedOnly
          ? 'công việc đã hoàn thành'
          : blockedOnly
            ? 'công việc vướng mắc'
            : inProgressOnly
              ? 'công việc đang thực hiện'
              : backlogOnly
                ? 'công việc trong backlog'
                : 'công việc chưa hoàn thành';

    return {
      summary: relevantTasks.length
        ? `${matchedEmployee.fullName} (${matchedEmployee.employeeCode}) có ${relevantTasks.length} ${requestedWork} tại ${employeeDepartment}.`
        : `${matchedEmployee.fullName} hiện không có ${requestedWork}${doneCount && !completedOnly ? ` và đã hoàn thành ${doneCount} việc` : ''}.`,
      tasks: relevantTasks.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6),
      departmentSummaries: [],
      metrics: [
        { label: 'Tiến độ TB', value: relevantTasks.length
          ? `${Math.round(relevantTasks.reduce((sum, task) => sum + task.progressPercent, 0) / relevantTasks.length)}%`
          : '—' },
        { label: 'Việc đã xong', value: String(doneCount) },
        { label: 'Phòng ban', value: employeeDepartment }
      ],
      context: {
        type: 'employee',
        id: matchedEmployee.id,
        label: `${matchedEmployee.fullName} (${matchedEmployee.employeeCode})`
      }
    };
  }

  if (departmentMatches.length > 1) {
    return {
      summary: 'Có nhiều phòng ban phù hợp. Hãy chọn phòng ban cần tra cứu.',
      tasks: [],
      departmentSummaries: [],
      metrics: [],
      departmentOptions: departmentMatches,
      context: null
    };
  }

  const matchedDepartment = departmentMatches[0];
  if (matchedDepartment) {
    const departmentTasks = tasks.filter(task =>
      task.departmentId === matchedDepartment.id && !task.isTemplate
    );
    const relevantTasks = filterTasks(departmentTasks);
    const departmentAverage = relevantTasks.length
      ? Math.round(relevantTasks.reduce((sum, task) => sum + task.progressPercent, 0) / relevantTasks.length)
      : 0;
    const requestedWork = overdueOnly
      ? 'công việc quá hạn'
      : dueSoonOnly
        ? 'công việc đến hạn trong 7 ngày tới'
        : completedOnly
          ? 'công việc đã hoàn thành'
          : blockedOnly
            ? 'công việc bị vướng'
            : inProgressOnly
              ? 'công việc đang thực hiện'
              : backlogOnly
                ? 'công việc trong backlog'
                : 'công việc chưa hoàn thành';

    return {
      summary: relevantTasks.length
        ? `${matchedDepartment.name} đang có ${relevantTasks.length} ${requestedWork}; tiến độ trung bình ${departmentAverage}%.`
        : `${matchedDepartment.name} hiện không có ${requestedWork}.`,
      tasks: relevantTasks.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6),
      departmentSummaries: [],
      metrics: [
        { label: 'Tổng công việc', value: String(departmentTasks.length) },
        { label: 'Đang mở', value: String(departmentTasks.filter(task => task.status !== 'DONE').length) },
        { label: 'Vướng mắc', value: String(departmentTasks.filter(task => task.status === 'BLOCKED').length) },
        { label: 'Quá hạn', value: String(departmentTasks.filter(task => task.isOverdue).length) }
      ],
      context: {
        type: 'department',
        id: matchedDepartment.id,
        label: matchedDepartment.name
      }
    };
  }

  if (asksAboutEmployee) {
    return {
      summary: employees.length
        ? 'Bạn muốn hỏi về nhân viên nào? Hãy chọn một người bên dưới.'
        : 'Không có nhân viên trong phạm vi hội sở đang chọn.',
      tasks: [],
      departmentSummaries: [],
      metrics: [],
      employeeOptions: employees,
      context: null
    };
  }

  const filteredTasks = filterTasks(tasks);
  const filteredSummary = overdueOnly
    ? filteredTasks.length
      ? `Có ${filteredTasks.length} công việc đang quá hạn trong phạm vi được chọn.`
      : 'Hiện không có công việc nào quá hạn trong phạm vi được chọn.'
    : dueSoonOnly
      ? filteredTasks.length
        ? `Có ${filteredTasks.length} công việc đến hạn trong 7 ngày tới.`
        : 'Không có công việc nào đến hạn trong 7 ngày tới.'
      : completedOnly
        ? filteredTasks.length
          ? `Có ${filteredTasks.length} công việc đã hoàn thành trong phạm vi được chọn.`
          : 'Không có công việc nào đã hoàn thành trong phạm vi được chọn.'
        : blockedOnly
          ? filteredTasks.length
            ? `Hiện có ${filteredTasks.length} công việc đang bị vướng trong phạm vi được chọn.`
            : 'Hiện không có công việc nào đang bị báo vướng mắc trong phạm vi được chọn.'
          : inProgressOnly
            ? filteredTasks.length
              ? `Có ${filteredTasks.length} công việc đang được thực hiện trong phạm vi được chọn.`
              : 'Hiện không có công việc nào đang được thực hiện trong phạm vi được chọn.'
            : backlogOnly
              ? filteredTasks.length
                ? `Có ${filteredTasks.length} công việc trong backlog của phạm vi được chọn.`
                : 'Hiện không có công việc nào trong backlog của phạm vi được chọn.'
              : '';

  if (asksAboutDepartment) {
    return {
      summary: departments.length
        ? 'Bạn muốn hỏi về phòng ban nào? Hãy chọn một phòng ban bên dưới.'
        : 'Không có phòng ban trong phạm vi hội sở đang chọn.',
      tasks: [],
      departmentSummaries: [],
      metrics: [],
      departmentOptions: departments,
      context: null
    };
  }

  const summaryTasks = completedOnly ? completedTasks : activeTasks;
  const averageProgress = summaryTasks.length
    ? Math.round(summaryTasks.reduce((sum, task) => sum + task.progressPercent, 0) / summaryTasks.length)
    : 0;

  return {
    summary: filteredSummary || `Trong phạm vi được chọn có ${activeTasks.length} công việc chưa hoàn thành, ${completedTasks.length} việc đã xong; tiến độ trung bình của việc đang mở là ${averageProgress}%.`,
    tasks: filteredTasks.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6),
    departmentSummaries: filteredSummary ? [] : getDepartmentSummaries(tasks, departments).slice(0, 6),
    metrics: [
      { label: filteredSummary ? 'Kết quả lọc' : 'Đang mở', value: String(filteredSummary ? filteredTasks.length : activeTasks.length) },
      { label: 'Đã hoàn thành', value: String(completedTasks.length) },
      { label: 'Vướng mắc', value: String(activeTasks.filter(task => task.status === 'BLOCKED').length) },
      { label: 'Quá hạn', value: String(activeTasks.filter(task => task.isOverdue).length) }
    ],
    context: null
  };
};

const getLoadErrorMessage = (error: unknown) => {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = error.response;
    if (typeof response === 'object' && response !== null && 'data' in response) {
      const responseData = response.data;
      if (typeof responseData === 'object' && responseData !== null && 'message' in responseData
        && typeof responseData.message === 'string') {
        return responseData.message;
      }
    }
  }
  return error instanceof Error ? error.message : 'Không thể tải dữ liệu cho trợ lý.';
};

export const DirectorAssistantModal: React.FC<DirectorAssistantModalProps> = ({
  companies,
  selectedCompany,
  onClose
}) => {
  const [data, setData] = useState<AssistantData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [question, setQuestion] = useState('');
  const [showQuestionSuggestions, setShowQuestionSuggestions] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [conversationContext, setConversationContext] = useState<AssistantConversationContext | null>(null);
  const nextMessageId = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selectedCompanyId = selectedCompany?.id;

  useEffect(() => {
    let cancelled = false;
    const fetchAssistantData = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const selectedCompanies = selectedCompanyId == null
          ? companies
          : companies.filter(company => company.id === selectedCompanyId);
        if (selectedCompanies.length === 0) {
          throw new Error('Không có hội sở nào trong phạm vi được phép tra cứu.');
        }

        const companyData = await Promise.all(selectedCompanies.map(async company => {
          const [tasksResponse, employeesResponse, departmentsResponse] = await Promise.all([
            api.get<TaskItem[]>('/hrm/tasks', { params: { companyId: company.id } }),
            api.get<Employee[]>('/employees', { params: { companyId: company.id } }),
            api.get<Department[]>('/departments', { params: { companyId: company.id } })
          ]);
          if (!Array.isArray(tasksResponse.data) || !Array.isArray(employeesResponse.data)
            || !Array.isArray(departmentsResponse.data)) {
            throw new Error(`Dữ liệu của ${company.name} không đúng định dạng.`);
          }
          return {
            tasks: tasksResponse.data,
            employees: employeesResponse.data,
            departments: departmentsResponse.data
          };
        }));

        if (!cancelled) {
          setData({
            tasks: companyData.flatMap(item => item.tasks),
            employees: companyData.flatMap(item => item.employees),
            departments: companyData.flatMap(item => item.departments)
          });
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(getLoadErrorMessage(error));
          setData(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchAssistantData();
    return () => {
      cancelled = true;
    };
  }, [selectedCompanyId, companies, reloadKey]);

  const refreshData = () => {
    setLoading(true);
    setLoadError('');
    setReloadKey(value => value + 1);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const scopedData = useMemo(() => {
    const matchesScope = (companyId: number) =>
      selectedCompanyId == null || companyId === selectedCompanyId;

    return {
      tasks: (data?.tasks || []).filter(task => matchesScope(task.companyId)),
      employees: (data?.employees || []).filter(employee => matchesScope(employee.companyId)),
      departments: (data?.departments || []).filter(department => matchesScope(department.companyId))
    };
  }, [selectedCompanyId, data]);

  const questionSuggestions = useMemo(
    () => getQuestionSuggestions(question, scopedData.employees, scopedData.departments),
    [question, scopedData.employees, scopedData.departments]
  );

  const handleAsk = (submittedQuestion: string) => {
    const trimmedQuestion = submittedQuestion.trim();
    if (!trimmedQuestion || !data || loading) return;

    const answer = getAssistantAnswer(
      trimmedQuestion,
      scopedData.tasks,
      scopedData.employees,
      scopedData.departments,
      undefined,
      undefined,
      conversationContext
    );
    setConversationContext(answer.context);
    setMessages(previous => [...previous, {
      id: nextMessageId.current++,
      question: trimmedQuestion,
      answer
    }]);
    setQuestion('');
    setShowQuestionSuggestions(false);
  };

  const handleEmployeeSelection = (messageId: number, employeeId: number) => {
    const message = messages.find(item => item.id === messageId);
    if (!message) return;
    const answer = getAssistantAnswer(
      message.question,
      scopedData.tasks,
      scopedData.employees,
      scopedData.departments,
      employeeId,
      undefined,
      conversationContext
    );
    setConversationContext(answer.context);
    setMessages(previous => previous.map(item => item.id === messageId ? { ...item, answer } : item));
  };

  const handleDepartmentSelection = (messageId: number, departmentId: number) => {
    const message = messages.find(item => item.id === messageId);
    if (!message) return;
    const answer = getAssistantAnswer(
      message.question,
      scopedData.tasks,
      scopedData.employees,
      scopedData.departments,
      undefined,
      departmentId,
      conversationContext
    );
    setConversationContext(answer.context);
    setMessages(previous => previous.map(item => item.id === messageId ? { ...item, answer } : item));
  };

  const suggestedQuestions = [
    'Tổng quan tiến độ công việc',
    'Tiến độ theo phòng ban?',
    'Phòng ban nào đang có việc?',
    'Công việc nào đang bị vướng?',
    'Việc nào quá hạn?',
    'Việc nào sắp đến hạn?',
    'Việc nào đã hoàn thành?'
  ];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="director-assistant-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-white p-4 sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-white text-[#0056B3] shadow-sm">
              <Bot className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="director-assistant-title" className="text-base font-extrabold text-slate-900 sm:text-lg">
                  Trợ lý Cá nhân
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Tra cứu công việc, tiến độ và hạn hoàn thành từ dữ liệu hệ thống.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={refreshData}
              disabled={loading}
              aria-label="Làm mới dữ liệu trợ lý"
              title="Làm mới dữ liệu"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-[#0056B3] disabled:opacity-50"
            >
              <RotateCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng trợ lý"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
              <LoaderCircle className="h-8 w-8 animate-spin text-[#0056B3]" />
              <p className="text-sm font-semibold text-slate-700">Đang tổng hợp công việc và nhân sự...</p>
            </div>
          ) : loadError ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
              <CircleAlert className="h-9 w-9 text-rose-600" />
              <p className="max-w-md text-sm font-semibold text-slate-800">{loadError}</p>
              <button type="button" onClick={refreshData} className="btn btn-primary btn-sm inline-flex items-center gap-2">
                <RotateCcw className="h-4 w-4" />
                Tải lại dữ liệu
              </button>
            </div>
          ) : (
            <>
              {messages.length === 0 ? (
                <div className="rounded-lg border border-dashed border-blue-200 bg-blue-50/40 p-5 text-center sm:p-8">
                  <MessageCircle className="mx-auto h-9 w-9 text-[#0056B3]" />
                  <h3 className="mt-3 text-sm font-extrabold text-slate-900">Bạn muốn tra cứu thông tin nào?</h3>
                  <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-600">
                    Đặt câu hỏi tự nhiên về công việc, nhân viên hoặc phòng ban.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {suggestedQuestions.map(suggestion => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => {
                          setQuestion(suggestion);
                          setShowQuestionSuggestions(false);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[#0056B3]"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {messages.map(message => (
                    <article key={message.id} className="space-y-3">
                      <div className="ml-auto flex max-w-[90%] items-start justify-end gap-2">
                        <p className="rounded-lg bg-[#0056B3] px-3.5 py-2.5 text-sm font-medium leading-relaxed text-white">
                          {message.question}
                        </p>
                        <UserRound className="mt-2 h-4 w-4 shrink-0 text-slate-400" />
                      </div>

                      <div className="mr-auto max-w-[96%] rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:p-4">
                        <div className="flex items-start gap-2">
                          <Bot className="mt-0.5 h-4 w-4 shrink-0 text-[#0056B3]" />
                          <p className="text-sm font-semibold leading-relaxed text-slate-800">{message.answer.summary}</p>
                        </div>

                        {message.answer.employeeOptions && message.answer.employeeOptions.length > 0 && (
                          <div className="mt-3">
                            <label htmlFor={`assistant-employee-${message.id}`} className="mb-1.5 block text-xs font-bold text-slate-700">
                              Chọn nhân viên
                            </label>
                            <select
                              id={`assistant-employee-${message.id}`}
                              value=""
                              onChange={event => handleEmployeeSelection(message.id, Number(event.target.value))}
                              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-[#0056B3] focus:ring-2 focus:ring-blue-100"
                            >
                              <option value="" disabled>Chọn nhân viên cần tra cứu...</option>
                              {message.answer.employeeOptions.map(employee => (
                                <option key={employee.id} value={employee.id}>
                                  {employee.fullName} • {employee.employeeCode}
                                  {selectedCompany == null
                                    ? ` (${companies.find(company => company.id === employee.companyId)?.name || `Cơ sở ${employee.companyId}`})`
                                    : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {message.answer.departmentOptions && message.answer.departmentOptions.length > 0 && (
                          <div className="mt-3">
                            <label htmlFor={`assistant-department-${message.id}`} className="mb-1.5 block text-xs font-bold text-slate-700">
                              Chọn phòng ban
                            </label>
                            <select
                              id={`assistant-department-${message.id}`}
                              value=""
                              onChange={event => handleDepartmentSelection(message.id, Number(event.target.value))}
                              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-[#0056B3] focus:ring-2 focus:ring-blue-100"
                            >
                              <option value="" disabled>Chọn phòng ban cần tra cứu...</option>
                              {message.answer.departmentOptions.map(department => (
                                <option key={department.id} value={department.id}>
                                  {department.name}
                                  {selectedCompany == null
                                    ? ` (${companies.find(company => company.id === department.companyId)?.name || `Cơ sở ${department.companyId}`})`
                                    : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {message.answer.metrics.length > 0 && (
                          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {message.answer.metrics.map(metric => (
                              <div key={metric.label} className="min-w-0 rounded-md border border-slate-200 bg-white p-2.5">
                                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{metric.label}</div>
                                <div className="mt-1 break-words text-sm font-extrabold text-slate-900">{metric.value}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {message.answer.departmentSummaries.length > 0 && (
                          <div className="mt-3 space-y-2">
                            <h4 className="text-xs font-extrabold text-slate-700">Tiến độ theo phòng ban</h4>
                            {message.answer.departmentSummaries.map(department => (
                              <div key={department.key} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
                                <span className="font-bold text-slate-800">{department.name}</span>
                                <span className="text-slate-600">
                                  {department.activeTasks} việc • {department.averageProgress}% • {department.blockedTasks} vướng • {department.overdueTasks} trễ
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {message.answer.tasks.length > 0 && (
                          <div className="mt-3 space-y-2">
                            <h4 className="text-xs font-extrabold text-slate-700">Công việc liên quan</h4>
                            {message.answer.tasks.map(task => (
                              <div key={task.id} className="rounded-md border border-slate-200 bg-white p-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="break-words text-xs font-extrabold text-slate-900">{task.title}</p>
                                    <p className="mt-1 text-[11px] text-slate-500">
                                      {task.assigneeName || 'Chưa rõ người phụ trách'}
                                      {task.departmentName ? ` • ${task.departmentName}` : ''}
                                    </p>
                                  </div>
                                  <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold ${
                                    task.status === 'BLOCKED'
                                      ? 'bg-rose-50 text-rose-700'
                                      : task.status === 'BACKLOG'
                                        ? 'bg-violet-50 text-violet-700'
                                        : 'bg-blue-50 text-[#0056B3]'
                                  }`}>
                                    {getStatusLabel(task.status)}
                                  </span>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                                  <span className="inline-flex items-center gap-1">
                                    <Sparkles className="h-3.5 w-3.5 text-[#0056B3]" />
                                    Tiến độ {task.progressPercent}%
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                                    Hạn {formatDate(task.dueDate)}
                                  </span>
                                  {task.isOverdue && (
                                    <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                                      <Clock3 className="h-3.5 w-3.5" />
                                      Quá hạn
                                    </span>
                                  )}
                                </div>
                                {task.blockerReason && (
                                  <p className="mt-2 rounded-md bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700">
                                    Vướng mắc: {task.blockerReason}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </>
          )}
        </div>

        {!loading && !loadError && (
          <div className="border-t border-slate-200 bg-white p-3 sm:p-4">
            {conversationContext && (
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Đang theo dõi: <strong className="text-slate-700">{conversationContext.label}</strong></span>
                <button
                  type="button"
                  onClick={() => setConversationContext(null)}
                  className="shrink-0 rounded px-2 py-1 font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  Xóa ngữ cảnh
                </button>
              </div>
            )}
            <form
              onSubmit={event => {
                event.preventDefault();
                handleAsk(question);
              }}
              className="relative flex items-center gap-2"
            >
              {showQuestionSuggestions && question.trim() && questionSuggestions.length > 0 && (
                <div
                  id="director-assistant-question-suggestions"
                  aria-label="Gợi ý câu hỏi"
                  className="absolute bottom-full left-0 right-0 z-10 mb-2 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-xl"
                >
                  <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Gợi ý câu hỏi
                  </p>
                  {questionSuggestions.map(suggestion => (
                    <button
                      key={suggestion.question}
                      type="button"
                      onClick={() => {
                        setQuestion(suggestion.question);
                        setShowQuestionSuggestions(false);
                      }}
                      className="block w-full rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-blue-50 hover:text-[#0056B3]"
                    >
                      {suggestion.label}
                    </button>
                  ))}
                </div>
              )}
              <input
                autoFocus
                value={question}
                onChange={event => {
                  setQuestion(event.target.value);
                  setShowQuestionSuggestions(true);
                }}
                onFocus={() => setShowQuestionSuggestions(true)}
                onKeyDown={event => {
                  if (event.key === 'Escape' && showQuestionSuggestions) {
                    event.stopPropagation();
                    setShowQuestionSuggestions(false);
                  }
                }}
                placeholder="Ví dụ: Nhân viên Trần Văn A đang làm gì, khi nào xong?"
                aria-label="Nhập câu hỏi cho trợ lý"
                aria-controls="director-assistant-question-suggestions"
                aria-expanded={showQuestionSuggestions && questionSuggestions.length > 0}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#0056B3] focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="submit"
                disabled={!question.trim()}
                className="btn btn-primary inline-flex shrink-0 items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Hỏi trợ lý</span>
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
};
