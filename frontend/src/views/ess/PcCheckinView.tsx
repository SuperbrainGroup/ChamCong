import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { usePlatform } from '../../context/PlatformContext';
import {
  attendanceApi,
  devicesApi,
  requestsApi,
  profileApi,
  timesheetApi,
  notificationsApi
} from '../../api/client';
import type {
  PunchState,
  UserRequestItem,
  LeaveBalanceSummary,
  PublishedTimesheetData,
  EmployeeDevice
} from '../../types';
import { convertMultipleImagesToWebP } from '../../utils/imageToWebp';
import { DateInput } from '../../components/DateInput';
import { EvidenceUpload } from '../../components/EvidenceUpload';
import { PersonalTimesheetView } from './PersonalTimesheetView';
import { EmployeeScheduleView } from './EmployeeScheduleView';
import {
  Clock,
  MapPin,
  Wifi,
  Calendar,
  FileText,
  User,
  ShieldCheck,
  Smartphone,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Plus,
  RefreshCw,
  Bell,
  Upload,
  X,
  Copy,
  Edit3,
  Check,
  Send,
  HelpCircle,
  ChevronRight,
  Info,
  Lock,
  Paperclip,
  Eye,
  Trash2,
  Edit2,
  WifiOff
} from 'lucide-react';

interface PcCheckinViewProps {
  initialTab?: 'checkin' | 'schedule' | 'history' | 'requests' | 'device';
  onSwitchToMobile?: () => void;
  onNavigate?: (view: string) => void;
}

export const PcCheckinView: React.FC<PcCheckinViewProps> = ({
  initialTab = 'checkin',
  onSwitchToMobile,
  onNavigate
}) => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { settings } = usePlatform();

  const isEligibleForSchedule = user?.employeeType === 'PARTTIME' || user?.employeeType === 'REMOTE';
  const effectiveInitialTab = (!isEligibleForSchedule && initialTab === 'schedule') ? 'checkin' : initialTab;

  const [activeTab, setActiveTab] = useState<'checkin' | 'schedule' | 'history' | 'requests' | 'device'>(effectiveInitialTab);
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Sync activeTab khi Navbar trên thay đổi initialTab (điều hướng từ ngoài)
  useEffect(() => {
    if (!isEligibleForSchedule && initialTab === 'schedule') {
      setActiveTab('checkin');
      if (onNavigate) onNavigate('ess-portal');
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, isEligibleForSchedule]);

  // Trạng thái Chấm công
  const [punchState, setPunchState] = useState<PunchState | null>(null);
  const [punching, setPunching] = useState(false);
  const [punchCooldownSeconds, setPunchCooldownSeconds] = useState<number>(0);

  // Đồng hồ thời gian thực
  const [currentTime, setCurrentTime] = useState(new Date());

  // Tự động kiểm tra cập nhật trạng thái mở nút Check-out khi đang trong ca
  useEffect(() => {
    if (!punchState?.hasValidCheckin || punchState?.canCheckout || punchState?.currentMode === 'COMPLETED') return;
    const interval = setInterval(async () => {
      try {
        const state = await attendanceApi.getState();
        setPunchState(state);
      } catch { }
    }, 20000);
    return () => clearInterval(interval);
  }, [punchState?.hasValidCheckin, punchState?.canCheckout, punchState?.currentMode]);

  // Tự động nhận diện loại thiết bị đang truy cập
  const isCurrentClientMobile = useMemo(() => {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (window.innerWidth <= 768 && !window.location.search.includes('desktop'));
  }, []);

  // Thiết bị & MAC Address (chỉ đọc - không cho phép chỉnh sửa để tránh gian lận)
  const [myDevices, setMyDevices] = useState<{ mobile: EmployeeDevice | null; pc: EmployeeDevice | null }>({ mobile: null, pc: null });
  const [macAddress, setMacAddress] = useState<string>('');
  const [copiedMac, setCopiedMac] = useState(false);
  const [registeringMac, setRegisteringMac] = useState(false);
  const [registeringMobile, setRegisteringMobile] = useState(false);

  // Lịch sử & Thống kê
  const [attendanceHistory, setAttendanceHistory] = useState<any[]>([]);
  const [leaveBalance, setLeaveBalance] = useState<LeaveBalanceSummary | null>(null);
  const [publishedTimesheet, setPublishedTimesheet] = useState<PublishedTimesheetData | null>(null);
  const [historyMode, setHistoryMode] = useState<'TIMESHEET' | 'RAW_LOGS'>('TIMESHEET');

  // Đơn từ & Giải trình
  const [myRequests, setMyRequests] = useState<UserRequestItem[]>([]);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showRegulModal, setShowRegulModal] = useState(false);
  const [leaveCode, setLeaveCode] = useState('P');
  const [leaveFromDate, setLeaveFromDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveToDate, setLeaveToDate] = useState(new Date().toISOString().split('T')[0]);
  const [leaveDayPart, setLeaveDayPart] = useState<'FULL' | 'MORNING' | 'AFTERNOON'>('FULL');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveFiles, setLeaveFiles] = useState<File[]>([]);

  const [regulDate, setRegulDate] = useState(new Date().toISOString().split('T')[0]);
  const [regulInTime, setRegulInTime] = useState('08:00');
  const [regulOutTime, setRegulOutTime] = useState('17:00');
  const [regulReasonCode, setRegulReasonCode] = useState('Quên bấm');
  const [regulReason, setRegulReason] = useState('');
  const [regulFiles, setRegulFiles] = useState<File[]>([]);

  // State Chỉnh sửa đơn
  const [editingRequest, setEditingRequest] = useState<UserRequestItem | null>(null);
  const [editRequestType, setEditRequestType] = useState<'LEAVE' | 'REGULARIZATION'>('LEAVE');
  const [editLeaveCode, setEditLeaveCode] = useState('P');
  const [editFromDate, setEditFromDate] = useState('');
  const [editToDate, setEditToDate] = useState('');
  const [editDayPart, setEditDayPart] = useState<'FULL' | 'MORNING' | 'AFTERNOON'>('FULL');
  const [editInTime, setEditInTime] = useState('08:00');
  const [editOutTime, setEditOutTime] = useState('17:00');
  const [editReasonCode, setEditReasonCode] = useState('Quên bấm');
  const [editReason, setEditReason] = useState('');
  const [editNewFiles, setEditNewFiles] = useState<File[]>([]);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // State Xem tệp minh chứng
  const [viewingAttachmentReq, setViewingAttachmentReq] = useState<UserRequestItem | null>(null);
  const [previewAttachmentId, setPreviewAttachmentId] = useState<number | null>(null);

  const handleOpenAttachments = async (req: UserRequestItem) => {
    setViewingAttachmentReq(req);
    try {
      const detail = await requestsApi.getById(req.requestId);
      if (detail) {
        setViewingAttachmentReq(detail);
      }
    } catch (err) {
      console.error('Lỗi khi nạp chi tiết đơn:', err);
    }
  };

  // 1. Đồng hồ thời gian thực
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 2. Lấy hoặc sinh MAC Address cho máy tính PC
  const getOrInitMacAddress = (): string => {
    let mac = localStorage.getItem('device_mac_address');
    if (!mac) {
      const hex = '0123456789ABCDEF';
      const randomByte = () => hex[Math.floor(Math.random() * 16)] + hex[Math.floor(Math.random() * 16)];
      mac = `02:${randomByte()}:${randomByte()}:${randomByte()}:${randomByte()}:${randomByte()}`;
      localStorage.setItem('device_mac_address', mac);
    }
    return mac;
  };

  useEffect(() => {
    const mac = getOrInitMacAddress();
    setMacAddress(mac);
    const loginWarn = sessionStorage.getItem('device_login_warning');
    if (loginWarn) {
      addToast(loginWarn, 'warning');
      sessionStorage.removeItem('device_login_warning');
    }
  }, []);

  // 3. Tải dữ liệu ban đầu
  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [stateRes, devRes, balRes] = await Promise.allSettled([
        attendanceApi.getState(),
        devicesApi.getMyDevices(),
        profileApi.getLeaveBalance()
      ]);

      if (stateRes.status === 'fulfilled') setPunchState(stateRes.value);
      if (devRes.status === 'fulfilled') {
        setMyDevices(devRes.value);
        if (devRes.value.pc?.fingerprintHash) {
          setMacAddress(devRes.value.pc.fingerprintHash);
          localStorage.setItem('device_mac_address', devRes.value.pc.fingerprintHash);
        }
      }
      if (balRes.status === 'fulfilled') setLeaveBalance(balRes.value);
    } catch (err) {
      console.error('Lỗi tải dữ liệu PC Checkin:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await loadInitialData();
      window.dispatchEvent(new CustomEvent('notification-updated'));
      if (activeTab === 'history') {
        const hist = await attendanceApi.getHistory();
        setAttendanceHistory(hist);
      } else if (activeTab === 'requests') {
        const reqs = await requestsApi.getMyRequests();
        setMyRequests(reqs);
      }
      addToast('Đã làm mới dữ liệu thành công!', 'success');
    } catch {
      addToast('Không thể làm mới dữ liệu.', 'warning');
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    if (activeTab === 'history') {
      attendanceApi.getHistory().then(setAttendanceHistory).catch(() => { });
      timesheetApi.getMyTimesheet(0).then(setPublishedTimesheet).catch(() => { });
    } else if (activeTab === 'requests') {
      requestsApi.getMyRequests().then(setMyRequests).catch(() => { });
    }
  }, [activeTab]);

  // Đếm ngược 60s cooldown
  useEffect(() => {
    if (punchCooldownSeconds <= 0) return;
    const interval = setInterval(() => {
      setPunchCooldownSeconds(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [punchCooldownSeconds]);

  // Thông tin MAC và trạng thái ràng buộc
  const registeredMac = myDevices.pc?.fingerprintHash;
  const isMacRegistered = !!registeredMac;
  const currentMac = macAddress || getOrInitMacAddress();
  const isMacMatch = isMacRegistered && registeredMac.toUpperCase() === currentMac.toUpperCase();
  const isMacMismatch = isMacRegistered && !isMacMatch;

  // Đăng ký MAC Address cho máy tính PC này
  const handleRegisterMac = async () => {
    const targetMac = macAddress || getOrInitMacAddress();
    setRegisteringMac(true);
    try {
      const res = await devicesApi.registerMacAddress({
        macAddress: targetMac,
        deviceName: `PC - ${user?.fullName || 'Máy tính'}`
      });
      addToast(res.message || 'Đăng ký địa chỉ MAC cho máy tính thành công!', 'success');
      const devs = await devicesApi.getMyDevices();
      setMyDevices(devs);
      if (devs.pc?.fingerprintHash) {
        setMacAddress(devs.pc.fingerprintHash);
        localStorage.setItem('device_mac_address', devs.pc.fingerprintHash);
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Không thể đăng ký MAC Address. Vui lòng kiểm tra lại!';
      addToast(msg, 'error');
    } finally {
      setRegisteringMac(false);
    }
  };

  // Đăng ký thiết bị di động (khi truy cập từ Mobile)
  const handleRegisterMobile = async () => {
    setRegisteringMobile(true);
    try {
      const os = /iPhone|iPad/i.test(navigator.userAgent) ? 'iOS' :
        /Android/i.test(navigator.userAgent) ? 'Android' : 'Mobile';
      const browser = /Chrome/i.test(navigator.userAgent) ? 'Chrome Mobile' :
        /Safari/i.test(navigator.userAgent) ? 'Safari Mobile' : 'Mobile Browser';
      const fp = getOrInitMacAddress();
      const res = await devicesApi.register({
        deviceType: 'MOBILE',
        deviceName: `Mobile - ${user?.fullName || 'Di động'}`,
        operatingSystem: os,
        browserInfo: browser,
        fingerprintHash: fp
      });
      if (res.secretToken) {
        localStorage.setItem('device_secret', res.secretToken);
      }
      addToast(res.message || 'Đăng ký thiết bị di động thành công! Đang chờ HCNS phê duyệt hoặc đã được kích hoạt.', 'success');
      const devs = await devicesApi.getMyDevices();
      setMyDevices(devs);
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Không thể đăng ký thiết bị di động.', 'error');
    } finally {
      setRegisteringMobile(false);
    }
  };

  // Thao tác sao chép MAC (chỉ đọc - không cho chỉnh sửa)
  const handleCopyMac = () => {
    if (macAddress) {
      navigator.clipboard.writeText(macAddress);
      setCopiedMac(true);
      addToast('Đã sao chép địa chỉ MAC vào bộ nhớ tạm!', 'success');
      setTimeout(() => setCopiedMac(false), 2000);
    }
  };

  // Mở nhanh modal giải trình công đã điền sẵn giờ vào ca sáng
  const handleOpenQuickRegularization = () => {
    const todayStr = punchState?.workDate || new Date().toISOString().split('T')[0];
    const shiftStart = punchState?.shift?.shiftStart || '08:00';
    const nowTimeStr = currentTime.toTimeString().substring(0, 5);
    setRegulDate(todayStr);
    setRegulInTime(shiftStart);
    setRegulOutTime(nowTimeStr);
    setRegulReasonCode('Quên bấm');
    setRegulReason('Quên điểm danh vào ca khi đến giờ chuẩn bị ra về');
    setShowRegulModal(true);
  };

  // THỰC HIỆN ĐIỂM DANH CHECK-IN / CHECK-OUT TRÊN PC
  const handlePcPunch = async (specificType?: 'AUTO' | 'CHECK_IN' | 'CHECK_OUT') => {
    if (punchState?.currentMode === 'COMPLETED') {
      addToast('Hôm nay bạn đã hoàn thành đủ 1 lượt Check-in và 1 lượt Check-out. Hệ thống không cho phép chấm công thêm để tránh dữ liệu trùng lặp.', 'info');
      return;
    }

    if (punchState?.hasValidCheckin && !punchState?.canCheckout) {
      addToast(`Bạn vừa Check-in lúc ${punchState?.firstPunchTime || ''}. Để tránh bấm nhầm Check-out khi vừa vào làm, ca làm việc cần tối thiểu 30 phút trước khi Check-out (còn lại ${punchState?.remainingMinutesToCheckout ?? 30} phút).`, 'warning');
      return;
    }

    if (punchCooldownSeconds > 0) {
      addToast(`Thao tác quá nhanh. Vui lòng đợi ${punchCooldownSeconds} giây nữa.`, 'warning');
      return;
    }

    if (!navigator.onLine) {
      addToast('Không có kết nối mạng Internet. Vui lòng kiểm tra kết nối mạng của bạn.', 'error');
      return;
    }

    // 1. Kiểm tra tài khoản đã đăng ký MAC chưa
    if (!isMacRegistered) {
      addToast('Tài khoản của bạn chưa đăng ký MAC Address cho máy tính. Vui lòng vào tab "Thiết Bị & Địa Chỉ MAC" và bấm "Đăng ký MAC Address" trước khi chấm công!', 'error');
      setActiveTab('device');
      if (onNavigate) onNavigate('ess-devices');
      return;
    }

    // 2. Kiểm tra MAC có khớp với máy đã đăng ký không
    if (isMacMismatch) {
      addToast(`Địa chỉ MAC của máy tính này (${currentMac}) không khớp với thiết bị đã đăng ký (${registeredMac}). Hệ thống chặn chấm công từ máy lạ để tránh gian lận!`, 'error');
      return;
    }

    // 3. Kiểm tra mạng Wi-Fi/LAN văn phòng (tránh laptop mang ra ngoài mạng check-in)
    if (punchState?.hasBranchNetworks && punchState?.isNetworkOk === false && !punchState?.isRemoteEmployee) {
      addToast(`Bạn đang kết nối mạng ngoài văn phòng (IP: ${punchState?.clientPublicIp}). Quy định chấm công máy tính yêu cầu kết nối mạng Wi-Fi/LAN của hội sở ${punchState?.branchCode || ''} để xác nhận hiện diện!`, 'error');
      return;
    }

    setPunching(true);

    try {
      const targetPunchType = specificType || (punchState?.canCheckout ? 'CHECK_OUT' : (punchState?.currentMode === 'NEED_EXPLANATION' ? 'CHECK_OUT' : 'AUTO'));
      const result = await attendanceApi.punch({
        channel: 'PC_WEB',
        macAddress: currentMac,
        punchType: targetPunchType
      });

      setPunchCooldownSeconds(60);

      const state = await attendanceApi.getState();
      setPunchState(state);

      const devs = await devicesApi.getMyDevices();
      setMyDevices(devs);

      const timeStr = result.checkTimeLocal ? (result.checkTimeLocal.split(' ')[1] || result.checkTimeLocal) : '';
      const isCheckoutAction = targetPunchType === 'CHECK_OUT' || punchState?.canCheckout;
      const modeLabel = isCheckoutAction ? 'Ra về (Check-out)' : 'Vào làm (Check-in)';

      if (result.needsExplanation) {
        addToast(`✅ Điểm danh ${modeLabel} thành công! Giờ ghi nhận: ${timeStr}. Vui lòng nộp giải trình bổ sung giờ vào ca sáng.`, 'warning');
        handleOpenQuickRegularization();
      } else {
        addToast(`✅ Điểm danh ${modeLabel} thành công! Giờ ghi nhận: ${timeStr} (MAC: ${currentMac})`, 'success');
      }

      // Tải lại lịch sử nếu tab history mở
      if (activeTab === 'history') {
        const hist = await attendanceApi.getHistory();
        setAttendanceHistory(hist);
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Có lỗi xảy ra khi chấm công.';
      if (msg.includes('Thao tác quá nhanh') || msg.includes('60 giây')) {
        setPunchCooldownSeconds(60);
        addToast(msg, 'warning');
      } else {
        addToast(msg, 'error');
      }
    } finally {
      setPunching(false);
    }
  };

  // Nộp đơn nghỉ phép
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingLeave(true);
    try {
      // Tự động chuyển đổi ảnh minh chứng sang WebP trước khi gửi lên máy chủ
      const converted = await convertMultipleImagesToWebP(leaveFiles, 0.82);
      const webpFiles = converted.map(c => c.file);

      const formData = new FormData();
      formData.append('requestType', 'LEAVE');
      formData.append('leaveCode', leaveCode === '1/2P' ? 'P/2' : leaveCode);
      formData.append('fromDate', leaveFromDate);
      formData.append('toDate', leaveToDate);
      formData.append('dayPart', leaveDayPart);
      formData.append('reason', leaveReason);
      webpFiles.forEach(file => formData.append('files', file));

      await requestsApi.submit(formData);
      addToast('Gửi đơn nghỉ phép thành công. Đang chờ HCNS phê duyệt.', 'success');
      setShowLeaveModal(false);
      setLeaveReason('');
      setLeaveFiles([]);
      const reqs = await requestsApi.getMyRequests();
      setMyRequests(reqs);
      window.dispatchEvent(new CustomEvent('notification-updated'));
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Có lỗi khi gửi đơn.', 'error');
    } finally {
      setSubmittingLeave(false);
    }
  };

  // Nộp giải trình chấm công
  const [submittingRegul, setSubmittingRegul] = useState(false);
  const handleSubmitRegularization = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRegul(true);
    try {
      // Tự động chuyển đổi ảnh minh chứng sang WebP trước khi gửi lên máy chủ
      const converted = await convertMultipleImagesToWebP(regulFiles, 0.82);
      const webpFiles = converted.map(c => c.file);

      const formData = new FormData();
      formData.append('requestType', 'REGULARIZATION');
      formData.append('fromDate', regulDate);
      formData.append('toDate', regulDate);
      formData.append('actualIn', regulInTime);
      formData.append('actualOut', regulOutTime);
      formData.append('reasonCode', regulReasonCode);
      formData.append('reason', regulReason);
      webpFiles.forEach(file => formData.append('files', file));

      await requestsApi.submit(formData);
      addToast('Gửi giải trình chấm công thành công. Đang chờ HCNS xem xét.', 'success');
      setShowRegulModal(false);
      setRegulReason('');
      setRegulFiles([]);
      const reqs = await requestsApi.getMyRequests();
      setMyRequests(reqs);
      window.dispatchEvent(new CustomEvent('notification-updated'));
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Có lỗi khi gửi giải trình.', 'error');
    } finally {
      setSubmittingRegul(false);
    }
  };

  // Mở modal chỉnh sửa đơn
  const handleOpenEditRequest = (req: UserRequestItem) => {
    setEditingRequest(req);
    setEditRequestType(req.requestType);
    setEditFromDate(req.fromDate);
    setEditToDate(req.toDate || req.fromDate);
    setEditReason(req.reason || '');
    setEditNewFiles([]);

    if (req.requestType === 'LEAVE') {
      setEditLeaveCode(req.leaveCode || 'P');
      setEditDayPart((req.dayPart as any) || 'FULL');
    } else {
      setEditInTime(req.actualTimeIn || '08:00');
      setEditOutTime(req.actualTimeOut || '17:00');
      setEditReasonCode(req.reasonCode || 'Quên bấm');
    }
  };

  // Lưu cập nhật đơn
  const handleSaveEditRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRequest) return;
    setSubmittingEdit(true);

    try {
      const converted = await convertMultipleImagesToWebP(editNewFiles, 0.82);
      const webpFiles = converted.map(c => c.file);

      const formData = new FormData();
      formData.append('requestType', editRequestType);
      formData.append('fromDate', editFromDate);
      formData.append('reason', editReason);

      if (editRequestType === 'LEAVE') {
        formData.append('toDate', editToDate);
        formData.append('leaveCode', editLeaveCode === '1/2P' ? 'P/2' : editLeaveCode);
        formData.append('dayPart', editDayPart);
      } else {
        formData.append('toDate', editFromDate);
        formData.append('actualIn', editInTime);
        formData.append('actualOut', editOutTime);
        formData.append('reasonCode', editReasonCode);
      }

      webpFiles.forEach(f => formData.append('files', f));

      await requestsApi.update(editingRequest.requestId, formData);
      addToast('Cập nhật đơn thành công!', 'success');
      setEditingRequest(null);
      setEditNewFiles([]);

      const updatedList = await requestsApi.getMyRequests();
      setMyRequests(updatedList);
      window.dispatchEvent(new CustomEvent('notification-updated'));
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Có lỗi khi cập nhật đơn.', 'error');
    } finally {
      setSubmittingEdit(false);
    }
  };

  // Xóa tệp minh chứng khi đang chỉnh sửa đơn
  const handleDeleteExistingAttachment = async (attachmentId: number) => {
    if (!confirm('Bạn có chắc muốn xóa tệp minh chứng này?')) return;
    try {
      await requestsApi.deleteAttachment(attachmentId);
      addToast('Đã xóa tệp minh chứng.', 'success');
      if (editingRequest) {
        setEditingRequest(prev => prev ? {
          ...prev,
          attachments: prev.attachments?.filter(a => a.attachmentId !== attachmentId),
          attachmentCount: Math.max(0, (prev.attachmentCount || 1) - 1)
        } : null);
      }
      const updatedList = await requestsApi.getMyRequests();
      setMyRequests(updatedList);
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Lỗi khi xóa tệp minh chứng.', 'error');
    }
  };

  // Hủy đơn
  const handleCancelRequest = async (requestId: number) => {
    if (!confirm('Bạn có chắc chắn muốn hủy đơn này?')) return;
    try {
      await requestsApi.cancel(requestId);
      addToast('Đã hủy đơn thành công.', 'success');
      const list = await requestsApi.getMyRequests();
      setMyRequests(list);
      window.dispatchEvent(new CustomEvent('notification-updated'));
    } catch (err: any) {
      addToast(err.response?.data?.message || 'Lỗi khi hủy đơn.', 'error');
    }
  };

  // Tính trạng thái chấm công (mỗi ngày 1 lần Check-in, 1 lần Check-out)
  const isCompleted = punchState?.currentMode === 'COMPLETED' || (!!punchState?.firstPunchTime && !!punchState?.lastPunchTime);
  const isNeedExplanation = punchState?.currentMode === 'NEED_EXPLANATION' && !isCompleted;
  const isWorkingNotCheckedIn = punchState?.currentMode === 'WORKING_NOT_CHECKED_IN' && !isCompleted;
  const isCheckout = (punchState?.currentMode === 'CHECK_OUT' || (!!punchState?.canCheckout && !!punchState?.hasValidCheckin)) && !isCompleted && !isNeedExplanation;
  const isWorking = (punchState?.currentMode === 'CHECKED_IN' || (!punchState?.canCheckout && !!punchState?.hasValidCheckin)) && !isCompleted && !isNeedExplanation && !isCheckout;

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* CẢNH BÁO NẾU TÀI KHOẢN CHƯA LIÊN KẾT MÃ NHÂN VIÊN */}
      {!user?.employeeCode && (
        <div style={{
          backgroundColor: '#FFFBEB',
          border: '1px solid #FDE68A',
          borderRadius: '12px',
          padding: '14px 18px',
          color: '#92400E',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertTriangle size={20} color="#D97706" />
            <div>
              <div style={{ fontWeight: 800, fontSize: '14px' }}>Tài khoản này chưa liên kết với Mã Nhân Viên</div>
              <div style={{ fontSize: '13px', color: '#B45309', marginTop: '2px' }}>
                Để sử dụng đầy đủ tính năng điểm danh cá nhân hoặc nộp đơn cho chính mình, bạn cần liên kết tài khoản này với một Mã Nhân viên trong hệ thống.
              </div>
            </div>
          </div>
          {(user?.role === 'Admin' || user?.role === 'HR') && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('admin-users')}
              style={{
                backgroundColor: '#0056B3',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '8px 14px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              Liên kết Mã NV ngay →
            </button>
          )}
        </div>
      )}

      {/* THANH ĐIỀU HƯỚNG CÁC TÍNH NĂNG CÁ NHÂN (chỉ hiển thị cho Nhân viên; Quản trị & HR đã có thanh điều hướng Sidebar) */}
      {user?.role === 'Employee' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#FFFFFF',
            padding: '6px 8px',
            borderRadius: '12px',
            border: '1px solid var(--neutral-200)',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            overflowX: 'auto',
            scrollbarWidth: 'none'
          }}
        >
          {[
            { id: 'checkin' as const, viewId: 'ess-portal', label: 'Điểm Danh & Chấm Công', icon: Monitor },
            ...(isEligibleForSchedule ? [{ id: 'schedule' as const, viewId: 'ess-schedules', label: 'Đăng Ký Chỗ Làm & Lịch', icon: Calendar }] : []),
            { id: 'history' as const, viewId: 'ess-history', label: 'Lịch Sử & Bảng Công', icon: Clock },
            { id: 'requests' as const, viewId: 'ess-requests', label: 'Đơn Nghỉ Phép & Giải Trình', icon: FileText },
            { id: 'device' as const, viewId: 'ess-devices', label: 'Thiết Bị & Địa Chỉ MAC', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (onNavigate) onNavigate(tab.viewId);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: isActive ? '#0056B3' : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--neutral-700)',
                  fontWeight: isActive ? 700 : 600,
                  fontSize: '13px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.backgroundColor = '#F1F5F9';
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <Icon size={16} color={isActive ? '#FFFFFF' : 'var(--neutral-500)'} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* TAB MỚI: ĐĂNG KÝ CHỖ LÀM & LỊCH LÀM VIỆC DẠNG CALENDAR GRID (CHỈ PARTTIME & REMOTE) */}
      {isEligibleForSchedule && activeTab === 'schedule' && (
        <EmployeeScheduleView />
      )}

      {/* TAB 1: ĐIỂM DANH CHECK-IN / CHECK-OUT TRÊN PC                  */}
      {/* ============================================================== */}
      {activeTab === 'checkin' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* 2. THẺ TỔNG QUAN & ĐỒNG HỒ THỜI GIAN THỰC (4 STAT CARDS) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '16px'
          }}>
            {/* Card 1: Đồng hồ & Ngày hiện tại */}
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '16px 20px',
              boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {currentTime.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#0056B3', marginTop: '4px' }}>
                {currentTime.toLocaleTimeString('vi-VN')}
              </div>
              <div style={{ fontSize: '12px', color: '#16A34A', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#16A34A', display: 'inline-block' }} />
                Hệ thống chấm công trực tuyến
              </div>
            </div>

            {/* Card 2: Trạng thái ca làm việc */}
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '16px 20px',
              boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Trạng thái hôm nay
              </div>
              <div style={{
                fontSize: '18px',
                fontWeight: 800,
                marginTop: '6px',
                color: isCompleted ? '#16A34A' : isWorking ? '#0056B3' : isCheckout ? '#16A34A' : isNeedExplanation ? '#DC2626' : '#D97706'
              }}>
                {isCompleted ? '✅ Đã hoàn thành ca' : isWorking ? '⚡ Đang trong ca làm' : isCheckout ? (punchState?.shift?.isCheckoutWindow ? '🕒 Chuẩn bị tan ca & Checkout' : '🕒 Sẵn sàng Check-out') : isNeedExplanation ? '⚠️ Chưa Check-in (Cần giải trình)' : isWorkingNotCheckedIn ? '⚠️ Đang trong ca (Chưa Check-in)' : '🕒 Chưa bấm Check-in'}
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '6px' }}>
                {punchState?.firstPunchTime ? `Vào: ${punchState.firstPunchTime}` : (punchState?.shift ? `Ca: ${punchState.shift.shiftStart} – ${punchState.shift.shiftEnd}` : 'Chưa có giờ vào')}
                {punchState?.lastPunchTime ? ` · Ra: ${punchState.lastPunchTime}` : ''}
              </div>
            </div>

            {/* Card 3: Số lượt bấm trong ngày */}
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '16px 20px',
              boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Lượt điểm danh hôm nay
              </div>
              <div style={{
                fontSize: '28px',
                fontWeight: 800,
                color: (punchState?.validPunchCount ?? punchState?.todayPunchCount ?? 0) >= 2 ? '#15803D' : (punchState?.validPunchCount ?? punchState?.todayPunchCount ?? 0) === 1 ? '#0284C7' : '#0F172A',
                marginTop: '4px'
              }}>
                {punchState?.validPunchCount ?? punchState?.todayPunchCount ?? 0} / 2 <span style={{ fontSize: '14px', fontWeight: 600, color: '#64748B' }}>lượt</span>
              </div>
              <div style={{ fontSize: '12px', fontWeight: 500, color: '#64748B', marginTop: '4px' }}>
                {(punchState?.validPunchCount ?? punchState?.todayPunchCount ?? 0) >= 2
                  ? '✅ Đã hoàn thành ca (1 Vào, 1 Ra)'
                  : (punchState?.validPunchCount ?? punchState?.todayPunchCount ?? 0) === 1
                    ? (punchState?.lastPunchTime && !punchState?.firstPunchTime
                        ? '⚠️ Đã Check-out · Cần giải trình giờ vào'
                        : '🕒 Đã Check-in · Sẵn sàng Check-out khi tan ca')
                    : (punchState?.punches && punchState.punches.length > 0
                        ? `⚠️ Có ${punchState.punches.length} lượt quẹt (chờ duyệt/giải trình)`
                        : 'Chưa điểm danh (Quy định: 1 Vào & 1 Ra)')}
              </div>
            </div>

            {/* Card 4: Quỹ phép năm */}
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '16px 20px',
              boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
            }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Quỹ phép năm còn lại
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#0F766E', marginTop: '4px' }}>
                {leaveBalance?.available ?? 0} <span style={{ fontSize: '14px', fontWeight: 600, color: '#64748B' }}>ngày</span>
              </div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                Đã dùng: {leaveBalance?.used ?? 0} ngày · Tồn năm trước: {leaveBalance?.carryOpening ?? 0}
              </div>
            </div>
          </div>
          {/* THẺ THÔNG TIN XÁC THỰC MÁY TÍNH & ĐỊA CHỈ MAC */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '20px 24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: '#EFF6FF',
                color: '#0056B3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Monitor size={26} />
              </div>

              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                    ĐỊA CHỈ MAC XÁC THỰC CỦA MÁY TÍNH
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                  {currentMac || 'Đang nhận diện...'}
                  <button
                    type="button"
                    onClick={handleCopyMac}
                    style={{
                      backgroundColor: 'transparent',
                      border: '1px solid #CBD5E1',
                      borderRadius: '6px',
                      padding: '5px 10px',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#475569',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                    title="Sao chép địa chỉ MAC"
                  >
                    {copiedMac ? <Check size={14} color="#16A34A" /> : <Copy size={14} />}
                    {copiedMac ? 'Đã chép' : 'Sao chép'}
                  </button>
                </div>

                {/* Banner cảnh báo chưa đăng ký hoặc sai MAC */}


                {isMacMismatch && (
                  <div style={{
                    marginTop: '10px',
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    fontSize: '12px',
                    color: '#991B1B',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    <XCircle size={15} color="#DC2626" />
                    <span>Máy này ({currentMac}) không khớp với MAC đã đăng ký ({registeredMac}). Hệ thống chặn check-in từ máy lạ!</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* KHUNG THAO TÁC CHẤM CÔNG LỚN (ACTION PUNCH PANEL) */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '32px 24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            textAlign: 'center'
          }}>
            <div style={{ maxWidth: '520px', margin: '0 auto' }}>
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: 1 }}>
                THAO TÁC ĐIỂM DANH MÁY TÍNH
              </div>

              <div style={{
                fontSize: '40px',
                fontWeight: 800,
                color: '#0056B3',
                marginTop: '6px',
                marginBottom: '16px'
              }}>
                {currentTime.toLocaleTimeString('vi-VN')}
              </div>

              {/* THÔNG TIN CA LÀM VIỆC CỦA HỘI SỞ */}
              {punchState?.shift && (
                <div style={{
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '8px 14px',
                  fontSize: '12px',
                  color: '#475569',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  marginBottom: '16px',
                  flexWrap: 'wrap'
                }}>
                  <Clock size={15} color="#0056B3" />
                  <span>Ca làm việc: <strong>{punchState.shift.shiftStart} – {punchState.shift.shiftEnd}</strong></span>
                  <span>•</span>
                  <span>Nghỉ trưa: <strong>{punchState.shift.lunchStart} ({punchState.shift.lunchMinutes}p)</strong></span>
                  <span>•</span>
                  <span>Chuẩn bị ra về từ: <strong style={{ color: '#16A34A' }}>{punchState.shift.checkoutStartTime}</strong></span>
                </div>
              )}

              {/* THANH XÁC THỰC THIẾT BỊ PC & MẠNG WI-FI VĂN PHÒNG */}
              <div style={{
                backgroundColor: (punchState?.hasBranchNetworks && punchState?.isNetworkOk === false && !punchState?.isRemoteEmployee) ? '#FEF2F2' : '#F0FDF4',
                border: `1px solid ${(punchState?.hasBranchNetworks && punchState?.isNetworkOk === false && !punchState?.isRemoteEmployee) ? '#FECACA' : '#BBF7D0'}`,
                borderRadius: '10px',
                padding: '8px 14px',
                fontSize: '12px',
                color: (punchState?.hasBranchNetworks && punchState?.isNetworkOk === false && !punchState?.isRemoteEmployee) ? '#991B1B' : '#166534',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                marginBottom: '16px',
                flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Monitor size={15} color="#0056B3" />
                  <span>MAC: <strong>{currentMac || 'Chưa nhận diện'}</strong> {isMacMatch ? '✓ Khớp' : '(⚠️ Sai máy)'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {(punchState?.hasBranchNetworks && punchState?.isNetworkOk === false && !punchState?.isRemoteEmployee) ? (
                    <>
                      <WifiOff size={15} color="#DC2626" />
                      <span><strong>Mạng ngoài ({punchState?.clientPublicIp})</strong> • Cần Wi-Fi {punchState?.branchCode || 'văn phòng'}</span>
                    </>
                  ) : (
                    <>
                      <Wifi size={15} color="#16A34A" />
                      <span>Mạng: <strong>{punchState?.clientPublicIp || 'Nội bộ'}</strong> (✓ Hợp lệ {punchState?.branchCode ? `— ${punchState.branchCode}` : ''})</span>
                    </>
                  )}
                </div>
              </div>

              {/* Trạng thái hiện tại */}
              <div style={{
                padding: '12px 18px',
                borderRadius: '8px',
                backgroundColor: isCompleted ? '#F0FDF4' : isWorking ? '#EFF6FF' : isCheckout ? '#ECFDF5' : isNeedExplanation ? '#FFF7ED' : isWorkingNotCheckedIn ? '#FEF2F2' : '#FFFBEB',
                border: `1px solid ${isCompleted ? '#BBF7D0' : isWorking ? '#BFDBFE' : isCheckout ? '#A7F3D0' : isNeedExplanation ? '#FDBA74' : isWorkingNotCheckedIn ? '#FECACA' : '#FDE68A'}`,
                color: isCompleted ? '#166534' : isWorking ? '#1E40AF' : isCheckout ? '#065F46' : isNeedExplanation ? '#9A3412' : isWorkingNotCheckedIn ? '#991B1B' : '#92400E',
                fontSize: '13px',
                fontWeight: 600,
                marginBottom: '20px',
                whiteSpace: 'normal',
                textAlign: 'center',
                lineHeight: 1.5
              }}>
                {isCompleted ? (
                  <span>✅ Đã hoàn tất ca hôm nay (Vào: <b>{punchState?.firstPunchTime}</b> — Ra: <b>{punchState?.lastPunchTime}</b>)</span>
                ) : isCheckout ? (
                  <span>⚡ {punchState?.shift?.isCheckoutWindow ? `Đã đến khung giờ chuẩn bị ra về (${punchState?.shift?.checkoutStartTime || '16:30'} – ${punchState?.shift?.shiftEnd || '17:00'})! Bạn có thể điểm danh Ra về.` : `Đang trong ca làm việc (Check-in lúc: ${punchState?.firstPunchTime} — Giờ tan ca: ${punchState?.shift?.shiftEnd || '17:00'}). Bạn có thể điểm danh Ra về (Check-out).`}</span>
                ) : isWorking ? (
                  <span>⚡ Vừa Check-in lúc: <b>{punchState?.firstPunchTime}</b>. Khóa Check-out tối thiểu 30 phút (còn {punchState?.remainingMinutesToCheckout ?? 30} phút).</span>
                ) : isNeedExplanation ? (
                  <span>⚠️ <strong>Bạn chưa điểm danh vào ca lúc sáng.</strong> Hiện tại ({currentTime.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}) đang là khung giờ chuẩn bị ra về ({punchState?.shift?.checkoutStartTime || '16:30'} – {punchState?.shift?.shiftEnd || '17:00'}). Cần gửi đơn giải trình để được ghi nhận công.</span>
                ) : isWorkingNotCheckedIn ? (
                  <span>⚠️ Đang trong giờ làm việc ({punchState?.shift?.shiftStart} – {punchState?.shift?.shiftEnd}) nhưng bạn chưa điểm danh vào ca! Hãy Check-in ngay hoặc làm giải trình nếu quên.</span>
                ) : (
                  <span>👋 Chưa bấm Check-in ca làm việc hôm nay ({punchState?.shift?.shiftStart || '08:00'} – {punchState?.shift?.shiftEnd || '17:00'})</span>
                )}
              </div>

              {/* NÚT BẤM CHẤM CÔNG HOẶC NÚT GIẢI TRÌNH THÔNG MINH */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px', width: '100%' }}>
                {isNeedExplanation ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', width: '100%', maxWidth: '440px' }}>
                    <button
                      type="button"
                      onClick={handleOpenQuickRegularization}
                      style={{
                        width: '100%',
                        height: '56px',
                        backgroundColor: '#D97706',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '12px',
                        fontSize: '15px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        boxShadow: '0 4px 14px rgba(217, 119, 6, 0.35)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px'
                      }}
                    >
                      <FileText size={20} />
                      GỬI ĐƠN GIẢI TRÌNH BỔ SUNG CÔNG (1 CHẠM)
                    </button>

                    {punchState?.allowCheckoutWithExplanation && (
                      <button
                        type="button"
                        onClick={() => handlePcPunch('CHECK_OUT')}
                        disabled={punching || punchCooldownSeconds > 0}
                        style={{
                          width: '100%',
                          height: '46px',
                          backgroundColor: '#F8FAFC',
                          color: '#16A34A',
                          border: '1px solid #86EFAC',
                          borderRadius: '10px',
                          fontSize: '13px',
                          fontWeight: 700,
                          cursor: (punching || punchCooldownSeconds > 0) ? 'not-allowed' : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px'
                        }}
                      >
                        <Clock size={16} />
                        Điểm danh ra về (Check-out) kèm giải trình
                      </button>
                    )}

                    <div style={{ fontSize: '11px', color: '#64748B', textAlign: 'center' }}>
                      💡 Hệ thống tự nhận diện đang trong khung giờ chuẩn bị ra về và chuyển đổi nút bấm để tránh bạn bị check-in nhầm lúc tan làm.
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handlePcPunch(isCheckout ? 'CHECK_OUT' : undefined)}
                    disabled={punching || punchCooldownSeconds > 0 || isCompleted || isWorking}
                    style={{
                      width: '100%',
                      maxWidth: isCompleted ? '460px' : isWorking ? '480px' : '380px',
                      height: '58px',
                      backgroundColor: isCompleted
                        ? '#0D9488'
                        : isWorking
                          ? '#F1F5F9'
                          : punchCooldownSeconds > 0
                            ? '#64748B'
                            : isCheckout
                              ? '#16A34A'
                              : '#0056B3',
                      color: isWorking ? '#64748B' : '#FFFFFF',
                      border: isCompleted ? '2px solid #5EEAD4' : isWorking ? '1px solid #CBD5E1' : 'none',
                      borderRadius: '12px',
                      fontSize: isCompleted || isWorking ? '14px' : '16px',
                      fontWeight: 800,
                      cursor: (punching || punchCooldownSeconds > 0 || isCompleted || isWorking) ? 'not-allowed' : 'pointer',
                      boxShadow: (punchCooldownSeconds > 0 || isCompleted || isWorking) ? 'none' : '0 4px 14px rgba(0, 86, 179, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '10px',
                      transition: 'all 0.2s ease',
                      opacity: isCompleted ? 0.95 : 1
                    }}
                  >
                    {punching ? (
                      <>
                        <RefreshCw size={20} style={{ animation: 'spin 0.8s linear infinite' }} />
                        Đang xử lý điểm danh...
                      </>
                    ) : punchCooldownSeconds > 0 ? (
                      <>
                        <Clock size={20} />
                        Đợi giãn cách {punchCooldownSeconds}s
                      </>
                    ) : isCompleted ? (
                      <>
                        <CheckCircle2 size={22} />
                        ĐÃ HOÀN TẤT CHẤM CÔNG (1/1 IN, 1/1 OUT)
                      </>
                    ) : isWorking ? (
                      <>
                        <Lock size={20} color="#64748B" />
                        ĐANG TRONG CA (Mở Check-out sau {punchState?.remainingMinutesToCheckout ?? 30} phút)
                      </>
                    ) : isCheckout ? (
                      <>
                        <CheckCircle2 size={22} />
                        CHẤM CÔNG RA VỀ (CHECK-OUT)
                      </>
                    ) : (
                      <>
                        <Clock size={22} />
                        CHẤM CÔNG VÀO LÀM (CHECK-IN)
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* BẢNG LƯỢT QUẸT TRONG NGÀY (TODAY'S PUNCH TABLE - CHUẨN ADMIN) */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '20px 24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                NHẬT KÝ ĐIỂM DANH HÔM NAY ({punchState?.punches?.length || 0} lượt)
              </div>
              <span style={{ fontSize: '12px', color: '#64748B' }}>
                Ngày: {punchState?.workDate || currentTime.toISOString().split('T')[0]}
              </span>
            </div>

            {(!punchState?.punches || punchState.punches.length === 0) ? (
              <div style={{ textAlign: 'center', padding: '30px 16px', color: '#94A3B8', fontSize: '13px' }}>
                Chưa có lượt điểm danh nào được ghi nhận hôm nay.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B' }}>
                      <th style={{ padding: '10px 14px' }}>STT</th>
                      <th style={{ padding: '10px 14px' }}>Thời gian ghi nhận</th>
                      <th style={{ padding: '10px 14px' }}>Kênh chấm công</th>
                      <th style={{ padding: '10px 14px' }}>Địa chỉ MAC</th>
                      <th style={{ padding: '10px 14px' }}>Trạng thái xác thực</th>
                      <th style={{ padding: '10px 14px' }}>Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {punchState.punches.map((p, idx) => (
                      <tr key={p.webLogId || idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '10px 14px', fontWeight: 600, color: '#64748B' }}>#{idx + 1}</td>
                        <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0056B3' }}>
                          {p.checkTimeLocal || p.time || '—'}
                        </td>
                        <td style={{ padding: '10px 14px' }}>
                          <span style={{
                            backgroundColor: p.channel === 'PC_WEB' ? '#EFF6FF' : '#F0FDF4',
                            color: p.channel === 'PC_WEB' ? '#0056B3' : '#166534',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700
                          }}>
                            {p.channel === 'PC_WEB' ? '💻 PC Web' : '📱 Mobile PWA'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontWeight: 600, color: '#334155' }}>
                          {p.channel === 'PC_WEB' ? (macAddress || '—') : '—'}
                        </td>
                        <td style={{ padding: '10px 14px' }}>
                          <span style={{
                            backgroundColor: p.verificationStatus === 'VALID' ? '#DCFCE7' : '#FEF3C7',
                            color: p.verificationStatus === 'VALID' ? '#166534' : '#92400E',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700
                          }}>
                            {p.verificationStatus === 'VALID' ? 'Hợp lệ' : p.verificationStatus}
                          </span>
                        </td>
                        <td style={{ padding: '10px 14px', color: '#64748B', fontSize: '12px' }}>
                          {p.channel === 'PC_WEB' ? 'Xác thực qua MAC máy tính' : 'Vị trí văn phòng'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: BẢNG CHẤM CÔNG CÁ NHÂN & LỊCH SỬ ĐIỂM DANH               */}
      {/* ============================================================== */}
      {activeTab === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* THANH ĐIỀU HƯỚNG CHẾ ĐỘ XEM: BẢNG CÔNG THÁNG CHÍNH THỨC vs NHẬT KÝ QUẸT */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#F1F5F9',
            padding: '4px',
            borderRadius: '10px',
            width: 'fit-content'
          }}>
            <button
              type="button"
              onClick={() => setHistoryMode('TIMESHEET')}
              style={{
                backgroundColor: historyMode === 'TIMESHEET' ? '#FFFFFF' : 'transparent',
                color: historyMode === 'TIMESHEET' ? '#0056B3' : '#64748B',
                fontWeight: 700,
                fontSize: '13px',
                border: 'none',
                borderRadius: '8px',
                padding: '8px 16px',
                boxShadow: historyMode === 'TIMESHEET' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Calendar size={16} />
              Bảng chấm công cá nhân theo kỳ
            </button>
            <button
              type="button"
              onClick={() => setHistoryMode('RAW_LOGS')}
              style={{
                backgroundColor: historyMode === 'RAW_LOGS' ? '#FFFFFF' : 'transparent',
                color: historyMode === 'RAW_LOGS' ? '#0056B3' : '#64748B',
                fontWeight: 700,
                fontSize: '13px',
                border: 'none',
                borderRadius: '8px',
                padding: '8px 16px',
                boxShadow: historyMode === 'RAW_LOGS' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Clock size={16} />
              Nhật ký quẹt thẻ (30 ngày gần nhất)
            </button>
          </div>

          {historyMode === 'TIMESHEET' ? (
            <PersonalTimesheetView isMobile={false} />
          ) : (
            <div style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '16px',
              padding: '24px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                    LỊCH SỬ ĐIỂM DANH TRONG THÁNG
                  </h2>
                  <p style={{ fontSize: '12px', color: '#64748B', marginTop: '2px', marginBottom: 0 }}>
                    Bảng tổng hợp giờ vào, giờ ra và các lượt quẹt hợp lệ của bạn.
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '12px', color: '#64748B' }}>Tổng số ngày có công:</span>
                  <span style={{
                    backgroundColor: '#EFF6FF',
                    color: '#0056B3',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: 800
                  }}>
                    {attendanceHistory.length} ngày
                  </span>
                </div>
              </div>

              {attendanceHistory.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 16px', color: '#94A3B8', fontSize: '13px' }}>
                  Chưa có dữ liệu chấm công nào trong khoảng thời gian này.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                        <th style={{ padding: '12px 14px', minWidth: '130px', whiteSpace: 'nowrap' }}>Ngày làm việc</th>
                        <th style={{ padding: '12px 14px', minWidth: '160px', whiteSpace: 'nowrap' }}>Giờ vào (Check-in)</th>
                        <th style={{ padding: '12px 14px', minWidth: '160px', whiteSpace: 'nowrap' }}>Giờ ra (Check-out)</th>
                        <th style={{ padding: '12px 14px', minWidth: '110px', whiteSpace: 'nowrap' }}>Hình thức</th>
                        <th style={{ padding: '12px 14px', minWidth: '110px', whiteSpace: 'nowrap' }}>Trạng thái</th>
                        <th style={{ padding: '12px 14px', minWidth: '140px', textAlign: 'right', whiteSpace: 'nowrap' }}>Chi tiết lượt bấm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendanceHistory.map((item, idx) => (
                        <tr key={item.workDate || idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                            {item.workDate}
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: item.inTime ? '#16A34A' : '#94A3B8', whiteSpace: 'nowrap' }}>
                            {item.inTime || '—'}
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: item.outTime ? '#0056B3' : '#94A3B8', whiteSpace: 'nowrap' }}>
                            {item.outTime || '—'}
                          </td>
                          <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                            <span style={{
                              backgroundColor: '#F1F5F9',
                              color: '#475569',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              whiteSpace: 'nowrap'
                            }}>
                              {item.source || 'PC / APP'}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                            <span style={{
                              backgroundColor: item.hasPendingReview ? '#FEF3C7' : '#DCFCE7',
                              color: item.hasPendingReview ? '#92400E' : '#166534',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              whiteSpace: 'nowrap'
                            }}>
                              {item.hasPendingReview ? 'Chờ duyệt' : 'Hợp lệ'}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px', textAlign: 'right', color: '#64748B', fontSize: '12px', whiteSpace: 'nowrap' }}>
                            {item.punches?.length || 0} lượt quẹt
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: ĐƠN NGHỈ PHÉP & GIẢI TRÌNH CHẤM CÔNG                      */}
      {/* ============================================================== */}
      {activeTab === 'requests' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* THANH THAO TÁC TẠO ĐƠN */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '20px 24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px'
          }}>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                QUẢN LÝ ĐƠN TỪ & NGHỈ PHÉP
              </h2>
              <p style={{ fontSize: '12px', color: '#64748B', marginTop: '2px', marginBottom: 0 }}>
                Tạo đơn xin nghỉ phép năm/bù hoặc nộp đơn giải trình quên bấm công.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowLeaveModal(true)}
                style={{
                  backgroundColor: '#0056B3',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Plus size={16} />
                Tạo đơn nghỉ phép
              </button>

              <button
                type="button"
                onClick={() => setShowRegulModal(true)}
                style={{
                  backgroundColor: '#0F766E',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <FileText size={16} />
                Giải trình chấm công
              </button>
            </div>
          </div>

          {/* BẢNG DANH SÁCH ĐƠN ĐÃ GỬI */}
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
          }}>
            <div style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A', marginBottom: '16px' }}>
              DANH SÁCH ĐƠN ĐÃ GỬI ({myRequests.length})
            </div>

            {myRequests.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 16px', color: '#94A3B8', fontSize: '13px' }}>
                Bạn chưa gửi đơn xin nghỉ phép hoặc giải trình nào.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                      <th style={{ padding: '10px 14px', minWidth: '80px', whiteSpace: 'nowrap' }}>Mã đơn</th>
                      <th style={{ padding: '10px 14px', minWidth: '120px', whiteSpace: 'nowrap' }}>Loại đơn</th>
                      <th style={{ padding: '10px 14px', minWidth: '160px', whiteSpace: 'nowrap' }}>Thời gian</th>
                      <th style={{ padding: '10px 14px', minWidth: '120px', whiteSpace: 'nowrap' }}>Số ngày / Giờ</th>
                      <th style={{ padding: '10px 14px', minWidth: '200px', whiteSpace: 'nowrap' }}>Lý do</th>
                      <th style={{ padding: '10px 14px', minWidth: '100px', textAlign: 'center', whiteSpace: 'nowrap' }}>Minh chứng</th>
                      <th style={{ padding: '10px 14px', minWidth: '110px', whiteSpace: 'nowrap' }}>Trạng thái</th>
                      <th style={{ padding: '10px 14px', minWidth: '160px', whiteSpace: 'nowrap' }}>Phản hồi HCNS</th>
                      <th style={{ padding: '10px 14px', minWidth: '120px', textAlign: 'center', whiteSpace: 'nowrap' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myRequests.map((req) => (
                      <tr key={req.requestId} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '10px 14px', fontWeight: 700, color: '#0056B3', whiteSpace: 'nowrap' }}>
                          #{req.requestId}
                        </td>
                        <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            backgroundColor: req.requestType === 'LEAVE' ? '#EFF6FF' : '#F0FDF4',
                            color: req.requestType === 'LEAVE' ? '#0056B3' : '#166534',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            whiteSpace: 'nowrap'
                          }}>
                            {req.requestType === 'LEAVE' ? 'Nghỉ phép' : 'Giải trình công'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 14px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {req.fromDate} {req.toDate && req.toDate !== req.fromDate ? `→ ${req.toDate}` : ''}
                        </td>
                        <td style={{ padding: '10px 14px', fontWeight: 700, color: '#D97706', whiteSpace: 'nowrap' }}>
                          {req.daysRequested ? `${req.daysRequested} ngày` : `${req.actualTimeIn || ''} - ${req.actualTimeOut || ''}`}
                        </td>
                        <td style={{ padding: '10px 14px', color: '#475569', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {req.reason}
                        </td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          {((req.attachments && req.attachments.length > 0) || req.attachmentCount > 0) ? (
                            <button
                              type="button"
                              onClick={() => handleOpenAttachments(req)}
                              style={{
                                backgroundColor: '#EFF6FF',
                                border: '1px solid #BFDBFE',
                                color: '#1D4ED8',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                              title="Xem tệp minh chứng đính kèm"
                            >
                              <Paperclip size={12} />
                              <span>{req.attachments?.length || req.attachmentCount} tệp</span>
                            </button>
                          ) : (
                            <span style={{ color: '#94A3B8', fontSize: '11px' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            backgroundColor: req.status === 'APPROVED' ? '#DCFCE7' : req.status === 'PENDING_HR' ? '#FEF3C7' : '#FEE2E2',
                            color: req.status === 'APPROVED' ? '#166534' : req.status === 'PENDING_HR' ? '#92400E' : '#991B1B',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            whiteSpace: 'nowrap'
                          }}>
                            {req.status === 'APPROVED' ? 'Đã duyệt' : req.status === 'PENDING_HR' ? 'Chờ duyệt' : 'Từ chối'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 14px', color: '#64748B', fontSize: '12px', whiteSpace: 'nowrap' }}>
                          {req.hrNote || '—'}
                        </td>
                        <td style={{ padding: '10px 14px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                            {req.status === 'PENDING_HR' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditRequest(req)}
                                  style={{
                                    backgroundColor: '#F0FDF4',
                                    border: '1px solid #BBF7D0',
                                    color: '#15803D',
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}
                                  title="Chỉnh sửa đơn này"
                                >
                                  <Edit2 size={12} />
                                  <span>Sửa</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCancelRequest(req.requestId)}
                                  style={{
                                    backgroundColor: '#FEF2F2',
                                    border: '1px solid #FECACA',
                                    color: '#B91C1C',
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}
                                  title="Hủy đơn này"
                                >
                                  <Trash2 size={12} />
                                  <span>Hủy</span>
                                </button>
                              </>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94A3B8' }}>—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: THÔNG TIN MÁY TÍNH & QUẢN LÝ ĐỊA CHỈ MAC                  */}
      {/* ============================================================== */}
      {activeTab === 'device' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                  THIẾT BỊ ĐIỂM DANH & ĐỊA CHỈ MAC
                </h2>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Định danh máy tính (PC) hoặc điện thoại (Mobile) dùng để xác thực lượt chấm công chính chủ.
                </div>
              </div>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                borderRadius: '8px',
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                fontSize: '12px',
                fontWeight: 700,
                color: '#334155',
                whiteSpace: 'nowrap'
              }}>
                {isCurrentClientMobile ? <Smartphone size={15} color="#0056B3" /> : <Monitor size={15} color="#0056B3" />}
                <span>Đang truy cập: <b>{isCurrentClientMobile ? 'Điện thoại Mobile' : 'Máy tính PC'}</b></span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginBottom: '24px' }}>
              {/* Thẻ PC */}
              <div style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '18px 20px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '14px', color: '#0056B3' }}>
                    <Monitor size={18} />
                    THIẾT BỊ 1: MÁY TÍNH (PC)
                  </div>
                  {isMacRegistered ? (
                    isMacMatch ? (
                      <span style={{
                        backgroundColor: '#DCFCE7',
                        color: '#166534',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700
                      }}>
                        Đang hoạt động
                      </span>
                    ) : (
                      <span style={{
                        backgroundColor: '#FEE2E2',
                        color: '#991B1B',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700
                      }}>
                        Không khớp MAC
                      </span>
                    )
                  ) : (
                    <span style={{
                      backgroundColor: '#FEF3C7',
                      color: '#92400E',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 700
                    }}>
                      Chưa đăng ký
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Địa chỉ MAC máy này:</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 800, color: '#0056B3' }}>{currentMac || '—'}</span>
                  </div>
                  {isMacRegistered && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>MAC đã đăng ký:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 800, color: isMacMatch ? '#16A34A' : '#DC2626' }}>
                        {registeredMac} {isMacMatch ? '(Trùng khớp)' : '(Không khớp)'}
                      </span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Tên thiết bị:</span>
                    <span style={{ fontWeight: 600, color: '#0F172A' }}>{myDevices.pc?.deviceName || `PC - ${user?.fullName}`}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Hệ điều hành:</span>
                    <span style={{ color: '#475569' }}>{myDevices.pc?.operatingSystem || 'Windows'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Mạng IP hiện tại:</span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0F172A' }}>{punchState?.clientPublicIp || '—'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Kiểm tra mạng hội sở:</span>
                    <span style={{
                      fontWeight: 700,
                      color: punchState?.isRemoteEmployee ? '#0056B3' : (!punchState?.hasBranchNetworks || punchState?.isNetworkOk) ? '#16A34A' : '#DC2626'
                    }}>
                      {punchState?.isRemoteEmployee
                        ? 'Miễn kiểm tra (Remote)'
                        : !punchState?.hasBranchNetworks
                          ? 'Chưa cấu hình dải IP'
                          : punchState?.isNetworkOk
                            ? `✓ Đúng Wi-Fi/LAN ${punchState?.branchCode || 'văn phòng'}`
                            : `⚠️ Mạng ngoài (Không thuộc Wi-Fi ${punchState?.branchCode || 'hội sở'})`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Trạng thái xác thực:</span>
                    <span style={{
                      fontWeight: 700,
                      color: !isMacRegistered
                        ? '#D97706'
                        : !isMacMatch
                          ? '#DC2626'
                          : (punchState?.hasBranchNetworks && !punchState?.isNetworkOk && !punchState?.isRemoteEmployee)
                            ? '#DC2626'
                            : '#16A34A'
                    }}>
                      {!isMacRegistered
                        ? 'Chưa đăng ký máy'
                        : !isMacMatch
                          ? 'Bị chặn chấm công (Sai máy)'
                          : (punchState?.hasBranchNetworks && !punchState?.isNetworkOk && !punchState?.isRemoteEmployee)
                            ? 'Bị chặn chấm công (Mạng ngoài văn phòng)'
                            : 'Hợp lệ để chấm công'}
                    </span>
                  </div>
                </div>

                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {isCurrentClientMobile ? (
                    /* Khi truy cập từ Mobile: PC CHỈ HIỂN THỊ TRẠNG THÁI, KHÓA NÚT ĐĂNG KÝ TRÁNH NHẦM */
                    <div style={{
                      backgroundColor: '#FEF3C7',
                      border: '1px solid #FDE68A',
                      borderRadius: '8px',
                      padding: '10px 14px',
                      fontSize: '12px',
                      color: '#92400E',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <Lock size={16} color="#D97706" />
                      <span>
                        🔒 <strong>Đã khóa đăng ký PC:</strong> Bạn đang truy cập từ Điện thoại. Vui lòng mở máy tính làm việc để thực hiện đăng ký MAC PC, tránh gán nhầm mã di động.
                      </span>
                    </div>
                  ) : !isMacRegistered ? (
                    <button
                      type="button"
                      onClick={handleRegisterMac}
                      disabled={registeringMac}
                      style={{
                        backgroundColor: '#0056B3',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '12px 18px',
                        fontSize: '13px',
                        fontWeight: 800,
                        cursor: registeringMac ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        boxShadow: '0 2px 6px rgba(0, 86, 179, 0.25)'
                      }}
                    >
                      {registeringMac ? <RefreshCw size={16} className="spin" /> : <ShieldCheck size={16} />}
                      {registeringMac ? 'Đang lưu MAC Address...' : 'Đăng Ký MAC Address Cho Máy Tính Này'}
                    </button>
                  ) : (
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <span style={{
                        backgroundColor: isMacMatch ? '#DCFCE7' : '#FEE2E2',
                        color: isMacMatch ? '#166534' : '#991B1B',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontWeight: 700,
                        border: isMacMatch ? '1px solid #BBF7D0' : '1px solid #FECACA',
                        flex: 1,
                        textAlign: 'center'
                      }}>
                        {isMacMatch ? '🔒 Đã đăng ký máy chính chủ — Cho phép chấm công' : '⚠️ Sai máy tính — Vui lòng dùng máy đã đăng ký'}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyMac}
                        style={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #CBD5E1',
                          borderRadius: '8px',
                          padding: '8px 12px',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#475569',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        {copiedMac ? <Check size={14} color="#16A34A" /> : <Copy size={14} />}
                        Sao chép
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Thẻ Mobile */}
              <div style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '18px 20px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '14px', color: '#475569' }}>
                    <Smartphone size={18} />
                    THIẾT BỊ 2: DI ĐỘNG (MOBILE)
                  </div>
                  <span style={{
                    backgroundColor: myDevices.mobile ? '#DCFCE7' : '#F1F5F9',
                    color: myDevices.mobile ? '#166534' : '#64748B',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 700
                  }}>
                    {myDevices.mobile ? 'Đã liên kết' : 'Chưa liên kết'}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Tên điện thoại:</span>
                    <span style={{ fontWeight: 600, color: '#0F172A' }}>{myDevices.mobile?.deviceName || 'Chưa đăng ký'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Hệ điều hành:</span>
                    <span style={{ color: '#475569' }}>{myDevices.mobile?.operatingSystem || 'iOS / Android'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Cơ chế kiểm tra:</span>
                    <span style={{ fontWeight: 700, color: '#0056B3' }}>Kiểm tra Mạng Wi-Fi & GPS</span>
                  </div>
                </div>

                <div style={{ marginTop: '16px' }}>
                  {!myDevices.mobile ? (
                    /* Khi truy cập từ Mobile và chưa đăng ký: Cho phép đăng ký trực tiếp */
                    <button
                      type="button"
                      onClick={handleRegisterMobile}
                      disabled={registeringMobile}
                      style={{
                        width: '100%',
                        backgroundColor: '#0056B3',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '12px 18px',
                        fontSize: '13px',
                        fontWeight: 800,
                        cursor: registeringMobile ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        boxShadow: '0 2px 6px rgba(0, 86, 179, 0.25)'
                      }}
                    >
                      {registeringMobile ? <RefreshCw size={16} className="spin" /> : <ShieldCheck size={16} />}
                      {registeringMobile ? 'Đang lưu thiết bị di động...' : 'Đăng Ký Thiết Bị Di Động Này'}
                    </button>
                  ) : (
                    <div style={{
                      backgroundColor: '#DCFCE7',
                      color: '#166534',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 700,
                      border: '1px solid #BBF7D0',
                      textAlign: 'center'
                    }}>
                      🔒 Thiết bị di động đã được liên kết chính chủ
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: TẠO ĐƠN NGHỈ PHÉP (CHUẨN FORM ADMIN 2 CỘT)              */}
      {/* ============================================================== */}
      {showLeaveModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '16px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            padding: '24px',
            width: '100%',
            maxWidth: '520px',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontWeight: 800, fontSize: '16px', color: '#0F172A' }}>
                Tạo Đơn Xin Nghỉ Phép
              </div>
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitLeave}>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Loại nghỉ phép
                </label>
                <select
                  value={leaveCode}
                  onChange={(e) => setLeaveCode(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                >
                  <option value="P">Nghỉ phép năm (P) — Hưởng 100% lương</option>
                  <option value="P/2">Nghỉ phép nửa ngày (P/2) — 0.5 công</option>
                  <option value="KL">Nghỉ không hưởng lương (KL) — Hết phép năm / việc riêng</option>
                  <option value="RO">Nghỉ bù (RO) — Trừ quỹ nghỉ bù</option>
                  <option value="TS">Nghỉ thai sản (TS) — Chế độ BHXH</option>
                  <option value="O">Nghỉ ốm (O) — Hưởng chế độ ốm đau</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Từ ngày
                  </label>
                  <DateInput
                    value={leaveFromDate}
                    onChange={(val) => setLeaveFromDate(val)}
                    required
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Đến ngày
                  </label>
                  <DateInput
                    value={leaveToDate}
                    onChange={(val) => setLeaveToDate(val)}
                    required
                  />
                </div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Buổi nghỉ
                </label>
                <select
                  value={leaveDayPart}
                  onChange={(e: any) => setLeaveDayPart(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                >
                  <option value="FULL">Cả ngày (1.0 công)</option>
                  <option value="MORNING">Buổi sáng (0.5 công)</option>
                  <option value="AFTERNOON">Buổi chiều (0.5 công)</option>
                </select>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <EvidenceUpload
                  files={leaveFiles}
                  onChange={setLeaveFiles}
                  maxFiles={5}
                  label="Ảnh minh chứng (tùy chọn)"
                  subLabel="Chụp hoặc tải ảnh giấy phép, đơn viết tay, phiếu khám... (tự động tối ưu WebP)"
                  disabled={submittingLeave}
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Lý do xin nghỉ
                </label>
                <textarea
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="Ghi rõ lý do xin nghỉ để cấp trên và HCNS phê duyệt..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  style={{ backgroundColor: '#F1F5F9', color: '#475569', border: 'none', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingLeave}
                  style={{ backgroundColor: submittingLeave ? '#94A3B8' : '#0056B3', color: '#FFFFFF', border: 'none', padding: '9px 18px', borderRadius: '8px', fontSize: '13px', fontWeight: 700, cursor: submittingLeave ? 'not-allowed' : 'pointer' }}
                >
                  {submittingLeave ? 'Đang nén WebP...' : 'Gửi Đơn Nghỉ Phép'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: GIẢI TRÌNH CHẤM CÔNG                                    */}
      {/* ============================================================== */}
      {showRegulModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '16px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            padding: '24px',
            width: '100%',
            maxWidth: '520px',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontWeight: 800, fontSize: '16px', color: '#0F172A' }}>
                Giải Trình Chấm Công (Quên Quẹt Thẻ)
              </div>
              <button
                type="button"
                onClick={() => setShowRegulModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitRegularization}>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Ngày cần giải trình
                </label>
                <DateInput
                  value={regulDate}
                  onChange={(val) => setRegulDate(val)}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Giờ vào thực tế
                  </label>
                  <input
                    type="time"
                    value={regulInTime}
                    onChange={(e) => setRegulInTime(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                    Giờ ra thực tế
                  </label>
                  <input
                    type="time"
                    value={regulOutTime}
                    onChange={(e) => setRegulOutTime(e.target.value)}
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Lý do giải trình
                </label>
                <select
                  value={regulReasonCode}
                  onChange={(e) => setRegulReasonCode(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                >
                  <option value="Quên bấm">Quên bấm chấm công</option>
                  <option value="Công tác ngoài">Đi công tác ngoài văn phòng</option>
                  <option value="Sự cố kỹ thuật">Sự cố máy tính / mất điện / mất mạng</option>
                  <option value="Lý do khác">Lý do khác</option>
                </select>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <EvidenceUpload
                  files={regulFiles}
                  onChange={setRegulFiles}
                  maxFiles={5}
                  label="Ảnh minh chứng (tùy chọn)"
                  subLabel="Chụp hoặc tải ảnh xác nhận, email, tin nhắn... (tự động tối ưu WebP)"
                  disabled={submittingRegul}
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Chi tiết lý do
                </label>
                <textarea
                  value={regulReason}
                  onChange={(e) => setRegulReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="Ghi rõ lý do tại sao không bấm công đúng giờ..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowRegulModal(false)}
                  style={{ backgroundColor: '#F1F5F9', color: '#475569', border: 'none', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingRegul}
                  style={{ backgroundColor: submittingRegul ? '#94A3B8' : '#0F766E', color: '#FFFFFF', border: 'none', padding: '9px 18px', borderRadius: '8px', fontSize: '13px', fontWeight: 700, cursor: submittingRegul ? 'not-allowed' : 'pointer' }}
                >
                  {submittingRegul ? 'Đang nén WebP...' : 'Gửi Giải Trình'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 3: CHỈNH SỬA ĐƠN (PHÉP HOẶC GIẢI TRÌNH CHẤM CÔNG)        */}
      {/* ============================================================== */}
      {editingRequest && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: '16px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            padding: '24px',
            width: '100%',
            maxWidth: '540px',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '16px', color: '#0F172A' }}>
                  {editingRequest.requestType === 'LEAVE' ? 'Chỉnh Sửa Đơn Xin Nghỉ Phép' : 'Chỉnh Sửa Đơn Giải Trình Chấm Công'}
                </div>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Mã đơn: #{editingRequest.requestId} (Chỉ được chỉnh sửa khi đang Chờ duyệt)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingRequest(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEditRequest}>
              {editingRequest.requestType === 'LEAVE' ? (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                      Loại ngày phép
                    </label>
                    <select
                      value={editLeaveCode}
                      onChange={(e) => setEditLeaveCode(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    >
                      <option value="P">P - Nghỉ phép năm (hưởng 100% lương)</option>
                      <option value="1/2P">P/2 - Nghỉ nửa ngày phép năm (hưởng 50% lương)</option>
                      <option value="KL">KL - Nghỉ không hưởng lương (hết phép năm / việc riêng)</option>
                      <option value="KP">KP - Nghỉ không lương</option>
                      <option value="CD">CD - Nghỉ chế độ (thai sản / cưới / tang...)</option>
                      <option value="BL">BL - Nghỉ bù Lễ Tết / Sự kiện</option>
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                        Từ ngày
                      </label>
                      <DateInput
                        value={editFromDate}
                        onChange={(val) => setEditFromDate(val)}
                        required
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                        Đến ngày
                      </label>
                      <DateInput
                        value={editToDate}
                        onChange={(val) => setEditToDate(val)}
                        required
                      />
                    </div>
                  </div>

                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                      Buổi nghỉ
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                      {(['FULL', 'MORNING', 'AFTERNOON'] as const).map((part) => (
                        <button
                          key={part}
                          type="button"
                          onClick={() => setEditDayPart(part)}
                          style={{
                            padding: '8px',
                            borderRadius: '8px',
                            border: editDayPart === part ? '2px solid #0056B3' : '1px solid #CBD5E1',
                            backgroundColor: editDayPart === part ? '#EFF6FF' : '#FFFFFF',
                            color: editDayPart === part ? '#0056B3' : '#475569',
                            fontWeight: editDayPart === part ? 700 : 500,
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                        >
                          {part === 'FULL' ? 'Cả ngày (1.0)' : part === 'MORNING' ? 'Sáng (0.5)' : 'Chiều (0.5)'}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                      Ngày giải trình
                    </label>
                    <DateInput
                      value={editFromDate}
                      onChange={(val) => setEditFromDate(val)}
                      required
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                        Giờ vào thực tế
                      </label>
                      <input
                        type="time"
                        value={editInTime}
                        onChange={(e) => setEditInTime(e.target.value)}
                        required
                        style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                        Giờ ra thực tế
                      </label>
                      <input
                        type="time"
                        value={editOutTime}
                        onChange={(e) => setEditOutTime(e.target.value)}
                        required
                        style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                      />
                    </div>
                  </div>

                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                      Lý do giải trình
                    </label>
                    <select
                      value={editReasonCode}
                      onChange={(e) => setEditReasonCode(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                    >
                      <option value="Quên bấm">Quên bấm chấm công</option>
                      <option value="Công tác ngoài">Đi công tác ngoài văn phòng</option>
                      <option value="Sự cố kỹ thuật">Sự cố máy tính / mất điện / mất mạng</option>
                      <option value="Lý do khác">Lý do khác</option>
                    </select>
                  </div>
                </>
              )}

              {/* DANH SÁCH TỆP MINH CHỨNG ĐÃ CÓ */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Tệp minh chứng hiện tại ({editingRequest.attachments?.length || 0})
                </label>
                {editingRequest.attachments && editingRequest.attachments.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '8px' }}>
                    {editingRequest.attachments.map((att) => (
                      <div
                        key={att.attachmentId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          backgroundColor: '#F8FAFC',
                          border: '1px solid #E2E8F0',
                          borderRadius: '6px',
                          fontSize: '12px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                          <Paperclip size={13} color="#0056B3" />
                          <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '280px' }}>
                            {att.originalFileName}
                          </span>
                          <span style={{ color: '#94A3B8', fontSize: '11px' }}>
                            ({Math.round(att.fileSizeBytes / 1024)} KB)
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => setPreviewAttachmentId(att.attachmentId)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#0056B3', padding: '2px' }}
                            title="Xem ảnh"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExistingAttachment(att.attachmentId)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#DC2626', padding: '2px' }}
                            title="Xóa tệp này"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic', marginBottom: '8px' }}>
                    Chưa có tệp minh chứng đính kèm.
                  </div>
                )}

                <div style={{ marginTop: '8px' }}>
                  <EvidenceUpload
                    files={editNewFiles}
                    onChange={setEditNewFiles}
                    maxFiles={5}
                    label="Tải thêm ảnh minh chứng mới"
                    subLabel="Kéo thả hoặc bấm để thêm ảnh (tự động tối ưu WebP)"
                    disabled={submittingEdit}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '6px' }}>
                  Lý do chi tiết
                </label>
                <textarea
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="Ghi rõ lý do cần điều chỉnh..."
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setEditingRequest(null)}
                  style={{ backgroundColor: '#F1F5F9', color: '#475569', border: 'none', padding: '9px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingEdit}
                  style={{
                    backgroundColor: submittingEdit ? '#94A3B8' : '#0056B3',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '9px 18px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: submittingEdit ? 'not-allowed' : 'pointer'
                  }}
                >
                  {submittingEdit ? 'Đang lưu...' : 'Lưu Cập Nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 4: XEM TỆP MINH CHỨNG CỦA ĐƠN                            */}
      {/* ============================================================== */}
      {viewingAttachmentReq && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: '16px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '16px',
            padding: '24px',
            width: '100%',
            maxWidth: '520px',
            maxHeight: '85vh',
            overflowY: 'auto',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: '16px', color: '#0F172A' }}>
                  Tệp Minh Chứng Đơn #{viewingAttachmentReq.requestId}
                </div>
                <div style={{ fontSize: '12px', color: '#64748B' }}>
                  {viewingAttachmentReq.requestType === 'LEAVE' ? 'Đơn nghỉ phép' : 'Đơn giải trình chấm công'} — {viewingAttachmentReq.fromDate}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingAttachmentReq(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={20} />
              </button>
            </div>

            {viewingAttachmentReq.attachments && viewingAttachmentReq.attachments.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {viewingAttachmentReq.attachments.map((att) => {
                  const downloadUrl = requestsApi.getAttachmentUrl(att.attachmentId, true);
                  const isImage = att.mimeType.startsWith('image/');
                  const isWebp = att.mimeType === 'image/webp' || att.originalFileName.toLowerCase().endsWith('.webp');

                  return (
                    <div
                      key={att.attachmentId}
                      style={{
                        border: '1px solid #E2E8F0',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        backgroundColor: '#F8FAFC'
                      }}
                    >
                      <div
                        style={{
                          padding: '10px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          backgroundColor: '#F1F5F9',
                          borderBottom: isImage ? '1px solid #E2E8F0' : 'none',
                          gap: '12px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                          <Paperclip size={16} color="#0056B3" />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontWeight: 700, fontSize: '13px', color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '280px' }}>
                                {att.originalFileName}
                              </span>
                              {isWebp && (
                                <span style={{
                                  backgroundColor: '#ecfdf5',
                                  color: '#047857',
                                  border: '1px solid #a7f3d0',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  fontSize: '10px',
                                  fontWeight: 700
                                }}>
                                  WebP
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B' }}>
                              {Math.round(att.fileSizeBytes / 1024)} KB
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {isImage && (
                            <button
                              type="button"
                              onClick={() => setPreviewAttachmentId(att.attachmentId)}
                              style={{
                                backgroundColor: '#EFF6FF',
                                border: '1px solid #BFDBFE',
                                color: '#1D4ED8',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <Eye size={13} />
                              <span>Phóng to</span>
                            </button>
                          )}
                          <a
                            href={downloadUrl}
                            download={att.originalFileName}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              backgroundColor: '#F1F5F9',
                              border: '1px solid #CBD5E1',
                              color: '#334155',
                              padding: '5px 10px',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: 600,
                              textDecoration: 'none'
                            }}
                          >
                            Tải về
                          </a>
                        </div>
                      </div>

                      {/* Hiển thị trực tiếp ảnh minh chứng preview */}
                      {isImage && (
                        <div
                          style={{
                            padding: '12px',
                            textAlign: 'center',
                            backgroundColor: '#FFFFFF',
                            cursor: 'zoom-in'
                          }}
                          onClick={() => setPreviewAttachmentId(att.attachmentId)}
                          title="Nhấp để phóng to ảnh toàn màn hình"
                        >
                          <img
                            src={requestsApi.getAttachmentUrl(att.attachmentId)}
                            alt={att.originalFileName}
                            style={{
                              maxWidth: '100%',
                              maxHeight: '300px',
                              objectFit: 'contain',
                              borderRadius: '8px',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.06)'
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '30px 16px', color: '#94A3B8', fontSize: '13px', fontStyle: 'italic' }}>
                Không có tệp minh chứng đính kèm cho đơn này.
              </div>
            )}

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setViewingAttachmentReq(null)}
                style={{ backgroundColor: '#F1F5F9', color: '#475569', border: 'none', padding: '8px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 5: XEM PHÓNG TO ẢNH MINH CHỨNG                           */}
      {/* ============================================================== */}
      {previewAttachmentId && (
        <div
          onClick={() => setPreviewAttachmentId(null)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            cursor: 'zoom-out'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              backgroundColor: '#FFFFFF',
              borderRadius: '12px',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)'
            }}
          >
            <div style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Minh chứng đính kèm</span>
              <button
                type="button"
                onClick={() => setPreviewAttachmentId(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={requestsApi.getAttachmentUrl(previewAttachmentId)}
              alt="Ảnh minh chứng"
              style={{
                maxWidth: '85vw',
                maxHeight: '80vh',
                display: 'block',
                objectFit: 'contain'
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
