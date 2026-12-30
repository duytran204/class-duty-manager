# Báo cáo rà soát và chỉnh sửa — 30/12/2026

## Đã chỉnh sửa trong bản này

### Giao diện React
1. Không còn mặc định tài khoản chưa tải được hồ sơ là `class_leader`; vai trò mặc định an toàn là `member`.
2. Thêm trạng thái chờ tải phiên đăng nhập và hồ sơ. Nếu tài khoản Auth không có hồ sơ `profiles`, ứng dụng dừng ở màn hình báo lỗi thay vì mở dashboard với quyền quản trị.
3. Thành viên chỉ nhìn thấy nhiệm vụ được giao; tổ trưởng chỉ được truy cập dữ liệu nhiệm vụ trong tổ theo RLS.
4. Chỉ `teacher` và `class_leader` được xác nhận nhiệm vụ và xóa nhiệm vụ.
5. Thành viên chỉ được sửa trạng thái nhiệm vụ được giao; tổ trưởng chỉ sửa tiến độ nhiệm vụ trong tổ. Điều này được kiểm tra thêm ở database, không chỉ ẩn/khóa control giao diện.
6. Tài khoản tổ trưởng được gán đúng `team_id` khi tạo nhiệm vụ; danh sách tổ thật được dùng làm lựa chọn mặc định sau khi tải dữ liệu.
7. Form thêm học sinh đã gọi Edge Function `create-account`, gồm họ tên, mã học sinh, tổ, vai trò và mật khẩu tạm.
8. Sửa kiểu dữ liệu hồ sơ cho phép `student_code` và `team_id` null; tránh lỗi tìm kiếm khi hồ sơ thiếu mã.
9. Email tài khoản lấy từ Supabase Auth session thay vì đọc trường `email` không tồn tại trong bảng `profiles`.
10. Công tắc tùy chọn thông báo được khóa lại vì chưa có logic lưu vào `notification_preferences`.

### Supabase / bảo mật
1. Viết lại migration để thay các policy RLS cũ; bỏ policy `using (true)` cho toàn bộ lịch trực.
2. Phạm vi đọc: quản trị lớp xem toàn lớp; tổ trưởng xem tổ mình; thành viên xem nhiệm vụ được giao.
3. Chỉ giáo viên/lớp trưởng quản trị dữ liệu tổ, xác nhận và xóa nhiệm vụ.
4. Thu hồi quyền ghi trực tiếp bảng `profiles` từ client; tạo/cập nhật tài khoản học sinh qua Edge Function có kiểm tra vai trò.
5. Thêm trigger kiểm tra người được phân công thuộc đúng tổ.
6. Trigger chặn tổ trưởng/thành viên sửa các trường bảo vệ như tổ, ngày, nhiệm vụ, người được giao, trạng thái xác nhận và cờ miễn.
7. Với người không phải quản trị, trigger tự đặt `created_by`, trạng thái ban đầu `todo`, `confirmed=false`, `excused=false`.
8. View thống kê dùng `security_invoker=true` để không vượt qua RLS.
9. Edge Function `send-push` kiểm tra JWT và vai trò `teacher`/`class_leader` trước khi gửi, giới hạn số lượng token và độ dài nội dung.

## Kiểm tra đã thực hiện

- Giải nén và đọc các file source từ ZIP người dùng cung cấp.
- Kiểm tra cú pháp TypeScript/TSX bằng TypeScript transpile: các file frontend và Edge Function không có lỗi cú pháp.
- Đã thử `npm install` hai lần nhưng môi trường hiện tại không tải được dependency trước khi hết thời gian chờ.
- Vì thiếu `node_modules`, chưa thể xác nhận `npm run build`/`tsc -b` hoàn chỉnh. Lỗi `tsc` quan sát được chủ yếu do thiếu React, Vite, Supabase và typings, không đủ điều kiện kết luận build thành công.
- Chưa chạy SQL trên project Supabase thật; chưa kiểm thử ma trận RLS với các tài khoản thực tế; chưa triển khai Edge Functions hoặc Vercel.

## Chức năng vẫn cần hoàn thiện

- Quy trình trực bù từ lúc giáo viên yêu cầu, chọn học sinh/ngày, báo hoàn thành đến giáo viên duyệt.
- Bộ lập lịch luân phiên tự động và quy tắc phân công công bằng.
- Lưu tùy chọn thông báo, đăng ký FCM token và lịch gửi push thực tế.
- Theo dõi chuyên cần/điểm danh; hiện phần thống kê chủ yếu dựa trên nhiệm vụ trực và trạng thái xác nhận.
- Quy trình chỉnh sửa/chuyển tổ/xóa hồ sơ an toàn qua Edge Function.
- Kiểm thử database và deploy trên project thật.

**Lưu ý:** Chạy `schema.sql` một lần trên project Supabase mới, sau đó chạy migration. Nếu đã có database đang sử dụng, sao lưu trước khi chạy migration. Không đưa service-role key hoặc Firebase private key vào frontend hay GitHub.
