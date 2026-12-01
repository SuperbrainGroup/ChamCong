import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { AlertTriangle, PackageCheck, RefreshCw, Warehouse } from 'lucide-react';

interface AssetSummary {
  totals: Array<{ status: string; count: number }>;
  byCategory: Array<{ category: string; status: string; count: number }>;
  companyAllocation: Array<{ companyId: number; companyName: string; count: number }>;
  departmentAllocation: Array<{ companyId: number; departmentId?: number; departmentName: string; count: number }>;
  atRiskEmployees: Array<{
    companyId: number;
    employeeId: number;
    employeeCode: string;
    employeeName: string;
    employmentStatus?: string | null;
    endDate?: string | null;
    assets: Array<{ id: number; assetCode: string; assetName: string; category: string }>;
  }>;
}

const statusNames: Record<string, string> = {
  AVAILABLE: 'Còn trong kho',
  ASSIGNED: 'Đang sử dụng',
  MAINTENANCE: 'Đang sửa chữa',
  INACTIVE: 'Ngưng sử dụng'
};

const categoryNames: Record<string, string> = {
  LAPTOP: 'Laptop',
  PC: 'Máy tính bàn',
  PHONE: 'Điện thoại',
  SIM_CARD: 'SIM số',
  PRINTER: 'Máy in',
  ACCESS_CARD: 'Thẻ ra vào',
  ACCOUNT: 'Tài khoản / License',
  OTHER: 'Khác'
};

export const DirectorAssetsDashboard: React.FC = () => {
  const { selectedCompany } = useAuth();
  const toast = useToast();
  const [summary, setSummary] = useState<AssetSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get<AssetSummary>('/v1/director/asset-summary', {
        params: selectedCompany?.id ? { companyId: selectedCompany.id } : undefined
      });
      setSummary(response.data);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải báo cáo tài sản.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?.id, toast]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  const totals = useMemo(() => {
    const result = { AVAILABLE: 0, ASSIGNED: 0, MAINTENANCE: 0, INACTIVE: 0 };
    summary?.totals.forEach(item => {
      if (item.status in result) result[item.status as keyof typeof result] = item.count;
    });
    return result;
  }, [summary]);

  const categoryRows = useMemo(() => {
    const grouped = new Map<string, Record<string, number>>();
    summary?.byCategory.forEach(item => {
      const row = grouped.get(item.category) || {};
      row[item.status] = item.count;
      grouped.set(item.category, row);
    });
    return Array.from(grouped.entries()).map(([category, counts]) => ({
      category,
      available: counts.AVAILABLE || 0,
      assigned: counts.ASSIGNED || 0,
      maintenance: counts.MAINTENANCE || 0,
      inactive: counts.INACTIVE || 0
    }));
  }, [summary]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Warehouse}
        title="Báo cáo tài sản"
        subtitle="Tình hình cấp phát, tồn kho và cảnh báo thu hồi — không bao gồm giá mua"
        actions={
          <button type="button" onClick={() => void fetchSummary()} disabled={loading} className="btn btn-secondary btn-sm inline-flex items-center gap-2">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Làm mới
          </button>
        }
      />

      {summary?.atRiskEmployees.length ? (
        <section className="rounded-2xl border border-red-300 bg-red-50 p-4 shadow-sm mt-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-black text-red-900">Cần thu hồi tài sản trước khi nghỉ việc</h2>
              <p className="mt-1 text-xs text-red-800">Các nhân sự đã nghỉ hoặc có ngày nghỉ trong 30 ngày tới nhưng vẫn còn tài sản đang cấp phát.</p>
              <div className="mt-3 space-y-2">
                {summary.atRiskEmployees.map(employee => (
                  <div key={employee.employeeId} className="rounded-xl border border-red-200 bg-white p-3">
                    <p className="text-xs font-bold text-slate-900">
                      {employee.employeeName} <span className="font-mono text-slate-500">({employee.employeeCode})</span>
                      {employee.endDate && <span className="ml-2 text-red-700">· Ngày nghỉ {new Date(employee.endDate).toLocaleDateString('vi-VN')}</span>}
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {employee.assets.map(asset => (
                        <li key={asset.id} className="rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800">
                          {asset.assetCode} · {asset.assetName}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : (
        !loading && (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 mt-4 text-sm font-semibold text-emerald-800">
            <PackageCheck className="h-5 w-5" /> Không có cảnh báo tài sản chưa thu hồi cho nhân sự sắp hoặc đã nghỉ.
          </div>
        )
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(['ASSIGNED', 'AVAILABLE', 'MAINTENANCE', 'INACTIVE'] as const).map(status => (
          <div key={status} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="text-xs font-semibold text-slate-500">{statusNames[status]}</span>
            <strong className="mt-1 block text-2xl font-black text-slate-900">{loading ? '—' : totals[status]}</strong>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-black text-slate-900"><Warehouse className="h-4 w-4 text-blue-700" /> Tồn kho theo nhóm tài sản</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Nhóm tài sản</th>
                <th className="px-3 py-2.5">Đang sử dụng</th>
                <th className="px-3 py-2.5">Còn trong kho</th>
                <th className="px-3 py-2.5">Đang sửa</th>
                <th className="px-3 py-2.5">Ngưng dùng</th>
                <th className="px-3 py-2.5">Tổng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">Đang tải báo cáo...</td></tr>
              ) : categoryRows.length === 0 ? (
                <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">Chưa có dữ liệu tài sản.</td></tr>
              ) : categoryRows.map(row => (
                <tr key={row.category}>
                  <td className="px-3 py-3 font-semibold text-slate-800">{categoryNames[row.category] || row.category}</td>
                  <td className="px-3 py-3">{row.assigned}</td>
                  <td className="px-3 py-3">{row.available}</td>
                  <td className="px-3 py-3">{row.maintenance}</td>
                  <td className="px-3 py-3">{row.inactive}</td>
                  <td className="px-3 py-3 font-black">{row.assigned + row.available + row.maintenance + row.inactive}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-black text-slate-900">Phân bổ theo cơ sở</h2>
          <div className="mt-3 space-y-2">
            {(summary?.companyAllocation || []).map(company => (
              <div key={company.companyId} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-xs">
                <span className="font-semibold text-slate-700">{company.companyName}</span>
                <span className="font-black text-slate-900">{company.count} tài sản</span>
              </div>
            ))}
            {!loading && !summary?.companyAllocation.length && <p className="py-5 text-center text-xs text-slate-500">Chưa có tài sản được cấp phát.</p>}
          </div>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-black text-slate-900">Phân bổ theo phòng ban</h2>
          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
            {(summary?.departmentAllocation || []).map((department, index) => (
              <div key={`${department.companyId}-${department.departmentId ?? index}`} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-xs">
                <span className="font-semibold text-slate-700">{department.departmentName}</span>
                <span className="font-black text-slate-900">{department.count} tài sản</span>
              </div>
            ))}
            {!loading && !summary?.departmentAllocation.length && <p className="py-5 text-center text-xs text-slate-500">Chưa có tài sản được phân bổ cho phòng ban.</p>}
          </div>
        </section>
      </div>
    </div>
  );
};
