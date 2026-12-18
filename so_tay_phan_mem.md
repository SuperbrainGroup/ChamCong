# Sổ tay hướng dẫn sử dụng

**Hệ thống Chấm công & Quản trị nhân sự Superbrain**  
Phiên bản 1.0 · Cập nhật 18/12/2026

> [!NOTE]
> Hướng dẫn tổng hợp theo các màn hình đã rà soát. Menu và quyền có thể thay đổi theo tài khoản, cơ sở và phiên bản triển khai. Các thao tác duyệt, chốt kỳ, xóa, đặt lại mật khẩu và lưu dữ liệu chỉ thực hiện khi có thẩm quyền.

## Mục lục

1. [Giới thiệu và đăng nhập](#1-giới-thiệu-và-đăng-nhập)
2. [Nhân viên – Employee / ESS](#2-nhân-viên--employee--ess)
3. [Quản lý – Manager](#3-quản-lý--manager)
4. [Giám đốc – Director](#4-giám-đốc--director)
5. [Nhân sự – HR / HCNS](#5-nhân-sự--hr--hcns)
6. [Quản trị hệ thống – Admin](#6-quản-trị-hệ-thống--admin)
7. [Lưu ý vận hành](#7-lưu-ý-vận-hành)
8. [Khắc phục sự cố](#8-khắc-phục-sự-cố)
9. [Phạm vi xác minh](#9-phạm-vi-xác-minh)

## 1. Giới thiệu và đăng nhập

Hệ thống hỗ trợ điểm danh, bảng công, nghỉ phép, giải trình, hồ sơ nhân sự, công việc, tuyển dụng, đào tạo, biểu mẫu, hợp đồng và tài khoản.

1. Mở địa chỉ hệ thống do tổ chức cung cấp bằng Chrome/Edge và đăng nhập bằng tài khoản cá nhân.
2. Kiểm tra tên đăng nhập, role và cơ sở/phạm vi đang chọn.
3. Dùng menu bên trái mở phân hệ. Dữ liệu tổng hợp thay đổi theo phạm vi cơ sở và bộ lọc.
4. Đăng xuất sau khi dùng máy chung.

| Nhóm | Mục đích | Ghi chú về quyền |
|---|---|---|
| Employee / ESS | Tự phục vụ nghiệp vụ cá nhân | Xem dữ liệu và thao tác thuộc tài khoản |
| Manager | Theo dõi nhóm, xử lý việc được giao | Quyền phụ thuộc cấu hình tài khoản; không xác nhận là role độc lập |
| Director | Điều hành và theo dõi hoạt động | Phạm vi phụ thuộc cơ sở được gán |
| HR / HCNS | Vận hành hồ sơ, nghỉ phép và chấm công | Có thể có quyền xử lý kỳ công và hồ sơ nhân sự |
| Admin | Quản trị user và quyền | Các thay đổi cấu hình chỉ dành cho người được giao trách nhiệm |

Trong danh sách tài khoản đã xem có các role Admin, Director, HCNS và Employee. Manager là nhóm nghiệp vụ/quyền được gán; chưa thấy role riêng trong danh sách role.

## 2. Nhân viên – Employee / ESS

### Chức năng thường dùng

- **Điểm Danh & Chấm Công**: xem trạng thái và thực hiện điểm danh theo hướng dẫn trên màn hình.
- **Lịch Sử & Bảng Công**: đối chiếu lượt công/ngày công cá nhân.
- **Đơn Nghỉ Phép & Giải Trình**: gửi đơn và theo dõi trạng thái.
- **Việc Hôm Nay (To-do)**: xem việc được giao và tiến độ.
- **Đào Tạo & Trắc Nghiệm**: đọc tài liệu và làm quiz được giao.
- **Biểu Mẫu & In Trình Ký**: tạo phiếu theo mẫu và quyền được cấp.
- **Thiết Bị & Địa Chỉ MAC**: xem thông tin thiết bị đã đăng ký.
- Các mục tài sản/dịch vụ/offboarding chỉ xuất hiện khi tài khoản được phân quyền.

### Điểm danh

1. Mở **Điểm Danh & Chấm Công**.
2. Kiểm tra ngày, lịch/ca và hướng dẫn thiết bị hiển thị.
3. Thực hiện chấm công thật theo quy định; không bấm thử trên dữ liệu vận hành.
4. Đọc thông báo kết quả, sau đó đối chiếu tại **Lịch Sử & Bảng Công**.

Phương thức xác thực phụ thuộc cấu hình cơ sở và thiết bị. Làm theo thông báo của ứng dụng; nếu thiết bị không nhận diện, liên hệ HR/Admin.

### Nghỉ phép và giải trình

1. Mở **Đơn Nghỉ Phép & Giải Trình**, chọn đúng loại đơn.
2. Nhập ngày/giờ, lý do cụ thể và đính kèm minh chứng nếu được yêu cầu.
3. Kiểm tra lại thông tin trước khi gửi.
4. Theo dõi trạng thái và ghi chú; bổ sung thông tin nếu người xử lý yêu cầu.

Đối chiếu công thường xuyên. Nếu thấy thiếu/sai lượt, gửi giải trình thay vì tự sửa dữ liệu. Với biểu mẫu tài chính, kiểm tra chứng từ và tổng tiền trước khi gửi.

## 3. Quản lý – Manager

Quản lý chỉ thao tác trên nhân viên/công việc thuộc phạm vi được cấp. Chức danh quản lý không tự động đồng nghĩa với quyền duyệt.

### Theo dõi nhóm và công việc

- Dùng dashboard và danh sách được cấp để nắm tình hình nhóm.
- Mở **Dự Án & Công Việc**, chọn Kanban hoặc Danh sách; lọc dự án, nhân sự, ưu tiên; theo dõi blocker và việc quá hạn.
- Kiểm tra người phụ trách, hạn và tiến độ trước khi thay đổi trạng thái.

### Xử lý đơn của nhân viên

1. Mở danh sách yêu cầu/đơn được cấp.
2. Kiểm tra nhân viên, khoảng thời gian, lý do, minh chứng và lịch làm việc.
3. Chỉ duyệt/từ chối khi đúng thẩm quyền; ghi chú nếu cần bổ sung.
4. Theo dõi trạng thái sau xử lý. Nếu không có quyền, chuyển HR.

> [!IMPORTANT]
> Phê duyệt có thể ảnh hưởng phép hoặc bảng công. Không xử lý ngoài phạm vi được giao.

## 4. Giám đốc – Director

### Dashboard và phạm vi

1. Mở **Trang Tổng Quan** và chọn đúng cơ sở/phạm vi.
2. Xem các thẻ KPI, nhân sự/chấm công, công việc, đào tạo, tài sản/chi phí nếu có.
3. Mở phân hệ chi tiết để kiểm tra trước khi ra quyết định.

Trong dữ liệu mẫu tại Hội sở, dashboard hiển thị các chỉ số về nhân sự, tỷ lệ chấm công, tiến độ, blocker/quá hạn, biểu mẫu chờ ký và đào tạo. Số liệu thay đổi theo bộ lọc và thời điểm.

### Các phân hệ trên menu Director

| Phân hệ | Hướng dẫn sử dụng |
|---|---|
| Danh Mục Nhân Sự | Tìm/lọc nhân viên, chức danh, bộ phận, khối; xem hồ sơ và thao tác Excel theo quyền |
| Khung Yêu Cầu Công Việc | Chọn phòng ban/chức danh để xem yêu cầu chung và yêu cầu riêng |
| Dự Án & Công Việc | Kanban/danh sách, dự án, bộ lọc và theo dõi tiến độ |
| Đào Tạo & Quiz | Kho tài liệu, ngân hàng câu hỏi, báo cáo đọc và kết quả quiz |
| Kho Biểu Mẫu & Trình Ký | Danh sách mẫu, thiết kế in và thống kê/xác nhận trình ký |
| Dịch Vụ & Chi Phí Cố Định | Danh sách/lịch tháng, khoản định kỳ và bộ lọc |
| Tuyển Dụng & CV | Theo dõi ứng viên theo giai đoạn và vị trí thiếu người |
| Hợp Đồng & BHXH | Hồ sơ hợp đồng, cảnh báo hết hạn, sổ BHXH/BHYT, biến động |
| Bàn Giao Nghỉ Việc | Theo dõi checklist, tài liệu và hồ sơ chờ duyệt |
| Quản Lý Nghỉ Phép | Đơn, ngày nghỉ ghi nhận và sổ dư/quỹ phép |
| Tài Khoản & Quyền | Xem danh sách user, role, cơ sở được gán |

Chọn phạm vi chính xác khi so sánh dashboard. Chuyển giai đoạn tuyển dụng, duyệt bàn giao/nghỉ phép hoặc sửa dữ liệu chỉ khi được giao quyền. Nếu thẻ tổng hợp lệch tab chi tiết, làm mới và đối chiếu bộ lọc trước khi báo cáo.

## 5. Nhân sự – HR / HCNS

### Hồ sơ nhân viên

1. Mở **Danh Mục Nhân Sự**, tìm theo tên/chức danh/bộ phận và dùng bộ lọc khi cần.
2. Mở hồ sơ 360° để xem tổng quan, định danh/thuế, hợp đồng/BHXH, bằng cấp, công/phép và tài sản nếu có.
3. Chọn **Chỉnh sửa nhân viên** chỉ khi đã xác minh yêu cầu cập nhật; rà lại trước khi lưu.
4. Các thao tác xóa nhân viên, đặt lại mật khẩu và thay đổi dữ liệu nhạy cảm cần đúng quy trình nội bộ.

**Ngày sinh:** Form chỉnh sửa nhân viên đã kiểm tra ngày 18/12/2026 chưa hiển thị trường ngày sinh. Hãy xác minh phiên bản mới trước khi hướng dẫn nhập hoặc cập nhật trường này.

### Nghỉ phép và công

- **Quản Lý Nghỉ Phép**: lọc đơn chờ/tất cả/đã duyệt/từ chối; kiểm tra thời gian, số ngày, lý do và minh chứng trước khi xử lý.
- **Danh Sách Nghỉ Đã Ghi Nhận**: tra cứu ngày nghỉ đã được lưu hoặc nhập theo quy trình.
- **Sổ Dư & Quỹ Phép**: chọn năm và kỳ công đã chốt; xem đầu kỳ, tích lũy, đã dùng, còn lại; dùng sổ cái để đối chiếu.
- Với chấm công, chọn kỳ, kiểm tra dữ liệu và cảnh báo, đối soát các đơn đã duyệt, rồi mới tính/chỉnh/chốt theo quyền.
- Khi sửa tay, ghi nhận lý do và xác minh lịch sử/hoàn tác nếu giao diện hỗ trợ.

> [!WARNING]
> Tính lại, sửa tay hoặc chốt kỳ có thể ảnh hưởng bảng công. Đối soát và tuân thủ phê duyệt nội bộ trước khi thao tác.

### Hợp đồng, BHXH, đào tạo và bàn giao

- **Hợp Đồng & BHXH**: theo dõi hiệu lực/cảnh báo; mở tab **Sổ BHXH & Thẻ BHYT** để đối chiếu mã sổ, nơi khám, lương đóng, tình trạng và tham gia; mở tab biến động khi cần.
- Tải tệp scan vào đúng hồ sơ, nhân viên và loại tài liệu.
- **Đào Tạo & Quiz**: theo dõi tài liệu, câu hỏi, lượt đọc và điểm quiz.
- **Kho Biểu Mẫu & Trình Ký**: kiểm tra mẫu, chứng từ, tổng tiền và trạng thái ký.
- **Bàn Giao Nghỉ Việc**: rà checklist, người nhận, tài liệu và tiến độ trước khi chuyển duyệt.
- **Tuyển Dụng & CV**: theo dõi ứng viên và các giai đoạn theo phân công.

Trong lượt kiểm tra mẫu, thẻ tổng hợp BHXH có lúc hiện 0/0, trong khi tab sổ BHXH sau khi tải hiển thị 10/14 (71%). Khi gặp chênh lệch, làm mới và xác minh tab chi tiết.

## 6. Quản trị hệ thống – Admin

### Tài khoản và quyền

1. Mở **Tài Khoản & Quyền**.
2. Tìm tài khoản, kiểm tra user, họ tên, role, cơ sở, trạng thái và lần đăng nhập cuối.
3. Khi tạo/sửa, xác nhận đúng nhân viên, vai trò và phạm vi cơ sở trước khi lưu.
4. Phối hợp HR khi có thay đổi bộ phận/trạng thái làm việc; kiểm tra quyền sau cập nhật.

### Hỗ trợ truy cập và cấu hình

- Xác minh danh tính, tài khoản, thiết bị, cơ sở và thông báo lỗi trước khi hỗ trợ đăng ký lại thiết bị.
- Chỉ thay đổi thiết lập tổ chức, ca, cơ sở, mạng/thiết bị hoặc quyền khi được giao trách nhiệm và có thông số đã duyệt.
- Đặt lại mật khẩu, mở khóa hoặc xóa tài khoản là thao tác nhạy cảm; ghi nhận lý do theo quy trình nội bộ.

> [!NOTE]
> Các tham số kỹ thuật như GPS, Wi‑Fi và ca phụ thuộc môi trường. Tài liệu này không thay thế hướng dẫn cấu hình kỹ thuật của bản triển khai.

## 7. Lưu ý vận hành

1. Xác nhận đúng tài khoản, role, cơ sở, kỳ và bộ lọc.
2. Không chia sẻ mật khẩu hoặc dùng tài khoản thay người khác.
3. Kiểm tra ngày, nhân viên, loại đơn và chứng từ trước khi gửi/lưu.
4. Không duyệt, chuyển giai đoạn, chốt kỳ, xóa hoặc đặt lại mật khẩu nếu không có thẩm quyền.
5. Ghi rõ lý do khi sửa dữ liệu theo quy trình của đơn vị.
6. Nếu số liệu tổng hợp khác chi tiết, làm mới và kiểm tra phạm vi/bộ lọc.
7. Chỉ tải/xuất dữ liệu nhân sự khi cần cho công việc và lưu tại nơi được phép.
8. Báo HR/Admin khi nghi ngờ tài khoản bị sử dụng trái phép hoặc thiết bị không nhận diện.

## 8. Khắc phục sự cố

| Biểu hiện | Kiểm tra | Hướng xử lý |
|---|---|---|
| Không đăng nhập được | Tên tài khoản, bàn phím, mạng, địa chỉ hệ thống | Liên hệ Admin/HR để xác minh; không đặt lại mật khẩu cho người khác |
| Không thấy menu | Role, cơ sở và tài khoản đang đăng nhập | Nhờ Admin kiểm tra quyền |
| Thiếu nhân viên/số liệu | Bộ lọc, phạm vi cơ sở, trang danh sách | Bỏ lọc không cần thiết, chọn đúng cơ sở và tải lại |
| Điểm danh báo lỗi thiết bị | Thiết bị hiện tại, quyền trình duyệt, nội dung lỗi | Làm theo thông báo; liên hệ HR/Admin nếu cần đăng ký lại |
| Sai/thiếu công | Ngày, kỳ, lịch làm và đơn liên quan | Gửi giải trình hoặc chuyển HR đối soát |
| Đơn đang chờ lâu | Trạng thái và người duyệt | Liên hệ người duyệt/HR, bổ sung hồ sơ nếu được yêu cầu |
| Số dư phép không khớp | Năm, kỳ đã chốt, lịch sử khấu trừ | Xem sổ cái chi tiết rồi nhờ HR kiểm tra |
| Không mở được tài liệu | Quyền truy cập và kết nối | Tải lại; báo HR/Admin kèm tên tài liệu và ảnh lỗi |
| Tổng hợp khác chi tiết | Phạm vi, bộ lọc, thời điểm tải | Làm mới, kiểm tra chi tiết và báo quản trị nếu còn lệch |

## 9. Phạm vi xác minh

Các phân hệ Director, dữ liệu mẫu và danh sách tài khoản được quan sát trực tiếp trong Chrome ngày 18/12/2026. Các mục Employee và HR có thêm thông tin từ lượt rà soát trước. Không phải mọi thao tác ghi dữ liệu đã được chạy; quy trình duyệt/chốt/xóa trong tài liệu là hướng dẫn nghiệp vụ, cần đối chiếu quyền và cấu hình hiện hành.

**Thuật ngữ:** ESS là cổng tự phục vụ nhân viên; HCNS là Hành chính Nhân sự; kỳ công là khoảng tổng hợp công; sổ cái phép là lịch sử phát sinh/sử dụng/điều chỉnh phép; blocker là công việc đang vướng cần tháo gỡ.
