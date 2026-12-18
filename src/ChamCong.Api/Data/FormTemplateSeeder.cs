using Microsoft.EntityFrameworkCore;

namespace ChamCong.Api.Data;

/// <summary>
/// Khởi tạo sẵn 4 biểu mẫu chuẩn cho từng hội sở/công ty:
/// 1) DNTT - Phiếu Đề Nghị Thanh Toán (A4 Dọc, bắt buộc đính kèm, có tổng tiền)
/// 2) DNTU - Phiếu Đề Nghị Tạm Ứng (A4 Dọc, có tổng tiền)
/// 3) DNMH - Phiếu Đề Nghị Mua Hàng (A4 Dọc, bắt buộc đính kèm, có tổng tiền)
/// 4) PXK  - Phiếu Đề Nghị Xuất Kho (A5 Ngang, bảng kê vật tư/sách)
/// </summary>
public static class FormTemplateSeeder
{
    public static async Task SeedDefaultsForCompanyAsync(AppDbContext db, int companyId, int createdByUserId = 1, CancellationToken ct = default)
    {
        var existingCodes = (await db.FormTemplates
            .AsNoTracking()
            .Where(t => t.CompanyId == companyId)
            .Select(t => t.FormCode)
            .ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var defaults = BuildDefaultTemplates(companyId, createdByUserId);
        bool added = false;
        foreach (var tpl in defaults)
        {
            if (!existingCodes.Contains(tpl.FormCode))
            {
                db.FormTemplates.Add(tpl);
                added = true;
            }
        }

        if (added)
        {
            await db.SaveChangesAsync(ct);
        }
    }

    public static List<FormTemplate> BuildDefaultTemplates(int companyId, int createdByUserId = 1)
    {
        var now = DateTime.Now;
        return new List<FormTemplate>
        {
            new FormTemplate
            {
                CompanyId = companyId,
                FormCode = "DNTT",
                Title = "Phiếu Đề Nghị Thanh Toán",
                Category = "FINANCE",
                Description = "Dùng khi đề nghị thanh toán chi phí đã phát sinh (in ấn, tiếp khách, văn phòng phẩm, công tác phí...). Bắt buộc đính kèm hóa đơn/bill chứng từ.",
                PaperSize = "A4",
                Orientation = "PORTRAIT",
                RequireAttachment = true,
                AttachmentGuide = "Đính kèm ảnh chụp hoặc file PDF hóa đơn GTGT, phiếu thu hoặc bill chuyển khoản liên quan.",
                HasAmountField = true,
                FieldsSchemaJson = """
                [
                  {"key":"noi_dung_chi","label":"Nội dung đề nghị thanh toán","type":"TEXTAREA","required":true,"placeholder":"VD: Thanh toán chi phí in tờ rơi tuyển sinh khóa hè tháng 12"},
                  {"key":"hinh_thuc_thanh_toan","label":"Hình thức thanh toán","type":"SELECT","required":true,"options":["Chuyển khoản","Tiền mặt"]},
                  {"key":"thong_tin_thu_huong","label":"Thông tin thụ hưởng (STK / Ngân hàng / Chủ TK)","type":"TEXT","required":false,"placeholder":"VD: 1903xxxxxxx - Techcombank - Nguyễn Văn A"},
                  {"key":"bang_ke_chi_phi","label":"Bảng kê chi tiết khoản chi","type":"LINE_ITEMS","required":true,"isAmountSource":true,"columns":["Nội dung khoản chi","Số lượng","Đơn giá (VNĐ)","Ghi chú"]}
                ]
                """,
                PrintTemplateHtml = """
                <table class="form-header-table">
                  <tr>
                    <td style="width:62%;vertical-align:top;">
                      <div class="company-brand-row">
                        {{logo_cong_ty}}
                        <div>
                          <div class="company-name">{{ten_cong_ty}}</div>
                          <div class="company-sub">Cơ sở / Đơn vị: {{co_so}}</div>
                        </div>
                      </div>
                    </td>
                    <td style="width:38%;vertical-align:top;text-align:right;">
                      <div class="form-meta-box">
                        <div><strong>Mẫu số:</strong> {{ma_bieu_mau}}</div>
                        <div><strong>Số phiếu:</strong> <span class="code-highlight">{{ma_phieu}}</span></div>
                        <div><strong>Ngày lập:</strong> {{ngay_lap}}</div>
                        <div class="qr-wrap">{{ma_qr}}</div>
                      </div>
                    </td>
                  </tr>
                </table>

                <h1 class="doc-title">PHIẾU ĐỀ NGHỊ THANH TOÁN</h1>
                <div class="doc-subtitle">Trích yếu: {{tieu_de_phieu}}</div>

                <table class="info-grid">
                  <tr>
                    <td style="width:50%;"><strong>Người đề nghị:</strong> {{ho_ten_nv}}</td>
                    <td style="width:50%;"><strong>Mã nhân viên:</strong> {{ma_nv}}</td>
                  </tr>
                  <tr>
                    <td><strong>Bộ phận / Phòng ban:</strong> {{phong_ban}}</td>
                    <td><strong>Chức vụ:</strong> {{chuc_vu}}</td>
                  </tr>
                  <tr>
                    <td><strong>Hình thức thanh toán:</strong> {{hinh_thuc_thanh_toan}}</td>
                    <td><strong>Thông tin thụ hưởng:</strong> {{thong_tin_thu_huong}}</td>
                  </tr>
                </table>

                <div class="section-block">
                  <strong>Nội dung thanh toán:</strong> {{noi_dung_chi}}
                </div>

                <div class="section-block">
                  <div class="section-label">Chi tiết các khoản thanh toán:</div>
                  {{bang_ke_chi_phi}}
                </div>

                <div class="amount-summary-box">
                  <div><strong>Tổng số tiền đề nghị thanh toán:</strong> <span class="amount-number">{{tong_tien}} VNĐ</span></div>
                  <div><strong>Bằng chữ:</strong> <em>{{tong_tien_bang_chu}}</em></div>
                  <div><strong>Chứng từ đính kèm:</strong> {{danh_sach_dinh_kem}}</div>
                </div>

                <table class="signature-table cols-4">
                  <tr>
                    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
                    <td><strong>Trưởng bộ phận</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
                    <td><strong>Kế toán kiểm tra</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
                    <td><strong>Ban Giám Đốc</strong><div class="sig-note">(Ký duyệt)</div><div class="sig-space"></div></td>
                  </tr>
                </table>
                """,
                IsActive = true,
                CreatedByUserId = createdByUserId,
                CreatedAt = now,
                UpdatedAt = now
            },
            new FormTemplate
            {
                CompanyId = companyId,
                FormCode = "DNTU",
                Title = "Phiếu Đề Nghị Tạm Ứng",
                Category = "FINANCE",
                Description = "Dùng để đề nghị tạm ứng kinh phí phục vụ công tác, tổ chức sự kiện, mua sắm trước khi có hóa đơn quyết toán.",
                PaperSize = "A4",
                Orientation = "PORTRAIT",
                RequireAttachment = false,
                AttachmentGuide = "Có thể đính kèm dự trù kinh phí hoặc kế hoạch sự kiện (không bắt buộc).",
                HasAmountField = true,
                FieldsSchemaJson = """
                [
                  {"key":"ly_do_tam_ung","label":"Lý do & mục đích tạm ứng","type":"TEXTAREA","required":true,"placeholder":"VD: Tạm ứng chi phí tổ chức buổi trải nghiệm phụ huynh cuối tuần"},
                  {"key":"so_tien_tam_ung","label":"Số tiền đề nghị tạm ứng (VNĐ)","type":"CURRENCY","required":true,"isAmountSource":true,"placeholder":"VD: 3000000"},
                  {"key":"thoi_han_hoan_ung","label":"Thời hạn dự kiến hoàn ứng","type":"DATE","required":true},
                  {"key":"hinh_thuc_nhan","label":"Hình thức nhận tiền","type":"SELECT","required":true,"options":["Chuyển khoản","Tiền mặt"]},
                  {"key":"tai_khoan_nhan","label":"Số tài khoản nhận (nếu chuyển khoản)","type":"TEXT","required":false,"placeholder":"VD: 1903xxxxxxx - Techcombank"}
                ]
                """,
                PrintTemplateHtml = """
                <table class="form-header-table">
                  <tr>
                    <td style="width:62%;vertical-align:top;">
                      <div class="company-brand-row">
                        {{logo_cong_ty}}
                        <div>
                          <div class="company-name">{{ten_cong_ty}}</div>
                          <div class="company-sub">Cơ sở / Đơn vị: {{co_so}}</div>
                        </div>
                      </div>
                    </td>
                    <td style="width:38%;vertical-align:top;text-align:right;">
                      <div class="form-meta-box">
                        <div><strong>Mẫu số:</strong> {{ma_bieu_mau}}</div>
                        <div><strong>Số phiếu:</strong> <span class="code-highlight">{{ma_phieu}}</span></div>
                        <div><strong>Ngày lập:</strong> {{ngay_lap}}</div>
                        <div class="qr-wrap">{{ma_qr}}</div>
                      </div>
                    </td>
                  </tr>
                </table>

                <h1 class="doc-title">GIẤY ĐỀ NGHỊ TẠM ỨNG</h1>
                <div class="doc-subtitle">Trích yếu: {{tieu_de_phieu}}</div>

                <table class="info-grid">
                  <tr>
                    <td style="width:50%;"><strong>Họ và tên người đề nghị:</strong> {{ho_ten_nv}}</td>
                    <td style="width:50%;"><strong>Mã nhân viên:</strong> {{ma_nv}}</td>
                  </tr>
                  <tr>
                    <td><strong>Bộ phận / Phòng ban:</strong> {{phong_ban}}</td>
                    <td><strong>Chức vụ:</strong> {{chuc_vu}}</td>
                  </tr>
                  <tr>
                    <td><strong>Hình thức nhận:</strong> {{hinh_thuc_nhan}}</td>
                    <td><strong>Tài khoản nhận:</strong> {{tai_khoan_nhan}}</td>
                  </tr>
                  <tr>
                    <td colspan="2"><strong>Thời hạn hoàn ứng cam kết:</strong> {{thoi_han_hoan_ung}}</td>
                  </tr>
                </table>

                <div class="section-block">
                  <strong>Lý do / Mục đích tạm ứng:</strong>
                  <div style="margin-top:6px;">{{ly_do_tam_ung}}</div>
                </div>

                <div class="amount-summary-box">
                  <div><strong>Số tiền đề nghị tạm ứng:</strong> <span class="amount-number">{{tong_tien}} VNĐ</span></div>
                  <div><strong>Bằng chữ:</strong> <em>{{tong_tien_bang_chu}}</em></div>
                  <div><strong>Tài liệu đính kèm:</strong> {{danh_sach_dinh_kem}}</div>
                </div>

                <div class="section-block" style="font-style:italic;font-size:12px;">
                  Tôi xin cam kết sử dụng khoản tạm ứng đúng mục đích và nộp đầy đủ chứng từ hoàn ứng đúng thời hạn nêu trên.
                </div>

                <table class="signature-table cols-4">
                  <tr>
                    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
                    <td><strong>Trưởng bộ phận</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
                    <td><strong>Kế toán trưởng</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
                    <td><strong>Giám đốc duyệt</strong><div class="sig-note">(Ký, đóng dấu)</div><div class="sig-space"></div></td>
                  </tr>
                </table>
                """,
                IsActive = true,
                CreatedByUserId = createdByUserId,
                CreatedAt = now,
                UpdatedAt = now
            },
            new FormTemplate
            {
                CompanyId = companyId,
                FormCode = "DNMH",
                Title = "Phiếu Đề Nghị Mua Hàng",
                Category = "FINANCE",
                Description = "Đề xuất mua sắm trang thiết bị, học cụ, tài sản hoặc vật tư văn phòng. Bắt buộc đính kèm báo giá nhà cung cấp.",
                PaperSize = "A4",
                Orientation = "PORTRAIT",
                RequireAttachment = true,
                AttachmentGuide = "Đính kèm tối thiểu 01 file báo giá (PDF / ảnh chụp / Excel) từ nhà cung cấp.",
                HasAmountField = true,
                FieldsSchemaJson = """
                [
                  {"key":"muc_dich_mua","label":"Mục đích sử dụng / Lý do đề xuất","type":"TEXTAREA","required":true,"placeholder":"VD: Mua mới 02 bộ máy in hóa đơn cho quầy tư vấn"},
                  {"key":"ngay_can_hang","label":"Ngày cần nhận hàng","type":"DATE","required":true},
                  {"key":"nha_cung_cap_de_xuat","label":"Nhà cung cấp đề xuất (nếu có)","type":"TEXT","required":false,"placeholder":"VD: Công ty TNHH Thiết Bị ABC"},
                  {"key":"bang_ke_hang_hoa","label":"Danh mục hàng hóa đề nghị mua","type":"LINE_ITEMS","required":true,"isAmountSource":true,"columns":["Tên hàng hóa / Quy cách","Số lượng","Đơn giá dự kiến (VNĐ)","Ghi chú"]}
                ]
                """,
                PrintTemplateHtml = """
                <table class="form-header-table">
                  <tr>
                    <td style="width:62%;vertical-align:top;">
                      <div class="company-brand-row">
                        {{logo_cong_ty}}
                        <div>
                          <div class="company-name">{{ten_cong_ty}}</div>
                          <div class="company-sub">Cơ sở / Đơn vị: {{co_so}}</div>
                        </div>
                      </div>
                    </td>
                    <td style="width:38%;vertical-align:top;text-align:right;">
                      <div class="form-meta-box">
                        <div><strong>Mẫu số:</strong> {{ma_bieu_mau}}</div>
                        <div><strong>Số phiếu:</strong> <span class="code-highlight">{{ma_phieu}}</span></div>
                        <div><strong>Ngày lập:</strong> {{ngay_lap}}</div>
                        <div class="qr-wrap">{{ma_qr}}</div>
                      </div>
                    </td>
                  </tr>
                </table>

                <h1 class="doc-title">PHIẾU ĐỀ NGHỊ MUA HÀNG</h1>
                <div class="doc-subtitle">Trích yếu: {{tieu_de_phieu}}</div>

                <table class="info-grid">
                  <tr>
                    <td style="width:50%;"><strong>Người đề xuất:</strong> {{ho_ten_nv}} ({{ma_nv}})</td>
                    <td style="width:50%;"><strong>Bộ phận:</strong> {{phong_ban}}</td>
                  </tr>
                  <tr>
                    <td><strong>Ngày cần hàng:</strong> {{ngay_can_hang}}</td>
                    <td><strong>Nhà cung cấp đề xuất:</strong> {{nha_cung_cap_de_xuat}}</td>
                  </tr>
                </table>

                <div class="section-block">
                  <strong>Mục đích mua sắm:</strong> {{muc_dich_mua}}
                </div>

                <div class="section-block">
                  <div class="section-label">Danh sách hàng hóa / Dịch vụ cần mua:</div>
                  {{bang_ke_hang_hoa}}
                </div>

                <div class="amount-summary-box">
                  <div><strong>Tổng giá trị dự kiến:</strong> <span class="amount-number">{{tong_tien}} VNĐ</span></div>
                  <div><strong>Bằng chữ:</strong> <em>{{tong_tien_bang_chu}}</em></div>
                  <div><strong>Báo giá đính kèm:</strong> {{danh_sach_dinh_kem}}</div>
                </div>

                <table class="signature-table cols-4">
                  <tr>
                    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
                    <td><strong>Trưởng bộ phận</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space"></div></td>
                    <td><strong>HCNS / Mua hàng</strong><div class="sig-note">(Ký kiểm tra)</div><div class="sig-space"></div></td>
                    <td><strong>Ban Giám Đốc</strong><div class="sig-note">(Ký duyệt)</div><div class="sig-space"></div></td>
                  </tr>
                </table>
                """,
                IsActive = true,
                CreatedByUserId = createdByUserId,
                CreatedAt = now,
                UpdatedAt = now
            },
            new FormTemplate
            {
                CompanyId = companyId,
                FormCode = "PXK",
                Title = "Phiếu Đề Nghị Xuất Kho",
                Category = "WAREHOUSE",
                Description = "Đề nghị xuất kho sách, học cụ, đồng phục, bàn tính Soroban hoặc vật tư đào tạo (khổ A5 ngang gọn nhẹ).",
                PaperSize = "A5",
                Orientation = "LANDSCAPE",
                RequireAttachment = false,
                AttachmentGuide = "Đính kèm danh sách lớp/học viên nếu cần đối chiếu.",
                HasAmountField = false,
                FieldsSchemaJson = """
                [
                  {"key":"ly_do_xuat","label":"Lý do xuất kho","type":"TEXT","required":true,"placeholder":"VD: Xuất sách & bàn tính cho lớp FingerMath K12"},
                  {"key":"nguoi_nhan_hang","label":"Người trực tiếp nhận hàng","type":"TEXT","required":true,"placeholder":"VD: Giáo viên chủ nhiệm / Quản lý cơ sở"},
                  {"key":"ngay_xuat_du_kien","label":"Ngày xuất kho dự kiến","type":"DATE","required":true},
                  {"key":"bang_ke_vat_tu","label":"Bảng kê vật tư / sách cần xuất","type":"LINE_ITEMS","required":true,"showAmount":false,"columns":["Tên vật tư / Sách / Học cụ","ĐVT","Số lượng","Ghi chú"]}
                ]
                """,
                PrintTemplateHtml = """
                <table class="form-header-table">
                  <tr>
                    <td style="width:62%;vertical-align:top;">
                      <div class="company-brand-row">
                        {{logo_cong_ty}}
                        <div>
                          <div class="company-name">{{ten_cong_ty}}</div>
                          <div class="company-sub">Cơ sở: {{co_so}}</div>
                        </div>
                      </div>
                    </td>
                    <td style="width:38%;vertical-align:top;text-align:right;">
                      <div class="form-meta-box">
                        <div><strong>Mẫu số:</strong> {{ma_bieu_mau}} | <strong>Số:</strong> <span class="code-highlight">{{ma_phieu}}</span></div>
                        <div><strong>Ngày lập:</strong> {{ngay_lap}}</div>
                        <div class="qr-wrap">{{ma_qr}}</div>
                      </div>
                    </td>
                  </tr>
                </table>

                <h1 class="doc-title" style="margin:6px 0 4px;font-size:17px;">PHIẾU ĐỀ NGHỊ XUẤT KHO</h1>

                <table class="info-grid">
                  <tr>
                    <td style="width:50%;"><strong>Người đề nghị:</strong> {{ho_ten_nv}} ({{ma_nv}})</td>
                    <td style="width:50%;"><strong>Bộ phận:</strong> {{phong_ban}}</td>
                  </tr>
                  <tr>
                    <td><strong>Người nhận hàng:</strong> {{nguoi_nhan_hang}}</td>
                    <td><strong>Ngày xuất dự kiến:</strong> {{ngay_xuat_du_kien}}</td>
                  </tr>
                  <tr>
                    <td colspan="2"><strong>Lý do xuất kho:</strong> {{ly_do_xuat}}</td>
                  </tr>
                </table>

                <div class="section-block" style="margin-top:6px;">
                  {{bang_ke_vat_tu}}
                </div>

                <table class="signature-table cols-3" style="margin-top:12px;">
                  <tr>
                    <td><strong>Người đề nghị</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space" style="height:36px;"></div><div class="sig-name">{{ho_ten_nv}}</div></td>
                    <td><strong>Thủ kho xuất</strong><div class="sig-note">(Ký, ghi rõ họ tên)</div><div class="sig-space" style="height:36px;"></div></td>
                    <td><strong>Duyệt xuất kho</strong><div class="sig-note">(Quản lý / Giám đốc)</div><div class="sig-space" style="height:36px;"></div></td>
                  </tr>
                </table>
                """,
                IsActive = true,
                CreatedByUserId = createdByUserId,
                CreatedAt = now,
                UpdatedAt = now
            }
        };
    }
}
