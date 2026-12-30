# Class Duty Manager

Ứng dụng PWA quản lý trực nhật lớp học, giao diện responsive cho máy tính và điện thoại.

## Những gì có trong bộ mã nguồn

- Dashboard, biểu đồ, bảng xếp hạng 4 tổ.
- Danh sách học sinh, nhóm/tổ, vai trò.
- Lịch trực theo ngày/tuần; 5 loại nhiệm vụ; gán người thực hiện.
- Cập nhật trạng thái, tổ trưởng/lớp trưởng xác nhận.
- Báo cáo vi phạm: chỉ số lần đã xác nhận và không được miễn; cảnh báo khi > 3 lần/tuần.
- Yêu cầu trực nhật bổ sung.
- Trang lịch sử thông báo; các công tắc tùy chọn thông báo hiện chưa lưu cấu hình người dùng.
- Supabase Auth/Postgres và chính sách RLS khởi tạo.
- PWA manifest, service worker FCM và Edge Function gửi push mẫu.

**Trạng thái bàn giao:** Đây là bộ mã nguồn triển khai được, không phải website đã được đưa lên Internet. Chế độ xem thử dùng dữ liệu tạm trong bộ nhớ; dữ liệu chỉ lưu lâu dài sau khi kết nối Supabase. Push thật cần cấu hình Firebase và triển khai hàm server có kiểm tra vai trò; chưa có luồng đăng ký FCM token ở giao diện. Cần hoàn tất các bước dưới đây trước khi dùng chính thức.

## 1. Yêu cầu

- Node.js 20+
- Tài khoản Supabase
- (Tuỳ chọn để bật push) Tài khoản Firebase / Firebase Cloud Messaging
- Hosting hỗ trợ HTTPS (Vercel, Netlify hoặc Cloudflare Pages)

## 2. Cài đặt

```bash
npm install
cp .env.example .env
npm run dev
```

Mở địa chỉ Vite hiển thị trong terminal. Khi chưa điền biến Supabase, ứng dụng mở trang thông tin chế độ xem thử.

## 3. Kết nối cơ sở dữ liệu và đăng nhập

1. Tạo project tại https://supabase.com.
2. Mở SQL Editor, chạy toàn bộ `supabase/schema.sql` một lần trên project mới.
3. Chạy tiếp `supabase/migrations/20261229_security_and_makeup.sql` để bổ sung trực bù và thay các chính sách RLS cũ bằng chính sách giới hạn theo vai trò/tổ.
4. Vào Project Settings → API, sao chép Project URL và anon/public key.
5. Điền vào `.env`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Khởi động lại `npm run dev`.
7. Trong Supabase Authentication → Users, tạo tài khoản Auth cho giáo viên/lớp trưởng.
8. Trigger tự tạo hồ sơ cơ bản trong `profiles`. Cấp quyền quản trị cho giáo viên bằng SQL Editor (thay email mẫu):
```sql
update public.profiles set role='teacher'
where id=(select id from auth.users where email='teacher@example.com');
```
Tài khoản học sinh/tổ trưởng nên được tạo qua Edge Function `create-account` để có Auth user và hồ sơ đồng bộ.
9. Gán `leader_id` cho từng tổ trong bảng `teams` nếu cần.
10. Không cho người dùng tự nâng quyền qua giao diện. Vai trò `teacher` và `class_leader` đều có quyền quản trị.

### Tạo tài khoản học sinh

Deploy Edge Function `create-account` và đặt secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` trong Supabase Functions. Giữ JWT verification bật. Giao diện thêm học sinh sẽ gọi function này; mật khẩu tối thiểu 8 ký tự. Không đưa service-role key vào `.env` frontend.

Triển khai function:
```bash
supabase functions deploy create-account
```

## 4. Push notification (FCM)

1. Tạo Firebase project và thêm Web App.
2. Bật Cloud Messaging, tạo Web Push certificate key (VAPID).
3. Điền các biến Firebase trong `.env`.
4. Thay cấu hình `YOUR_...` trong `public/firebase-messaging-sw.js`.
5. Cài Firebase SDK nếu tích hợp lấy token trong client (`npm install firebase`), gọi `getToken(messaging,{vapidKey,serviceWorkerRegistration})`, rồi lưu token vào `push_tokens`.
6. Tạo Service Account có quyền gửi Firebase Cloud Messaging. Không đưa private key vào frontend.
7. Đặt secrets cho Supabase Edge Function:
```bash
supabase secrets set FIREBASE_PROJECT_ID=... FIREBASE_CLIENT_EMAIL=... FIREBASE_PRIVATE_KEY="..."
supabase functions deploy send-push
```
8. Gọi Edge Function từ workflow phía máy chủ sau khi tạo sự kiện. Trước khi gửi, đọc `notification_preferences` để tôn trọng cài đặt; khử trùng lặp theo event/user/category trong một bảng log sự kiện (nên bổ sung trước production).

**Lưu ý iPhone:** Web Push được hỗ trợ trên iOS/iPadOS 16.4+ đối với web app đã thêm vào Màn hình chính. Quyền thông báo phải được yêu cầu sau thao tác trực tiếp của người dùng. Trình duyệt/hệ điều hành có thể giới hạn thời điểm hiển thị.

## 5. Tạo repository GitHub mới tên `class-duty-manager`

Giải nén thư mục dự án, mở Termux tại thư mục `class-duty-manager`, sau đó chạy:

```bash
git init
git branch -M main
git add .
git commit -m "Initial Class Duty Manager project"
git remote add origin https://github.com/duytran204/class-duty-manager.git
git push -u origin main
```

Nếu đã có remote cũ, thay `git remote add origin ...` bằng:

```bash
git remote set-url origin https://github.com/duytran204/class-duty-manager.git
```

Nếu GitHub trả về `403`, kiểm tra repository thuộc tài khoản đang đăng nhập và Personal Access Token có quyền **Contents: Read and write** đối với đúng repository. Khi nhập Password trong Git, dùng PAT; không dùng mật khẩu tài khoản GitHub. Không đưa PAT vào file dự án.

## 6. Triển khai Vercel

```bash
npm run build
```
Đưa thư mục `dist` lên Vercel/Netlify/Cloudflare Pages; đặt các biến `VITE_*` trong phần Environment Variables của hosting. Bắt buộc dùng HTTPS cho PWA và push.

## 7. Phân quyền

- `class_leader`: quản lý lớp và lịch trực.
- `team_leader`: xem dữ liệu trong tổ mình, tạo nhiệm vụ trong tổ và cập nhật tiến độ; không được xác nhận vi phạm hoặc xóa nhiệm vụ.
- `member`: chỉ xem nhiệm vụ được giao và cập nhật tiến độ của nhiệm vụ đó.
- `teacher`: quyền quản trị lớp, tương đương `class_leader`.

RLS trong `schema.sql` là lớp bảo vệ dữ liệu ở database. Trước khi sử dụng thật, cần kiểm thử ma trận quyền bằng các tài khoản ở từng vai trò. Không chia sẻ service-role key cho trình duyệt.

## 8. Giới hạn cần hoàn thiện trước production

Bản bàn giao này có khung frontend và schema backend. Các bước tích hợp cần làm tiếp trước khi dùng chính thức: luồng mời/tạo tài khoản quản trị, form chỉnh sửa hồ sơ và tổ trưởng, upload ảnh minh chứng lên Supabase Storage (kèm policy), form miễn vi phạm/lý do chính đáng và audit log, lịch trực bổ sung có ngày và trạng thái kết quả, truy vấn thống kê theo kỳ, đồng bộ cài đặt thông báo vào database, lấy FCM token và lịch gửi push định kỳ. Các thao tác cần có kiểm thử RLS và kiểm thử thiết bị thật trước khi mở cho cả lớp.
