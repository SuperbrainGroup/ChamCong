export interface User {
  id: number;
  username: string;
  fullName: string;
  role: 'Admin' | 'Director' | 'HR' | 'Employee';
  roles?: string[];
  employeeCode?: string;
  companyId?: number;
  departmentId?: number;
  positionId?: number;
  isDepartmentManager?: boolean;
  employeeType?: 'STANDARD' | 'PARTTIME' | 'REMOTE' | string;
  privacyConsentAtUtc?: string;
  isActive: boolean;
  isLocked: boolean;
  failedLoginCount?: number;
  mustChangePassword: boolean;
  lastLoginAt?: string;
  createdAt?: string;
  assignedCompanyIds: number[];
}

export interface EmployeeDevice {
  deviceBindingId: number;
  employeeCode?: string;
  employeeName?: string;
  deviceType: 'MOBILE' | 'PC';
  deviceName?: string;
  operatingSystem?: string;
  browserInfo?: string;
  fingerprintHash?: string;
  macAddress?: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
  requestedAtUtc: string;
  lastUsedAtUtc?: string;
}

export interface PunchItem {
  webLogId: number;
  checkTimeLocal?: string;
  time?: string;
  verificationStatus: 'VALID' | 'REVIEW' | 'OUT_OF_OFFICE';
  reasonCode?: string;
  reviewState: 'NONE' | 'PENDING' | 'ACCEPTED' | 'REJECTED';
  channel: string;
  ipOk?: boolean;
  gpsState?: string;
  deviceInfo?: string;
  deviceName?: string;
  deviceType?: string;
  deviceMac?: string;
  operatingSystem?: string;
  browserInfo?: string;
}

export interface PunchState {
  workDate: string;
  currentMode: 'CHECK_IN' | 'CHECKED_IN' | 'WORKING' | 'WORKING_NOT_CHECKED_IN' | 'CHECK_OUT' | 'COMPLETED' | 'NEED_EXPLANATION';
  hasValidCheckin?: boolean;
  canCheckout?: boolean;
  remainingMinutesToCheckout?: number;
  firstPunchTime?: string;
  lastPunchTime?: string;
  todayPunchCount: number;
  totalPunchLogs?: number;
  validPunchCount?: number;
  clientPublicIp: string;
  isNetworkOk?: boolean;
  networkStatusMessage?: string;
  branchCode?: string;
  hasBranchNetworks?: boolean;
  isRemoteEmployee?: boolean;
  pcMacAddress?: string;
  pcApprovalStatus?: string;
  allowCheckoutWithExplanation?: boolean;
  shift?: {
    shiftStart: string;
    shiftEnd: string;
    checkoutStartTime: string;
    checkoutPrepareMinutes: number;
    lunchStart: string;
    lunchMinutes: number;
    standardRange: string;
    isCheckinWindow: boolean;
    isWorkingWindow: boolean;
    isCheckoutWindow: boolean;
    isPastShiftEnd: boolean;
    statusLabel: string;
    statusDescription: string;
  };
  explanationPrompt?: {
    required: boolean;
    suggestedDate: string;
    suggestedInTime: string;
    suggestedOutTime: string;
    reason: string;
  } | null;
  punches: PunchItem[];
}

export interface UserRequestItem {
  requestId: number;
  requestType: 'LEAVE' | 'REGULARIZATION';
  employeeCode?: string;
  fullName?: string;
  departmentName?: string;
  leaveCode?: string;
  fromDate: string;
  toDate: string;
  dayPart?: string;
  daysRequested: number;
  reasonCode?: string;
  reason: string;
  actualTimeIn?: string;
  actualTimeOut?: string;
  actualIn?: string;
  actualOut?: string;
  status: 'PENDING_HR' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  hrNote?: string;
  createdAt: string;
  attachmentCount: number;
  attachments?: Array<{
    attachmentId: number;
    originalFileName: string;
    fileSizeBytes: number;
    mimeType: string;
  }>;
}

export interface LeaveBalanceSummary {
  year: number;
  month?: number;
  annualOpening: number;
  carryOpening: number;
  compOpening: number;
  opening?: number;
  accrued?: number;
  totalOpening: number;
  totalEarned?: number;
  monthUsed?: number;
  monthAnnualUsed?: number;
  used: number;
  held: number;
  available: number;
  isExhausted?: boolean;
}

export interface TimesheetDayItem {
  date: string;
  dateDisplay: string;
  day: number;
  dayOfWeek: string;
  code: string;
  codeName: string;
  color?: string;
  inTime?: string | null;
  outTime?: string | null;
  workedMinutes: number;
  lateMinutes: number;
  earlyMinutes: number;
  isLate: boolean;
  isEarly: boolean;
  isLeave: boolean;
  leaveCategory: 'ANNUAL_LEAVE' | 'PAID_LEAVE' | 'UNPAID_LEAVE' | 'HOLIDAY' | 'WEEKEND_OFF' | 'WORK';
  categoryLabel: string;
  paidValue: number;
  isManual: boolean;
  manualReason?: string | null;
  isOutOfEmployment: boolean;
  hasDispute?: boolean;
  disputeStatus?: string;
  disputeContent?: string;
  disputeResponse?: string;
  requestId?: number | null;
  attachmentCount?: number;
}

export interface TimesheetPeriodItem {
  id: number;
  month: number;
  year: number;
  name: string;
  status: string;
  isClosed: boolean;
}

export interface EmployeeBriefItem {
  id: number;
  employeeCode: string;
  fullName: string;
  departmentId?: number;
  departmentName?: string;
  companyId: number;
  startDate: string;
}

export interface TimesheetDisputeItem {
  disputeId: number;
  workDate?: string;
  content: string;
  status: string;
  hrResponse?: string;
  createdAt: string;
}

export interface PublishedTimesheetData {
  isPublished: boolean;
  isClosed?: boolean;
  message?: string;
  publicationId?: number;
  versionNo?: number;
  publishedAt?: string;
  period?: {
    id: number;
    month: number;
    year: number;
    fromDate: string;
    toDate: string;
    standardDays: number;
    status: string;
    closedAt?: string;
    closedBy?: string;
  };
  availablePeriods?: TimesheetPeriodItem[];
  employee?: {
    id: number;
    employeeCode: string;
    fullName: string;
    departmentName?: string;
    startDate?: string;
    tenureYears?: number;
    tenureDisplay?: string;
  };
  employeesList?: EmployeeBriefItem[];
  disputes?: TimesheetDisputeItem[];
  leaveBalance?: {
    year: number;
    month?: number;
    annualOpening: number;
    carryOpening: number;
    compOpening: number;
    opening?: number;
    accrued?: number;
    totalOpening: number;
    totalEarned?: number;
    monthUsed?: number;
    monthAnnualUsed?: number;
    used: number;
    held: number;
    available: number;
    isExhausted?: boolean;
  };
  summary?: {
    workDays: number;
    holidayDays: number;
    annualLeaveDays: number;
    paidLeaveDays: number;
    unpaidLeaveDays: number;
    totalLeaveDays?: number;
    paidDays: number;
    lateArrivalCount: number;
    earlyDepartureCount?: number;
    totalLateEarlyOccurrences?: number;
    lateEarlyDaysCount?: number;
    totalLateMinutes: number;
    totalEarlyMinutes: number;
  };
  days?: TimesheetDayItem[];
  dailyCodes?: { dayIndex: number; code: string }[];
}

export interface BranchLocationItem {
  locationId: number;
  branchCode: string;
  locationName: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  isActive: boolean;
}

export interface BranchNetworkItem {
  networkId: number;
  branchCode: string;
  cidr: string;
  description?: string;
  isActive: boolean;
  validFrom: string;
  validTo?: string;
}

export interface HrDashboardSummary {
  todayDate: string;
  checkedInCount: number;
  validCount: number;
  reviewCount: number;
  outCount: number;
  pendingDevices: number;
  pendingRequests: number;
  openAlerts: number;
}

export interface AppNotification {
  notificationId: number;
  userId?: number;
  companyId?: number;
  companyCode?: string;
  companyName?: string;
  branchCode?: string;
  title: string;
  body?: string;
  linkType?: string;
  linkId?: number;
  isRead: boolean;
  timeLocal: string;
}

export interface Company {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  hasLogo: boolean;
}

export interface Department {
  id: number;
  companyId: number;
  name: string;
  sortOrder: number;
}

export interface EmployeeGroup {
  id: number;
  companyId: number;
  code: string;
  name: string;
  isDefault: boolean;
}

export interface JobPosition {
  id: number;
  companyId: number;
  companyName: string;
  departmentId: number;
  departmentName: string;
  parentPositionId?: number;
  parentPositionTitle?: string;
  code: string;
  title: string;
  headcountQuota: number;
  currentCount: number;
  requirementCount: number;
  hasRequirementProfile: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface PositionRequirementItem {
  id: number;
  profileId: number;
  sortOrder: number;
  requirementTitle: string;
  expectedOutcome?: string;
  frequency: string;
  priorityLevel: string;
  requireDeliverableFile: boolean;
  needDirectorApproval: boolean;
  defaultChecklistJson?: string;
  source?: 'DEPARTMENT_COMMON' | 'POSITION_SPECIFIC';
}

export interface Employee {
  id: number;
  companyId: number;
  employeeCode: string;
  fullName: string;
  departmentId?: number;
  departmentName?: string;
  groupId: number;
  groupName: string;
  startDate: string;
  endDate?: string;
  exemptPunch: boolean;
  employeeType?: 'STANDARD' | 'REMOTE' | 'PARTTIME';
  defaultNote?: string;
  sortOrder: number;
  hasAccount?: boolean;
  username?: string;
  positionId?: number;
  positionTitle?: string;
  managerId?: number;
  managerName?: string;
  backupEmployeeId?: number;
  backupEmployeeName?: string;
  employmentStatus?: 'PROBATION' | 'OFFICIAL' | 'MATERNITY' | 'SUSPENDED' | 'RESIGNED';
}

export interface AttendanceCode {
  id: number;
  companyId: number;
  code: string;
  name: string;
  workValue: number;
  holidayValue: number;
  annualLeaveValue: number;
  paidLeaveValue: number;
  fundType: number;
  fundDeduct: number;
  isHalfLeave: boolean;
  color?: string;
  sortOrder: number;
  isSystem: boolean;
  condition?: string;
}

export interface Period {
  id: number;
  companyId: number;
  year: number;
  month: number;
  fromDate: string;
  toDate: string;
  standardDays: number;
  standardDaysManual: boolean;
  status: 'Draft' | 'Imported' | 'Calculated' | 'Closed';
  createdBy: string;
  createdAt: string;
  calculatedAt?: string;
  closedBy?: string;
  closedAt?: string;
  unresolvedCount: number;
}

export interface InspectionReport {
  totalRows: number;
  validRows: number;
  errorRows: number;
  warningRows: number;
  matchedEmployees: number;
  unmatchedEmployees: number;
  unmatchedMachineCodes: string[];
  missingPunchEmployees: string[];
  errors: string[];
  warnings: string[];
}

export interface GridDayCell {
  date: string;
  code?: string;
  autoCode?: string;
  paidValue: number;
  workedMinutes?: number;
  lateMinutes: number;
  earlyMinutes: number;
  otMinutes: number;
  inTime?: string;
  outTime?: string;
  warnings?: string;
  isManual: boolean;
  manualReason?: string;
  outOfEmployment: boolean;
}

export interface MonthSummary {
  workDays: number;
  holidayDays: number;
  annualLeaveDays: number;
  paidLeaveDays: number;
  unpaidDays: number;
  paidDays: number;
  lateEarlyMinutes: number;
  lateEarlyHours: number;
  otMinutes: number;
}

export interface GridEmployeeRow {
  employee: {
    id: number;
    employeeCode: string;
    fullName: string;
    machineCode?: string;
    departmentName: string;
    groupName: string;
    exemptPunch: boolean;
    employeeType?: 'STANDARD' | 'REMOTE' | 'PARTTIME' | string;
    defaultNote?: string;
    startDate?: string;
    endDate?: string;
  };
  note: string;
  summary: MonthSummary;
  leaveBalance?: {
    annualOpening: number;
    carryOpening: number;
    opening: number;
    accrued: number;
    totalEarned: number;
    monthUsed: number;
    monthAnnualUsed: number;
    totalUsed: number;
    used?: number;
    available: number;
    isExhausted: boolean;
  } | null;
  days: GridDayCell[];
}

export interface PeriodGridData {
  period: {
    id: number;
    year: number;
    month: number;
    fromDate: string;
    toDate: string;
    standardDays: number;
    status: string;
  };
  dates: {
    date: string;
    dayName: string;
    dayOfWeek: string;
  }[];
  codes: Record<string, {
    code: string;
    name: string;
    color?: string;
    workValue: number;
    holidayValue: number;
    annualLeaveValue: number;
    paidLeaveValue: number;
    isHalfLeave: boolean;
  }>;
  grid: GridEmployeeRow[];
}

export interface WarningItem {
  id: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  machineCode: string;
  date: string;
  code?: string;
  autoCode?: string;
  inTime?: string;
  outTime?: string;
  warnings?: string;
  isManual: boolean;
  manualReason?: string;
  manualBy?: string;
}

export interface ParameterMatrix {
  groups: { id: number; code: string; name: string; isDefault: boolean }[];
  rows: {
    code: string;
    group: string;
    name: string;
    type: string;
    default: string;
    description: string;
    companyOnly: boolean;
    companyValue?: string;
    groupValues: Record<number, string>;
  }[];
}

export interface CalendarDay {
  id: number;
  date: string;
  dayType: number; // 1=Work, 2=HalfWork, 3=WeeklyOff, 4=Holiday, 5=HalfHoliday, 6=CompanyOff
  halfSession?: string; // 'AM' | 'PM'
  shiftStart?: number;
  shiftEnd?: number;
  shiftStartText?: string;
  shiftEndText?: string;
  companyOffCode?: string;
  note?: string;
}

export interface LeaveRequest {
  id: number;
  companyId: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  date: string;
  code: string;
  reason?: string;
  source: string;
  createdBy: string;
  createdAt: string;
  requestId?: number;
  attachmentCount?: number;
  attachmentIds?: number[];
  attachments?: Array<{
    attachmentId: number;
    originalFileName: string;
    fileSizeBytes: number;
    mimeType: string;
  }>;
}

export interface LeaveFund {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  year: number;
  month?: number | null;
  annualOpening: number;
  carryOpening: number;
  compOpening: number;
  opening?: number;
  accrued?: number;
  totalAnnualEarned?: number;
  totalEarned?: number;
  monthUsed?: number;
  monthAnnualUsed?: number;
  annualUsed?: number;
  carryUsed?: number;
  compUsed?: number;
  totalUsed: number;
  pendingDays?: number;
  totalRemaining?: number;
  availableBalance: number;
  isExhausted?: boolean;
}

export interface LeaveLedgerItem {
  id: number;
  employeeId: number;
  periodId?: number;
  year: number;
  date: string;
  fund: 'ANNUAL' | 'CARRY' | 'COMP' | string;
  amount: number;
  balanceAfter: number;
  code?: string;
  reason?: string;
  note?: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  at: string;
  username: string;
  companyId?: number;
  periodId?: number;
  entity: string;
  entityId?: string;
  action: string;
  detail?: string;
}

export interface AuditLogPaged {
  items: AuditLogItem[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
}

export interface WorkSchedule {
  id?: number;
  scheduleId: number;
  companyId: number;
  employeeId?: number;
  employeeCode: string;
  employeeName?: string;
  employeeType?: 'STANDARD' | 'REMOTE' | 'PARTTIME' | string;
  workDate: string;
  shiftCode: 'FULL' | 'MORNING' | 'AFTERNOON' | string;
  note?: string;
  status: 'REGISTERED' | 'CANCELLED' | string;
  registeredAtUtc: string;
  registeredBy?: string;
}

export type CandidatePipelineStage =
  | 'NEW'
  | 'SCREENING'
  | 'INTERVIEW_1'
  | 'INTERVIEW_2'
  | 'OFFER'
  | 'HIRED'
  | 'REJECTED'
  | 'TALENT_POOL';

export interface Candidate {
  id: number;
  companyId: number;
  companyName: string;
  positionId?: number;
  positionTitle?: string;
  fullName: string;
  phone: string;
  email?: string;
  gender?: string;
  dateOfBirth?: string;
  source?: string;
  cvFilePath?: string;
  expectedSalary?: number;
  pipelineStage: CandidatePipelineStage;
  tags?: string;
  convertedEmployeeId?: number;
  convertedEmployeeCode?: string;
  interviewCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface CandidateInterview {
  id: number;
  candidateId: number;
  roundNumber: number;
  interviewerUserId?: number;
  interviewerName?: string;
  scheduledAt: string;
  score?: number;
  feedback?: string;
  result: 'PASS' | 'FAIL' | 'PENDING';
  createdAt: string;
  criteria?: CandidateInterviewCriterion[];
}

export interface CandidateInterviewCriterion {
  requirementItemId?: number;
  criterionTitle: string;
  score: number;
  feedback?: string;
}

export interface EmployeeProfileDetail {
  employeeId: number;
  avatarUrl?: string;
  gender?: string;
  dateOfBirth?: string;
  placeOfBirth?: string;
  identityNumber?: string;
  identityIssueDate?: string;
  identityIssuePlace?: string;
  taxCode?: string;
  permanentAddress?: string;
  currentAddress?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyRelation?: string;
  bankAccountNumber?: string;
  bankName?: string;
  bankBranch?: string;
  educationLevel?: string;
  major?: string;
  university?: string;
  certificatesJson?: string;
  updatedAt?: string;
}

export interface EmployeeDependent {
  id: number;
  employeeId: number;
  fullName: string;
  relationship: string;
  dateOfBirth?: string;
  identityOrBirthCertNo?: string;
  taxCode?: string;
  effectiveFrom: string;
  effectiveTo?: string;
  attachmentUrl?: string;
  createdAt: string;
}

export interface CertificateItem {
  id: string;
  name: string;
  issuer?: string;
  issueDate?: string;
  expiryDate?: string;
  fileUrl?: string;
  fileName?: string;
}

export interface LaborContract {
  id: number;
  employeeId: number;
  employeeCode?: string;
  employeeName?: string;
  companyId?: number;
  companyName?: string;
  parentContractId?: number;
  contractNumber: string;
  contractType: 'PROBATION' | 'FIXED_1Y' | 'FIXED_3Y' | 'INDEFINITE' | 'COLLABORATOR' | 'APPENDIX';
  signDate: string;
  effectiveDate: string;
  expiryDate?: string;
  baseSalary: number;
  allowanceTotal: number;
  allowancesJson?: string;
  scanFileUrl?: string;
  status: 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED';
  daysRemaining?: number;
  createdAt: string;
}

export interface SocialInsurance {
  employeeId: number;
  employeeCode?: string;
  employeeName?: string;
  companyId?: number;
  companyName?: string;
  employmentStatus?: string;
  socialInsuranceNo?: string;
  healthInsuranceNo?: string;
  hospitalCode?: string;
  hospitalName?: string;
  bookStatus: 'COMPANY_HOLDING' | 'EMPLOYEE_HOLDING' | 'MERGING' | 'FINALIZED';
  currentInsuredSalary: number;
  isParticipating: boolean;
  updatedAt?: string;
}

export interface InsuranceHistory {
  id: number;
  employeeId: number;
  employeeCode?: string;
  employeeName?: string;
  companyId?: number;
  companyName?: string;
  changeType: 'INCREASE' | 'DECREASE' | 'SALARY_ADJUST' | 'SICK_LEAVE' | 'MATERNITY';
  effectiveMonth: string;
  salaryAmount: number;
  reason?: string;
  status: 'SUGGESTED' | 'SUBMITTED' | 'APPROVED';
  createdAt: string;
}

export interface CareerHistory {
  id: number;
  employeeId: number;
  eventType: 'ONBOARDING' | 'TRANSFER' | 'PROMOTION' | 'SALARY_CHANGE' | 'REWARD' | 'DISCIPLINE' | 'RESIGNATION';
  effectiveDate: string;
  fromCompanyId?: number;
  fromCompanyName?: string;
  toCompanyId?: number;
  toCompanyName?: string;
  fromPositionTitle?: string;
  toPositionTitle?: string;
  oldSalary?: number;
  newSalary?: number;
  decisionNumber?: string;
  description: string;
  attachmentUrl?: string;
  createdAt: string;
}

export interface OffboardingRequest {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  companyId: number;
  companyName: string;
  resignType: 'VOLUNTARY' | 'TERMINATED' | 'CONTRACT_EXPIRED';
  expectedLastWorkingDate: string;
  handoverToEmployeeId?: number;
  handoverEmployeeName?: string;
  status: 'IN_PROGRESS' | 'READY_FOR_DIRECTOR' | 'COMPLETED' | 'CANCELLED';
  directorApprovedBy?: number;
  directorName?: string;
  directorApprovedAt?: string;
  totalChecklistItems?: number;
  confirmedChecklistItems?: number;
  isReadyForDirector?: boolean;
  createdAt: string;
}

export interface OffboardingChecklist {
  id: number;
  offboardingId: number;
  category: 'PHYSICAL_ASSET' | 'DIGITAL_DATA' | 'ONGOING_TASKS' | 'INSURANCE_PAYROLL';
  itemName: string;
  isConfirmed: boolean;
  confirmedByUserId?: number;
  confirmedByName?: string;
  confirmedAt?: string;
  note?: string;
}

export interface DailyWorkLog {
  id?: number;
  employeeId: number;
  workDate: string;
  keyTasks: string;
  progressPercent: number;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED' | 'NOT_SUBMITTED';
  notes?: string;
  hasPunchedIn?: boolean;
  firstInTime?: string;
  lastOutTime?: string;
  hasSubmittedTasks?: boolean;
  updatedAt?: string;
}

export interface EmployeeProfile360 {
  employee: Employee & {
    isUserActive?: boolean;
    createdAt?: string;
  };
  profile: EmployeeProfileDetail;
  dependents: EmployeeDependent[];
  contracts: LaborContract[];
  activeContract?: LaborContract;
  insurance?: SocialInsurance;
  insuranceHistories: InsuranceHistory[];
  careerHistories: CareerHistory[];
  leaveFund?: {
    year: number;
    annualOpening: number;
    carryOpening: number;
    compOpening: number;
    totalUsed: number;
    totalAvailable: number;
  };
}

// =========================================================================
// PHASE II: PROJECTS, TASKS & CHECKLISTS
// =========================================================================

export interface Project {
  id: number;
  companyId: number;
  companyName?: string;
  companyCode?: string;
  departmentId?: number;
  departmentName?: string;
  departmentIds?: number[];
  departmentNames?: string[];
  code: string;
  name: string;
  description?: string;
  ownerEmployeeId: number;
  ownerName?: string;
  ownerCode?: string;
  startDate: string;
  dueDate: string;
  progressPercent: number;
  status: 'PLANNING' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  useDeliverables?: boolean;
  finalDeliverableUrl?: string;
  directorApprovedAt?: string;
  createdAt: string;
  totalTasks?: number;
  completedTasks?: number;
  blockedTasks?: number;
  isOverdue?: boolean;
}

export interface ProjectDeliverable {
  id: number;
  projectId: number;
  departmentId: number;
  departmentName?: string;
  requirementItemId?: number;
  title: string;
  leadEmployeeId: number;
  leadName?: string;
  dueDate: string;
  requireEvidence: boolean;
  evidenceFileUrl?: string;
  needDirectorApproval: boolean;
  status: 'IN_PROGRESS' | 'READY_TO_SUBMIT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  progressPercent: number;
  approvedByUserId?: number;
  approvedAt?: string;
  directorNote?: string;
  tasks?: TaskItem[];
}

export interface TaskChecklistItem {
  id: number;
  taskId: number;
  stepOrder: number;
  itemTitle: string;
  isCompleted: boolean;
  completedByUserId?: number;
  completedAt?: string;
}

export interface TaskItem {
  id: number;
  taskType: 'PROJECT' | 'RECURRING' | 'TODO';
  projectId?: number;
  deliverableId?: number;
  requirementItemId?: number;
  projectName?: string;
  projectCode?: string;
  companyId: number;
  companyName?: string;
  companyCode?: string;
  departmentId?: number;
  departmentName?: string;
  title: string;
  description?: string;
  assigneeId: number;
  assigneeName?: string;
  assigneeCode?: string;
  backupAssigneeId?: number;
  backupName?: string;
  backupCode?: string;
  assignedByUserId: number;
  startDate?: string;
  dueDate: string;
  completedAt?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
  blockerReason?: string;
  progressPercent: number;
  recurrenceRule?: string;
  isTemplate: boolean;
  requireAttachment: boolean;
  attachmentType?: 'FILE' | 'LINK' | null;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  createdAt: string;
  totalChecklists?: number;
  completedChecklists?: number;
  isOverdue?: boolean;
}

