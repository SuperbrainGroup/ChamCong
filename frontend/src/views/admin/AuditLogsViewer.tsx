import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AuditLogItem, AuditLogPaged } from '../../types';
import { api } from '../../api/client';
import {
  ShieldAlert,
  Search,
  RefreshCw,
  Eye,
  User,
  X
} from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, DataTableColumn } from '../../components/DataTable';
import { TableActionButtons } from '../../components/TableActionButtons';
import { formatDateTimeVN } from '../../utils/dateFormat';

interface AuditLogsViewerProps {
  onBack?: () => void;
}

export const AuditLogsViewer: React.FC<AuditLogsViewerProps> = () => {
  const { selectedCompany } = useAuth();
  const [keyword, setKeyword] = useState('');
  const [searchDebounce, setSearchDebounce] = useState('');
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [data, setData] = useState<AuditLogPaged | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<AuditLogItem | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      let url = `/audit-logs?pageIndex=${pageIndex}&pageSize=${pageSize}`;
      if (selectedCompany?.id) {
        url += `&companyId=${selectedCompany.id}`;
      }
      if (searchDebounce.trim()) {
        url += `&keyword=${encodeURIComponent(searchDebounce.trim())}`;
      }

      const res = await api.get<AuditLogPaged>(url);
      setData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchDebounce(keyword);
      setPageIndex(1);
    }, 400);
    return () => clearTimeout(handler);
  }, [keyword]);

  useEffect(() => {
    fetchLogs();
  }, [selectedCompany?.id, searchDebounce, pageIndex, pageSize]);

  const formatDetail = (detail?: string) => {
    if (!detail) return '-';
    try {
      const parsed = JSON.parse(detail);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return detail;
    }
  };

  const getActionBadgeClass = (action: string) => {
    const act = action.toUpperCase();
    if (act.includes('DELETE') || act.includes('REMOVE')) return 'badge-danger';
    if (act.includes('CLOSE') || act.includes('LOCK')) return 'badge-neutral';
    if (act.includes('REOPEN') || act.includes('EDIT') || act.includes('UPDATE')) return 'badge-warning';
    if (act.includes('CALCULATE') || act.includes('SYNC')) return 'badge-primary';
    if (act.includes('IMPORT') || act.includes('CREATE') || act.includes('SAVE')) return 'badge-success';
    return 'badge-neutral';
  };

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Header */}
      <PageHeader
        className="admin-page-header"
        icon={ShieldAlert}
        title="Nhật Ký Thao Tác (Audit Logs)"
        subtitle="Lưu vết tự động các thao tác quản trị: tính công, chốt kỳ, chỉnh sửa dữ liệu, phân quyền"
        actions={
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="btn btn-secondary btn-sm"
            title="Làm mới"
            style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Làm mới</span>
          </button>
        }
      />

      {/* Filter and Search Bar */}
      <div className="card">
        <div
          className="card-body"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '1rem 1.25rem'
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}>
            <div style={{ position: 'relative', minWidth: '320px' }}>
              <Search
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                placeholder="Tìm thao tác, đối tượng, người thực hiện..."
                value={keyword}
                onChange={e => setKeyword(e.target.value)}
                className="form-control"
                style={{ paddingLeft: '34px', paddingRight: '12px', height: '34px', fontSize: '13px' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', color: '#64748b' }}>Hiển thị:</span>
            <select
              value={pageSize}
              onChange={e => {
                setPageSize(Number(e.target.value));
                setPageIndex(1);
              }}
              className="form-control"
              style={{ width: 'auto', minWidth: '115px', padding: '6px 28px 6px 10px', fontSize: '13px' }}
            >
              <option value={20}>20 dòng</option>
              <option value={50}>50 dòng</option>
              <option value={100}>100 dòng</option>
            </select>
          </div>
        </div>
      </div>

      {/* Logs Table */}
      <DataTable<AuditLogItem>
        data={data?.items || []}
        loading={loading}
        loadingText="Đang tải nhật ký kiểm toán..."
        emptyMessage="Không tìm thấy bản ghi kiểm toán nào phù hợp."
        rowKey={(log) => log.id}
        itemLabel="sự kiện"
        pageSizeOptions={[20, 50, 100]}
        serverPagination={{
          page: pageIndex,
          pageSize,
          totalCount: data?.totalCount ?? 0,
          onPageChange: (p) => setPageIndex(p),
          onPageSizeChange: (s) => {
            setPageSize(s);
            setPageIndex(1);
          },
        }}
        columns={[
          {
            key: 'at',
            header: 'Thời gian',
            width: 165,
            nowrap: true,
            render: (log) => (
              <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#475569' }}>
                {formatDateTimeVN(log.at)}
              </span>
            ),
          },
          {
            key: 'username',
            header: 'Tài khoản',
            width: 145,
            render: (log) => (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: '#0f172a' }}>
                <User size={13} color="#94a3b8" />
                <span>{log.username}</span>
              </div>
            ),
          },
          {
            key: 'entity',
            header: 'Thực thể',
            width: 140,
            render: (log) => <span style={{ fontWeight: 600, color: '#334155' }}>{log.entity}</span>,
          },
          {
            key: 'entityId',
            header: 'Khóa đối tượng',
            width: 115,
            render: (log) => (
              <span style={{ fontFamily: 'monospace', fontSize: '12px', color: '#64748b' }}>
                {log.entityId || '-'}
              </span>
            ),
          },
          {
            key: 'action',
            header: 'Hành động',
            width: 145,
            nowrap: true,
            render: (log) => (
              <span className={`badge ${getActionBadgeClass(log.action)}`} style={{ fontWeight: 700 }}>
                {log.action}
              </span>
            ),
          },
          {
            key: 'detail',
            header: 'Nội dung thay đổi',
            render: (log) => (
              <div
                style={{
                  fontSize: '12px',
                  fontFamily: 'monospace',
                  color: '#475569',
                  maxWidth: '380px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={log.detail || ''}
              >
                {log.detail || '-'}
              </div>
            ),
          },
          {
            key: 'view',
            header: 'Thao tác',
            width: 80,
            align: 'right',
            nowrap: true,
            render: (log) =>
              log.detail ? (
                <TableActionButtons
                  extraActions={[
                    {
                      key: 'view',
                      label: 'Xem chi tiết đầy đủ',
                      icon: <Eye size={14} />,
                      variant: 'primary',
                      onClick: () => setSelectedDetail(log),
                    },
                  ]}
                />
              ) : (
                <span style={{ color: '#94a3b8', fontSize: '12px' }}>—</span>
              ),
          },
        ] as DataTableColumn<AuditLogItem>[]}
      />

      {/* Detail Viewer Modal */}
      {selectedDetail && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px', maxHeight: '80vh' }}>
            <div className="modal-header">
              <div>
                <h2 className="card-title" style={{ margin: 0, fontSize: '15px' }}>
                  Chi Tiết Sự Kiện #{selectedDetail.id}
                </h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  {formatDateTimeVN(selectedDetail.at)} • {selectedDetail.username} • {selectedDetail.action}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="btn btn-sm btn-secondary"
                style={{ padding: '4px' }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              className="modal-body"
              style={{
                backgroundColor: '#090d16',
                color: '#38bdf8',
                padding: '16px',
                fontFamily: 'monospace',
                fontSize: '12px',
                lineHeight: '1.5'
              }}
            >
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                {formatDetail(selectedDetail.detail)}
              </pre>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="btn btn-secondary"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
