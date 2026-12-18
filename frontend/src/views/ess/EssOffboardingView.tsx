import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState, SkeletonCardGrid } from '../../components/ui/DesignPrimitives';
import { OffboardingChecklist, OffboardingRequest } from '../../types';
import { OffboardingChecklistSection } from '../../components/offboarding/OffboardingChecklistSection';
import {
  FileCheck2,
  UserCheck,
  UserX,
  Paperclip,
  Clock,
  CheckCircle2,
  RefreshCw,
  ArrowLeft,
  FolderOpen
} from 'lucide-react';

interface MyHandoversResponse {
  hasAccess: boolean;
  currentEmployeeId?: number;
  asLeavingEmployee: OffboardingRequest[];
  asHandoverRecipient: OffboardingRequest[];
}

interface OffboardingDetailResponse {
  viewerRole: 'HR' | 'DIRECTOR' | 'LEAVING_EMPLOYEE' | 'HANDOVER_EMPLOYEE';
  request: OffboardingRequest;
  employee: { id: number; employeeCode: string; fullName: string; positionTitle?: string; companyId: number } | null;
  handoverEmployee: { id: number; employeeCode: string; fullName: string; positionTitle?: string } | null;
  checklists: OffboardingChecklist[];
  totalItems: number;
  confirmedItems: number;
  handoverConfirmedItems: number;
  missingRequiredFilesCount: number;
}

interface EssOffboardingViewProps {
  onBack?: () => void;
}

export const EssOffboardingView: React.FC<EssOffboardingViewProps> = ({ onBack }) => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<MyHandoversResponse | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<OffboardingDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await api.get<MyHandoversResponse>('/hrm/offboarding/my-handovers');
      setData(res.data);

      // Tự động mở hồ sơ đầu tiên nếu chỉ có 1 hồ sơ duy nhất
      const all = [...(res.data.asHandoverRecipient || []), ...(res.data.asLeavingEmployee || [])];
      if (!selectedId && all.length === 1) {
        loadDetail(all[0].id);
      }
    } catch {
      toast.error('Không thể tải danh sách bàn giao.');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: number) => {
    setLoadingDetail(true);
    try {
      const res = await api.get<OffboardingDetailResponse>(`/hrm/offboarding/${id}`);
      setDetail(res.data);
      setSelectedId(id);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải chi tiết hồ sơ bàn giao.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    loadList();
  }, []);

  const handleHandoverConfirm = async (item: OffboardingChecklist) => {
    try {
      const res = await api.put<any>(`/hrm/offboarding/checklists/${item.id}/handover-confirm`, {
        confirmed: !item.handoverConfirmed
      });
      toast.success(res.data?.message || 'Đã cập nhật xác nhận tiếp nhận.');
      if (selectedId) await loadDetail(selectedId);
      await loadList();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể xác nhận tiếp nhận mục này.');
    }
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'READY_FOR_DIRECTOR':
        return <span className="badge badge-warning">Chờ Giám Đốc Duyệt</span>;
      case 'COMPLETED':
        return <span className="badge badge-success">Đã Hoàn Tất (Lưu trữ tài liệu)</span>;
      case 'IN_PROGRESS':
        return <span className="badge badge-primary">Đang Bàn Giao</span>;
      default:
        return <span className="badge badge-neutral">{status}</span>;
    }
  };

  const recipientList = data?.asHandoverRecipient || [];
  const leavingList = data?.asLeavingEmployee || [];

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        className="admin-page-header"
        icon={FileCheck2}
        title="Bàn Giao & Tiếp Nhận Tài Liệu"
        subtitle="Xem, tải file bàn giao từ nhân sự nghỉ việc hoặc nộp tài liệu bàn giao của bạn."
        actions={
          <div className="flex items-center gap-2">
            {detail ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSelectedId(null);
                  setDetail(null);
                }}
              >
                <ArrowLeft size={14} />
                <span>Danh sách hồ sơ</span>
              </button>
            ) : onBack ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
                <ArrowLeft size={14} />
                <span>Quay lại</span>
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                loadList();
                if (selectedId) loadDetail(selectedId);
              }}
            >
              <RefreshCw size={14} />
              <span>Làm mới</span>
            </button>
          </div>
        }
      />

      {loading ? (
        <SkeletonCardGrid count={2} columnsClassName="grid grid-cols-1 md:grid-cols-2 gap-4" />
      ) : !detail ? (
        <div className="space-y-6">
          {recipientList.length === 0 && leavingList.length === 0 && (
            <div className="sb-section-card">
              <EmptyState
                icon={FolderOpen}
                title="Hiện bạn chưa có hồ sơ bàn giao hay tiếp nhận nào"
                description="Khi bạn được chỉ định làm Người tiếp nhận bàn giao hoặc có hồ sơ nghỉ việc, danh mục tài liệu sẽ hiển thị tại đây."
              />
            </div>
          )}

          {recipientList.length > 0 && (
            <div className="space-y-3 mt-3">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                <UserCheck size={18} color="#0056B3" />
                <span>Hồ Sơ Bạn Được Chỉ Định Tiếp Nhận Tài Liệu & Công Việc ({recipientList.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {recipientList.map(r => (
                  <div
                    key={r.id}
                    className="card p-4 hover:shadow-md transition-all cursor-pointer"
                    onClick={() => loadDetail(r.id)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">{r.employeeName}</div>
                        <div className="text-xs text-slate-500">
                          {r.employeeCode} • {r.positionTitle || 'Nhân viên'} • {r.companyName}
                        </div>
                      </div>
                      {renderStatusBadge(r.status)}
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Ngày làm cuối</span>
                        <strong className="text-slate-800">{r.expectedLastWorkingDate?.split('T')[0]}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">File đã nộp</span>
                        <strong className="text-[#0056B3] inline-flex items-center gap-1">
                          <Paperclip size={12} /> {r.attachmentCount || 0} tệp
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Cần bạn xác nhận</span>
                        <strong className={(r.pendingHandoverItems || 0) > 0 ? 'text-amber-700' : 'text-emerald-600'}>
                          {(r.pendingHandoverItems || 0) > 0 ? `Còn ${r.pendingHandoverItems} mục` : 'Đã nhận đủ ✓'}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {leavingList.length > 0 && (
            <div className="space-y-3 mt-3">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                <UserX size={18} color="#D97706" />
                <span>Hồ Sơ Bàn Giao Của Bạn ({leavingList.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {leavingList.map(r => (
                  <div
                    key={r.id}
                    className="card p-4 hover:shadow-md transition-all cursor-pointer"
                    onClick={() => loadDetail(r.id)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">Hồ sơ bàn giao #{r.id}</div>
                        <div className="text-xs text-slate-500">
                          Người tiếp nhận: <strong className="text-[#0056B3]">{r.handoverEmployeeName || 'Chưa chỉ định'}</strong>
                        </div>
                      </div>
                      {renderStatusBadge(r.status)}
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Ngày làm cuối</span>
                        <strong className="text-slate-800">{r.expectedLastWorkingDate?.split('T')[0]}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">File bạn đã nộp</span>
                        <strong className="text-[#0056B3] inline-flex items-center gap-1">
                          <Paperclip size={12} /> {r.attachmentCount || 0} tệp
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Tiến độ chốt</span>
                        <strong className="text-emerald-700">{r.confirmedChecklistItems || 0}/{r.totalChecklistItems || 0} mục</strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 mt-4">
          {loadingDetail && <div className="text-xs text-slate-500">Đang cập nhật dữ liệu...</div>}

          {/* Summary Card */}
          <div className="card p-4" style={{ backgroundColor: '#F8FAFC' }}>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="badge badge-primary">
                    {detail.viewerRole === 'HANDOVER_EMPLOYEE' ? 'Vai trò: Người tiếp nhận bàn giao' : 'Vai trò: Nhân sự bàn giao'}
                  </span>
                  {renderStatusBadge(detail.request.status)}
                </div>
                <div className="text-base font-extrabold text-slate-900 mt-2">
                  Nhân sự bàn giao: {detail.employee?.fullName} ({detail.employee?.employeeCode})
                </div>
                <div className="text-xs text-slate-600 mt-1 flex items-center gap-3 flex-wrap">
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} /> Ngày làm việc cuối: <strong>{detail.request.expectedLastWorkingDate?.split('T')[0]}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <UserCheck size={12} /> Người tiếp nhận: <strong>{detail.handoverEmployee?.fullName || 'Chưa chỉ định'}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 size={12} color="#16A34A" /> Đã tiếp nhận: <strong>{detail.handoverConfirmedItems} mục</strong> • HR chốt: <strong>{detail.confirmedItems}/{detail.totalItems}</strong>
                  </span>
                </div>
                {detail.viewerRole === 'HANDOVER_EMPLOYEE' && detail.request.status === 'COMPLETED' && (
                  <div className="text-xs text-emerald-700 font-semibold mt-2">
                    ✓ Hồ sơ này đã hoàn tất. Bạn vẫn giữ quyền xem và tải lại toàn bộ tài liệu bàn giao bên dưới.
                  </div>
                )}
              </div>
            </div>
          </div>

          <OffboardingChecklistSection
            viewerRole={detail.viewerRole}
            requestStatus={detail.request.status}
            checklists={detail.checklists}
            onRefresh={() => loadDetail(detail.request.id)}
            onHandoverToggleConfirm={handleHandoverConfirm}
          />
        </div>
      )}
    </div>
  );
};
