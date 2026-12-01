import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { CalendarDays, Laptop, Package, Smartphone, UserRound } from 'lucide-react';

interface HeldAsset {
  id: number;
  assetCode: string;
  assetName: string;
  category: string;
  identifierInfo?: string | null;
  specifications?: string | null;
  warrantyUntil?: string | null;
  status: string;
  assignedDate?: string | null;
  conditionNote?: string | null;
  companyName: string;
  currentDepartmentName?: string | null;
}

const categoryLabels: Record<string, string> = {
  LAPTOP: 'Laptop',
  PC: 'Máy tính bàn',
  PHONE: 'Điện thoại',
  PRINTER: 'Máy in',
  ACCESS_CARD: 'Thẻ ra vào',
  SIM_CARD: 'SIM số',
  ACCOUNT: 'Tài khoản / License',
  OTHER: 'Khác'
};

const categoryIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  LAPTOP: Laptop,
  PC: Laptop,
  PHONE: Smartphone,
  SIM_CARD: Smartphone,
  ACCOUNT: UserRound
};

export const EssMyAssetsView: React.FC = () => {
  const toast = useToast();
  const [assets, setAssets] = useState<HeldAsset[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get<HeldAsset[]>('/v1/ess/my-assets');
      setAssets(response.data || []);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Không thể tải danh sách tài sản đang giữ.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void fetchAssets();
  }, [fetchAssets]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <PageHeader
        icon={Package}
        title="Tài sản đang giữ"
        subtitle="Danh sách thiết bị, SIM và tài khoản công ty đang cấp phát cho bạn"
      />
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
          Đang tải danh sách tài sản...
        </div>
      ) : assets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
          <Package className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-bold text-slate-700">Bạn chưa được cấp phát tài sản nào.</p>
          <p className="mt-1 text-xs text-slate-500">Nếu thông tin chưa chính xác, vui lòng liên hệ HCNS.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {assets.map(asset => {
            const CategoryIcon = categoryIcons[asset.category] || Package;
            return (
              <article key={asset.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-blue-50 p-3 text-[#0056B3]">
                    <CategoryIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="truncate text-sm font-extrabold text-slate-900">{asset.assetName}</h2>
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-blue-700">
                        Đang cấp phát
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs font-semibold text-slate-500">{asset.assetCode}</p>
                    <p className="mt-2 text-xs font-semibold text-slate-700">{categoryLabels[asset.category] || asset.category}</p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                  <div>
                    <dt className="text-slate-500">Serial / số SIM / Username</dt>
                    <dd className="mt-1 break-all font-semibold text-slate-800">{asset.identifierInfo || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Cơ sở / bộ phận</dt>
                    <dd className="mt-1 font-semibold text-slate-800">{asset.companyName}{asset.currentDepartmentName ? ` · ${asset.currentDepartmentName}` : ''}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1 text-slate-500"><CalendarDays className="h-3.5 w-3.5" /> Ngày bàn giao</dt>
                    <dd className="mt-1 font-semibold text-slate-800">{asset.assignedDate ? new Date(asset.assignedDate).toLocaleDateString('vi-VN') : '—'}</dd>
                  </div>
                  {asset.warrantyUntil && (
                    <div>
                      <dt className="text-slate-500">Bảo hành / hết hạn</dt>
                      <dd className="mt-1 font-semibold text-slate-800">{new Date(asset.warrantyUntil).toLocaleDateString('vi-VN')}</dd>
                    </div>
                  )}
                  {asset.specifications && (
                    <div className="col-span-2">
                      <dt className="text-slate-500">Thông tin / quyền hạn</dt>
                      <dd className="mt-1 whitespace-pre-line text-slate-700">{asset.specifications}</dd>
                    </div>
                  )}
                  {asset.conditionNote && (
                    <div className="col-span-2">
                      <dt className="text-slate-500">Ghi chú bàn giao</dt>
                      <dd className="mt-1 whitespace-pre-line text-slate-700">{asset.conditionNote}</dd>
                    </div>
                  )}
                </dl>
              </article>
            );
          })}
        </div>
      )}
      {!loading && assets.length > 0 && (
        <p className="text-center text-xs text-slate-500">Đối chiếu tài sản đang giữ và báo ngay cho HCNS nếu có sai lệch.</p>
      )}
    </div>
  );
};
