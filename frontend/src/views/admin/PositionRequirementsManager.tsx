import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState, Skeleton } from '../../components/ui/DesignPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Department, JobPosition } from '../../types';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, ClipboardList, Plus, Save, Trash2 } from 'lucide-react';

interface PositionRequirementsManagerProps {
  onBack?: () => void;
}

interface RequirementItem {
  clientKey: string;
  id?: number;
  sortOrder: number;
  requirementTitle: string;
  expectedOutcome: string;
  frequency: string;
  priorityLevel: string;
  requireDeliverableFile: boolean;
  needDirectorApproval: boolean;
  checklistText: string;
  isActive: boolean;
}

interface RequirementProfileResponse {
  id: number | null;
  companyId: number;
  departmentId: number;
  positionId: number | null;
  summary: string | null;
  hiringSkills: string | null;
  isActive: boolean;
  items: Array<{
    id: number;
    sortOrder: number;
    requirementTitle: string;
    expectedOutcome: string | null;
    frequency: string;
    priorityLevel: string;
    requireDeliverableFile: boolean;
    needDirectorApproval: boolean;
    defaultChecklistJson: string | null;
    isActive: boolean;
  }>;
}

interface ProfileSummary {
  positionId: number | null;
  itemCount: number;
  isActive: boolean;
}

const EMPTY_PROFILE: RequirementProfileResponse = {
  id: null,
  companyId: 0,
  departmentId: 0,
  positionId: null,
  summary: null,
  hiringSkills: null,
  isActive: true,
  items: []
};

const parseChecklist = (json?: string | null) => {
  if (!json) return '';
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((step): step is string => typeof step === 'string').join('\n') : '';
  } catch {
    return '';
  }
};

const newItem = (sortOrder: number, clientKey: string): RequirementItem => ({
  clientKey,
  sortOrder,
  requirementTitle: '',
  expectedOutcome: '',
  frequency: 'DAILY',
  priorityLevel: 'CORE',
  requireDeliverableFile: false,
  needDirectorApproval: false,
  checklistText: '',
  isActive: true
});

export const PositionRequirementsManager: React.FC<PositionRequirementsManagerProps> = ({ onBack: _onBack }) => {
  const { selectedCompany } = useAuth();
  const toast = useToast();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<JobPosition[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<number | null>(null);
  const [selectedPositionId, setSelectedPositionId] = useState<number | null>(null);
  const [summaries, setSummaries] = useState<ProfileSummary[]>([]);
  const [profile, setProfile] = useState<RequirementProfileResponse>(EMPTY_PROFILE);
  const [summary, setSummary] = useState('');
  const [hiringSkills, setHiringSkills] = useState('');
  const [items, setItems] = useState<RequirementItem[]>([]);
  const [collapsedItems, setCollapsedItems] = useState<Set<string>>(() => new Set());
  const nextNewItemKey = useRef(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const loadMasterData = async () => {
      if (!selectedCompany) {
        setDepartments([]);
        setPositions([]);
        setSelectedDepartmentId(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const [departmentResponse, positionResponse] = await Promise.all([
          api.get<Department[]>(`/companies/${selectedCompany.id}/departments`),
          api.get<JobPosition[]>(`/job-positions?companyId=${selectedCompany.id}`)
        ]);
        setDepartments(departmentResponse.data);
        setPositions(positionResponse.data);
        setSelectedDepartmentId(current => current ?? departmentResponse.data[0]?.id ?? null);
      } catch (error: any) {
        toast.error(error.response?.data?.message || 'Không thể tải cơ cấu phòng ban và vị trí.');
      } finally {
        setLoading(false);
      }
    };

    loadMasterData();
  }, [selectedCompany?.id]);

  useEffect(() => {
    const loadRequirements = async () => {
      if (!selectedCompany || !selectedDepartmentId) {
        setSummaries([]);
        setProfile(EMPTY_PROFILE);
        setSummary('');
        setHiringSkills('');
        setItems([]);
        setCollapsedItems(new Set());
        return;
      }

      setLoading(true);
      try {
        const scopeQuery = `companyId=${selectedCompany.id}&departmentId=${selectedDepartmentId}`;
        const [profileResponse, summaryResponse] = await Promise.all([
          api.get<RequirementProfileResponse>(
            `/position-requirements?${scopeQuery}${selectedPositionId === null ? '' : `&positionId=${selectedPositionId}`}`
          ),
          api.get<ProfileSummary[]>(`/position-requirements/summary?${scopeQuery}`)
        ]);
        setProfile(profileResponse.data);
        setSummary(profileResponse.data.summary || '');
        setHiringSkills(profileResponse.data.hiringSkills || '');
        setItems(profileResponse.data.items.map(item => ({
          clientKey: `item-${item.id}`,
          id: item.id,
          sortOrder: item.sortOrder,
          requirementTitle: item.requirementTitle,
          expectedOutcome: item.expectedOutcome || '',
          frequency: item.frequency,
          priorityLevel: item.priorityLevel,
          requireDeliverableFile: item.requireDeliverableFile,
          needDirectorApproval: item.needDirectorApproval,
          checklistText: parseChecklist(item.defaultChecklistJson),
          isActive: item.isActive
        })));
        setCollapsedItems(new Set());
        setSummaries(summaryResponse.data);
      } catch (error: any) {
        toast.error(error.response?.data?.message || 'Không thể tải khung yêu cầu công việc.');
      } finally {
        setLoading(false);
      }
    };

    loadRequirements();
  }, [selectedCompany?.id, selectedDepartmentId, selectedPositionId]);

  const departmentPositions = useMemo(
    () => positions.filter(position => position.departmentId === selectedDepartmentId),
    [positions, selectedDepartmentId]
  );
  const currentProfileSummary = summaries.find(item => item.positionId === selectedPositionId);

  const updateItem = (index: number, patch: Partial<RequirementItem>) => {
    setItems(current => current.map((item, currentIndex) =>
      currentIndex === index ? { ...item, ...patch } : item));
  };

  const toggleItemCollapsed = (clientKey: string) => {
    setCollapsedItems(current => {
      const next = new Set(current);
      if (next.has(clientKey)) next.delete(clientKey);
      else next.add(clientKey);
      return next;
    });
  };

  const handleSave = async () => {
    if (!selectedCompany || !selectedDepartmentId) return;
    if (items.some(item => !item.requirementTitle.trim())) {
      toast.error('Hãy nhập tên cho tất cả yêu cầu trước khi lưu.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        companyId: selectedCompany.id,
        departmentId: selectedDepartmentId,
        positionId: selectedPositionId,
        summary: summary.trim() || null,
        hiringSkills: hiringSkills.trim() || null,
        isActive: profile.isActive,
        items: items.map((item, index) => {
          const checklist = item.checklistText.split(/\r?\n/).map(step => step.trim()).filter(Boolean);
          return {
            id: item.id,
            sortOrder: index + 1,
            requirementTitle: item.requirementTitle.trim(),
            expectedOutcome: item.expectedOutcome.trim() || null,
            frequency: item.frequency,
            priorityLevel: item.priorityLevel,
            requireDeliverableFile: item.requireDeliverableFile,
            needDirectorApproval: item.needDirectorApproval,
            defaultChecklistJson: checklist.length ? JSON.stringify(checklist) : null,
            isActive: item.isActive
          };
        })
      };

      if (profile.id) {
        await api.put(`/position-requirements/${profile.id}`, payload);
      } else {
        await api.post('/position-requirements', payload);
      }
      toast.success('Đã lưu khung yêu cầu công việc.');
      const scopeQuery = `companyId=${selectedCompany.id}&departmentId=${selectedDepartmentId}`;
      const [profileResponse, summaryResponse] = await Promise.all([
        api.get<RequirementProfileResponse>(
          `/position-requirements?${scopeQuery}${selectedPositionId === null ? '' : `&positionId=${selectedPositionId}`}`
        ),
        api.get<ProfileSummary[]>(`/position-requirements/summary?${scopeQuery}`)
      ]);
      setProfile(profileResponse.data);
      setSummaries(summaryResponse.data);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể lưu khung yêu cầu.');
    } finally {
      setSaving(false);
    }
  };

  const selectedLabel = selectedPositionId === null
    ? 'Yêu cầu chung cả phòng ban'
    : positions.find(position => position.id === selectedPositionId)?.title || 'Yêu cầu theo vị trí';

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        icon={ClipboardList}
        title="Khung yêu cầu công việc"
        subtitle="Thiết lập yêu cầu chung của phòng ban và yêu cầu chuyên môn riêng cho từng vị trí."
        actions={
          <button className="btn btn-primary" onClick={handleSave} disabled={saving || loading || !selectedDepartmentId}>
            <Save size={16}/> {saving ? 'Đang lưu...' : 'Câp nhật yêu cầu'}
          </button>
        }
      />

      {!selectedCompany ? (
        <div className="card" style={{ padding: '24px', color: '#64748b' }}>Vui lòng chọn hội sở để quản lý khung yêu cầu.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(250px, 310px) minmax(0, 1fr)', gap: '18px', alignItems: 'start' }}>
          <aside className="card" style={{ padding: '18px', border: '1px solid #e2e8f0' }}>
            <label className="form-label" style={{ fontWeight: 700 }}>Phòng ban</label>
            <select
              className="form-control"
              value={selectedDepartmentId ?? ''}
              onChange={event => {
                setSelectedDepartmentId(event.target.value ? Number(event.target.value) : null);
                setSelectedPositionId(null);
              }}
            >
              <option value="">Chọn phòng ban</option>
              {departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>

            <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
              <button
                type="button"
                className={`btn ${selectedPositionId === null ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedPositionId(null)}
                style={{ justifyContent: 'space-between', textAlign: 'left', whiteSpace: 'normal' }}
              >
                <span>📌 Yêu cầu chung cả phòng ban</span>
                <span>{summaries.find(item => item.positionId === null)?.itemCount ?? 0}</span>
              </button>
              {departmentPositions.map(position => {
                const count = summaries.find(item => item.positionId === position.id)?.itemCount ?? 0;
                return (
                  <button
                    key={position.id}
                    type="button"
                    className={`btn ${selectedPositionId === position.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setSelectedPositionId(position.id)}
                    style={{ justifyContent: 'space-between', textAlign: 'left', whiteSpace: 'normal' }}
                  >
                    <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <strong>{position.title}</strong>
                      {!position.isActive && <small style={{ opacity: 0.75 }}>Ngừng hoạt động</small>}
                    </span>
                    <span>{count}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          <main className="card" style={{ padding: '20px', border: '1px solid var(--color-border-subtle)', minWidth: 0 }}>
            {loading ? (
              <div className="space-y-3" role="status" aria-label="Đang tải khung yêu cầu">
                <Skeleton width="42%" height={20} />
                <Skeleton width="100%" height={72} />
                <Skeleton width="100%" height={72} />
                <Skeleton width="86%" height={72} />
              </div>
            ) : !selectedDepartmentId ? (
              <EmptyState
                icon={ClipboardList}
                title="Chọn phòng ban để bắt đầu thiết lập"
                description="Chọn một phòng ban và vị trí ở cột bên trái để quản lý khung yêu cầu công việc."
              />
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '14px', alignItems: 'flex-start', marginBottom: '18px' }}>
                  <div>
                    <div style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>{selectedLabel}</div>
                    <div style={{ marginTop: '4px', color: '#64748b', fontSize: '13px' }}>
                      {departments.find(department => department.id === selectedDepartmentId)?.name}
                      {currentProfileSummary && !currentProfileSummary.isActive ? ' · Khung đang tạm ngưng' : ''}
                    </div>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#475569', fontSize: '13px', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={profile.isActive}
                      onChange={event => setProfile(current => ({ ...current, isActive: event.target.checked }))}
                    />
                    Áp dụng
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '18px' }}>
                  <div className="form-group">
                    <label className="form-label">Tóm tắt vai trò</label>
                    <textarea className="form-control" rows={3} maxLength={500} value={summary} onChange={event => setSummary(event.target.value)} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Kỹ năng & điều kiện tuyển dụng</label>
                    <textarea className="form-control" rows={3} maxLength={1000} value={hiringSkills} onChange={event => setHiringSkills(event.target.value)} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '15px', color: '#0f172a' }}>Danh sách yêu cầu</h2>
                    <small style={{ color: '#64748b' }}>Yêu cầu chung được áp dụng cùng yêu cầu riêng của vị trí.</small>
                  </div>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={() => {
                      nextNewItemKey.current += 1;
                      setItems(current => [...current, newItem(current.length + 1, `new-${nextNewItemKey.current}`)]);
                    }}
                  >
                    <Plus size={15} style={{ marginRight: 6 }} /> Thêm yêu cầu
                  </button>
                </div>

                {items.length === 0 ? (
                  <div style={{ padding: '26px', textAlign: 'center', color: '#64748b', background: '#f8fafc', borderRadius: '9px' }}>
                    Chưa có yêu cầu. Thêm các đầu việc, tiêu chuẩn đầu ra và checklist mẫu.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {items.map((item, index) => {
                      const isCollapsed = collapsedItems.has(item.clientKey);
                      return (
                      <section key={item.clientKey} style={{ padding: '16px', border: '1px solid #e2e8f0', borderRadius: '10px', background: '#fff' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: isCollapsed ? 0 : '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              aria-label={isCollapsed ? `Mở rộng yêu cầu ${index + 1}` : `Thu gọn yêu cầu ${index + 1}`}
                              aria-expanded={!isCollapsed}
                              aria-controls={`requirement-details-${item.clientKey}`}
                              title={isCollapsed ? 'Hiện chi tiết' : 'Thu gọn chi tiết'}
                              onClick={() => toggleItemCollapsed(item.clientKey)}
                            >
                              {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                            </button>
                            <div style={{ minWidth: 0 }}>
                              <strong style={{ color: '#334155' }}>{item.requirementTitle.trim() || `Yêu cầu ${index + 1}`}</strong>
                              {isCollapsed && item.expectedOutcome.trim() && (
                                <small style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#64748b' }}>
                                  {item.expectedOutcome}
                                </small>
                              )}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button type="button" className="btn btn-danger btn-sm" aria-label="Xóa yêu cầu" onClick={() => setItems(current => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={14} /></button>
                          </div>
                        </div>
                        <div id={`requirement-details-${item.clientKey}`} hidden={isCollapsed}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 1fr) repeat(2, minmax(140px, 180px))', gap: '10px', marginBottom: '10px' }}>
                            <input className="form-control" placeholder="Tên yêu cầu công việc *" maxLength={250} value={item.requirementTitle} onChange={event => updateItem(index, { requirementTitle: event.target.value })} />
                            <select className="form-control" value={item.frequency} onChange={event => updateItem(index, { frequency: event.target.value })}>
                              <option value="DAILY">Hàng ngày</option>
                              <option value="WEEKLY">Hàng tuần</option>
                              <option value="MONTHLY">Hàng tháng</option>
                              <option value="PROJECT_BASED">Theo dự án</option>
                            </select>
                            <select className="form-control" value={item.priorityLevel} onChange={event => updateItem(index, { priorityLevel: event.target.value })}>
                              <option value="CORE">Cốt lõi</option>
                              <option value="SUPPORT">Bổ trợ</option>
                            </select>
                          </div>
                          <textarea className="form-control" rows={2} maxLength={500} placeholder="Tiêu chuẩn đầu ra / Definition of Done" value={item.expectedOutcome} onChange={event => updateItem(index, { expectedOutcome: event.target.value })} />
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '12px', marginTop: '12px' }}>
                            <div>
                              <label className="form-label">Checklist mẫu (mỗi bước một dòng)</label>
                              <textarea className="form-control" rows={3} placeholder={'Chuẩn bị nội dung\nThực hiện công việc\nKiểm tra kết quả'} value={item.checklistText} onChange={event => updateItem(index, { checklistText: event.target.value })} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '8px 0' }}>
                              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155' }}>
                                <input type="checkbox" checked={item.requireDeliverableFile} onChange={event => updateItem(index, { requireDeliverableFile: event.target.checked })} />
                                Bắt buộc nộp file sản phẩm cuối
                              </label>
                              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155' }}>
                                <input type="checkbox" checked={item.needDirectorApproval} onChange={event => updateItem(index, { needDirectorApproval: event.target.checked })} />
                                Cần Giám đốc nghiệm thu
                              </label>
                              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#334155' }}>
                                <input type="checkbox" checked={item.isActive} onChange={event => updateItem(index, { isActive: event.target.checked })} />
                                Đang áp dụng
                              </label>
                            </div>
                          </div>
                        </div>
                      </section>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      )}
    </div>
  );
};
