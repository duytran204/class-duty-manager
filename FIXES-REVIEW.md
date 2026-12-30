# Rà soát và sửa lỗi - 30/12/2026

## Đã sửa trong gói này

1. Bổ sung `src/vite-env.d.ts` khai báo `ImportMetaEnv` cho Vite, xử lý lỗi TypeScript `Property 'env' does not exist on type 'ImportMeta'`.
2. Viết lại JSX ở phần thông báo (`App.tsx`) và bảng lịch trực (`DutyTable`) thành nhiều dòng, sửa hai lỗi cú pháp TypeScript TS1005 `'}' expected` từng xuất hiện tại khu vực dòng 106 và 119.
3. Cho vai trò `teacher` có quyền quản trị ở giao diện, thống nhất với migration SQL đã mở quyền quản trị lớp cho giáo viên.
4. Không thực hiện xóa trực tiếp hồ sơ Supabase từ trình duyệt vì migration đã thu hồi quyền ghi/xóa bảng `profiles`; giao diện hiện thông báo cần xử lý bằng quy trình quản trị an toàn.
5. Thêm `.gitignore` để loại `node_modules`, `dist`, `.env`, cache TypeScript và cấu hình Vercel khỏi Git.
6. Cập nhật hướng dẫn tạo repository mới `duytran204/class-duty-manager`, thay remote cũ và xử lý 403 bằng PAT đúng quyền.

## Những việc chưa thể xác nhận trong môi trường đóng gói

- `npm install` không hoàn tất do môi trường tải gói bị timeout; vì vậy chưa xác nhận được `npm run build` hoàn chỉnh với toàn bộ dependency.
- `tsc` đã không còn báo hai lỗi cú pháp TS1005 sau khi sửa, nhưng không thể kiểm tra kiểu đầy đủ khi các package React, Vite, Supabase, Recharts chưa được cài.
- Chưa kết nối tới project Supabase thật, chưa chạy schema/migration trên database, chưa kiểm thử RLS bằng các vai trò khác nhau và chưa triển khai Vercel.

## Chức năng còn thiếu hoặc mới ở mức khung

- Luồng tạo tài khoản học sinh từ giao diện chưa nối với Edge Function `create-account`.
- Chưa có màn hình chỉnh sửa hồ sơ, đổi tổ và gán tổ trưởng.
- Chưa có bộ lập lịch trực luân phiên tự động hoàn chỉnh.
- Theo dõi chuyên cần/điểm danh chưa được triển khai; phần thống kê hiện chủ yếu dựa trên nhiệm vụ trực và trạng thái xác nhận.
- Luồng trực bổ sung, miễn vi phạm và nhật ký kiểm toán chưa hoàn thiện.
- Push notification cần cấu hình Firebase, VAPID, secrets và luồng gửi phía máy chủ; nút xin quyền trình duyệt chưa đồng nghĩa push đã hoạt động.

Không dùng dữ liệu thật của lớp cho đến khi hoàn tất các mục kiểm thử bảo mật và triển khai nêu trên.
