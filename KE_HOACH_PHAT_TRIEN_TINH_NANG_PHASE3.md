# KẾ HOẠCH PHÁT TRIỂN & ĐẶC TẢ TÍNH NĂNG MỞ RỘNG (PHASE 3 ROADMAP)
**Dự Án:** Hệ Thống Chấm Công & Quản Lý Nghỉ Phép Superbrain  
**Vai trò:** Technical Project Manager / Lead Product Owner  
**Thời gian lập kế hoạch:** Tháng 11/2026  
**Mục tiêu chính:** Nâng cấp trải nghiệm người dùng, tự động hóa toàn trình và mở rộng quy mô hệ thống trường Superbrain toàn quốc.

---

## 1. TỔNG QUAN CHIẾN LƯỢC PHASE 3

Dựa trên kết quả khảo sát thực tế và phân tích vận hành từ Phase 1 & 2, hệ thống cốt lõi đã chạy ổn định với quy tắc chấm công PC (MAC) và Mobile (Wifi + GPS). Tuy nhiên, để tối ưu hóa hiệu suất và giảm thiểu 90% các sự cố người dùng cuối, **Phase 3** tập trung vào 3 trụ cột chính:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CHIẾN LƯỢC NÂNG CẤP PHASE 3                     │
├─────────────────────┬──────────────────────┬───────────────────────────┤
│    TRỤ CỘT 1: ZMA   │    TRỤ CỘT 2: AI     │    TRỤ CỘT 3: PAYROLL     │
│   Zalo Mini App     │    Face ID Liveness  │   Tự động hóa Tính Lương  │
│  Tiện lợi, không app│  Chống gian lận 100% │  Kết nối công -> chi lương│
└─────────────────────┴──────────────────────┴───────────────────────────┘
```

---

## 2. ĐẶC TẢ CHI TIẾT TÍNH NĂNG ƯU TIÊN HÀNG ĐẦU (P1)

### 2.1. Tính Năng 1: Zalo Mini App Chấm Công Superbrain (ZMA-CC)
* **Mã Epic:** `EPIC-ZMA-01`
* **Mức độ ưu tiên:** P1 (Cao nhất)
* **Thời gian dự kiến:** 4 tuần (Sprint 1 - 2)

#### A. Mục tiêu & Vấn đề giải quyết:
- 100% nhân sự Superbrain đã có tài khoản Zalo.
- Loại bỏ hoàn toàn rào cản phải nhớ link website nội bộ, đăng nhập lại nhiều lần hoặc quên bật vị trí.
- Nhận thông báo duyệt đơn nghỉ phép, đơn giải trình ngay trong khung chat Zalo thông qua **ZNS (Zalo Notification Service)**.

#### B. User Stories & Acceptance Criteria:
1. **US-ZMA-01 (Đăng nhập 1 chạm):**
   - *Là:* Nhân viên / Giáo viên Superbrain.
   - *Tôi muốn:* Mở Zalo Mini App và hệ thống tự nhận diện số điện thoại để đăng nhập mà không cần nhập User/Pass.
   - *Tiêu chí nghiệm thu (AC):*
     - Hệ thống gọi Zalo API `getPhoneNumber` (với sự đồng ý của user).
     - Đối chiếu với trường `Employees.PhoneNumber` trong cơ sở dữ liệu SQL Server.
     - Nếu trùng khớp -> Tự động cấp token và chuyển vào Dashboard.

2. **US-ZMA-02 (Điểm danh GPS + Wifi qua Zalo):**
   - *Là:* Giáo viên đứng lớp tại chi nhánh.
   - *Tôi muốn:* Bấm nút "Điểm danh vào lớp" ngay trên Zalo Mini App.
   - *Tiêu chí nghiệm thu (AC):*
     - ZMA xin quyền vị trí chính xác (`getLocation`).
     - Tự động lấy BSSID/SSID mạng Wifi hiện tại.
     - Backend xác thực Geofence hợp lệ -> Ghi nhận lượt chấm công thành công kèm thông báo popup xanh trong < 1 giây.

3. **US-ZMA-03 (Thông báo đẩy ZNS):**
   - *Là:* Nhân viên gửi đơn xin nghỉ phép.
   - *Tôi muốn:* Nhận được tin nhắn từ Zalo Official Account Superbrain ngay khi Quản lý duyệt hoặc từ chối.
   - *Tiêu chí nghiệm thu (AC):*
     - Hệ thống bắn webhook qua Zalo ZNS API với template thông báo đã đăng ký.
     - Thời gian tin nhắn đến điện thoại < 5 giây từ khi Quản lý bấm Duyệt.

---

### 2.2. Tính Năng 2: Chấm Công Nhận Diện Khuôn Mặt AI (AI-FACE)
* **Mã Epic:** `EPIC-FACE-02`
* **Mức độ ưu tiên:** P1 (Cao)
* **Thời gian dự kiến:** 5 tuần (Sprint 2 - 3)

#### A. Mục tiêu & Vấn đề giải quyết:
- Giải quyết bài toán chấm công hộ hoặc quên điện thoại.
- Triển khai linh hoạt 2 chế độ:
  1. *Chế độ Personal:* Quét mặt qua camera điện thoại trên Zalo Mini App / Web ESS.
  2. *Chế độ Kiosk Chi Nhánh:* 01 máy tính bảng Android/iPad đặt tại quầy lễ tân chi nhánh, giáo viên bước vào chỉ cần nhìn vào màn hình là điểm danh xong.

#### B. Thiết kế Kỹ thuật & Chống Giả Mạo (Liveness Detection):
- **Model AI:** Sử dụng mô hình nhận diện khuôn mặt nhẹ (Lightweight Deep Learning - InsightFace / MobileFaceNet) triển khai on-premise VPS hoặc Docker container riêng biệt.
- **Thuật toán Liveness:**
  - Phát hiện chuyển động tự nhiên (nhấp nháy mắt, cử động đầu nhẹ).
  - Phân tích độ sâu và phản xạ ánh sáng để chặn 100% hình ảnh chụp lại từ màn hình điện thoại khác hoặc ảnh in màu giấy.
- **Bảo mật sinh trắc học:** Tuyệt đối không lưu ảnh gốc nhạy cảm của nhân viên lên server công cộng; chỉ trích xuất và mã hóa vector đặc trưng (**Face Embedding Vector - 512 chiều float**) lưu vào SQL Server (`tbl_EmployeeBiometrics`).

---

### 2.3. Tính Năng 3: Mô-Đun Tự Động Hóa Tính Lương (PAYROLL-AUTO)
* **Mã Epic:** `EPIC-PAY-03`
* **Mức độ ưu tiên:** P2
* **Thời gian dự kiến:** 5 tuần (Sprint 3 - 4)

#### A. Luồng Dữ Liệu Tự Động:
```
[Bảng Công Cuối Kỳ Đã Khóa] 
        │
        ▼ (1-Click Sync)
[Động Cơ Tính Lương - PayrollEngine]
        ├── 1. Lương cứng theo ngày công thực tế (Actual / Standard Workdays)
        ├── 2. Lương đứng lớp theo số tiết thực tế (Áp dụng cho Giáo viên)
        ├── 3. Phụ cấp (Trách nhiệm, Ăn trưa, Thâm niên, Chuyên cần)
        ├── 4. Khấu trừ (Đi trễ lũy tiến, Nghỉ không phép, Tạm ứng)
        ├── 5. Bảo hiểm bắt buộc (BHXH 8%, BHYT 1.5%, BHTN 1%)
        └── 6. Thuế TNCN (Giảm trừ gia cảnh 11tr + 4.4tr/người phụ thuộc)
        │
        ▼
[Bảng Lương Tổng Hợp & Phiếu Lương Điện Tử (Payslip)]
        ├── Xuất Excel báo cáo Kế toán & Ngân hàng (Chi lương hàng loạt)
        └── Gửi Phiếu lương bảo mật có mã PIN đến Zalo/Portal từng nhân viên
```

---

## 3. LỘ TRÌNH TRIỂN KHAI THEO SPRINT (SPRINT SCHEDULE)

| Sprint | Thời gian | Hạng mục công việc chính | Kết quả đầu ra (Deliverables) |
| :--- | :---: | :--- | :--- |
| **Sprint 1** | Tuần 1 - 2 | - Đăng ký Zalo Doanh nghiệp & Zalo Mini App ID.<br>- Xây dựng UI/UX ZMA bằng React TypeScript & Zaui framework.<br>- Tích hợp Zalo Auth API & đối soát mã nhân viên. | Bản ZMA Alpha chạy thử nghiệm nội bộ Hội sở. |
| **Sprint 2** | Tuần 3 - 4 | - Tích hợp chức năng Check-in GPS + Wifi trên ZMA.<br>- Tích hợp Zalo ZNS thông báo duyệt phép.<br>- Thử nghiệm mô hình AI Face Embedding & API so khớp khuôn mặt. | - Bản ZMA Release Candidate.<br>- API nhận diện khuôn mặt đạt độ chính xác > 99%. |
| **Sprint 3** | Tuần 5 - 6 | - Tích hợp camera quét mặt Kiosk & Mobile.<br>- Hoàn thiện module Anti-Spoofing (Liveness Check).<br>- Thiết kế cấu trúc bảng dữ liệu tính lương (`tbl_PayrollConfigs`, `tbl_Payslips`). | - Hoàn tất tính năng Chấm công AI Face ID.<br>- Schema và Service tính lương sơ bộ. |
| **Sprint 4** | Tuần 7 - 8 | - Hoàn thiện công thức lương Giáo viên & Nhân viên.<br>- Màn hình Quản lý Bảng lương & Xuất phiếu lương điện tử.<br>- Kiểm thử tải (Load Testing) và bảo mật dữ liệu lương. | Bản phát hành chính thức Phase 3 sẵn sàng chạy toàn quốc. |

---

## 4. QUẢN TRỊ RỦI RO DỰ ÁN (RISK MANAGEMENT MATRIX)

| Mã Rủi Ro | Mô tả rủi ro | Mức độ | Biện pháp phòng ngừa & Xử lý (Mitigation Plan) |
| :---: | :--- | :---: | :--- |
| **RSK-01** | Xét duyệt Zalo Mini App kéo dài do chính sách Zalo xét duyệt quyền định vị | **Cao** | Đăng ký hồ sơ pháp lý doanh nghiệp Superbrain sớm; chuẩn bị video demo rõ ràng mục đích sử dụng định vị nội bộ cho chấm công. |
| **RSK-02** | Camera một số máy tính bảng cũ ở chi nhánh có độ phân giải thấp gây trễ AI | **Vừa** | Tối ưu hóa kích thước frame ảnh (nén chuẩn 640x480 trước khi đưa vào mô hình); fallback về cơ chế nhập mã PIN hoặc quẹt thẻ dự phòng. |
| **RSK-03** | Sai lệch công thức tính lương do các chi nhánh nhượng quyền có mức phụ cấp khác nhau | **Vừa** | Thiết kế bảng tham số phụ cấp theo cơ chế đa cấp: Mặc định cấp Hệ Thống -> Ghi đè cấp Chi Nhánh. |

---

## 5. TỔNG KẾT & BƯỚC ĐI TIẾP THEO

Bản kế hoạch trên đảm bảo tính liền mạch với kiến trúc hiện có của dự án. Antigravity cùng Ban Điều Hành có thể tiến hành phê duyệt lộ trình và kích hoạt Sprint 1 ngay khi có yêu cầu.

