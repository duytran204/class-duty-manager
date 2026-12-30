# Bắt đầu website quản lý trực nhật

## Thành phần
- `src/`: giao diện React + TypeScript.
- `supabase/schema.sql`: schema ban đầu.
- `supabase/migrations/20261229_security_and_makeup.sql`: migration bổ sung không xóa dữ liệu.
- `supabase/functions/create-account/index.ts`: tạo tài khoản học sinh.
- `supabase/functions/send-push/index.ts`: mẫu FCM, tùy chọn, chưa nên deploy.
- `public/`: PWA, icon, service worker.
- `.env.example`: biến môi trường mẫu.

## Các bước khởi động
1. Tạo project Supabase.
2. Chạy `supabase/schema.sql` một lần trong SQL Editor.
3. Chạy migration `supabase/migrations/20261229_security_and_makeup.sql` sau schema để áp dụng chính sách RLS đã siết quyền và các cột trực bù.
4. Tạo user giáo viên trong Supabase Authentication → Users.
5. Trong SQL Editor, cấp vai trò quản trị cho tài khoản giáo viên vừa tạo (thay email mẫu bằng email Auth thực tế):
```sql
update public.profiles
set role = 'teacher'
where id = (select id from auth.users where email = 'teacher@example.com');
```
Giáo viên và lớp trưởng là hai vai trò quản trị. Không tự cấp vai trò này cho học sinh.
6. Tạo các tổ trong bảng `teams`.
7. Cài Node.js 20+, chạy `npm install`, sao chép `.env.example` thành `.env`, điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`, rồi chạy `npm run dev`.
8. Đưa source lên GitHub, kết nối Vercel; Build command `npm run build`, Output `dist`.

## Cấp tài khoản học sinh
Deploy Edge Function `create-account`, giữ JWT verification bật, đặt secrets:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Frontend gọi:
```ts
const { data, error } = await supabase.functions.invoke("create-account", {
  body: {
    full_name: "Nguyễn Văn A",
    student_code: "11A101",
    team_id: "UUID_CUA_TO",
    role: "member", // hoặc "team_leader"
    password: "MAT_KHAU_TAM"
  }
});
if (error) throw error;
```
Email đăng nhập được tạo theo dạng `mã-học-sinh@lop.example.com`.

## Bảo mật
Chỉ dùng anon/publishable key ở frontend. Tuyệt đối không đưa `SUPABASE_SERVICE_ROLE_KEY` vào frontend, biến `VITE_*`, hoặc GitHub. Không chia sẻ file `.env`.

## Phần chưa hoàn thiện
Bộ mã nguồn gốc có giao diện và một số luồng trực nhật cơ bản, nhưng chưa hoàn tất mọi yêu cầu trước đó:
- Form thêm học sinh đã gọi Edge Function `create-account`; cần deploy function và cấu hình secrets trước khi sử dụng.
- Chưa có giao diện chọn 1–2 học sinh cho mỗi tổ/ngày theo đúng quy tắc.
- Quy trình trực bù chưa hoàn chỉnh từ yêu cầu của giáo viên đến tổ trưởng chọn người/ngày, học sinh báo hoàn thành và giáo viên duyệt.
- Chưa có thống kê đầy đủ lịch sử trực thường/trực bù và thuật toán gợi ý công bằng.
- Chưa kiểm thử RLS thực tế trên project Supabase; cần kiểm tra bằng tài khoản giáo viên, tổ trưởng và học sinh trước khi dùng thật.

Không chạy một schema từ phiên bản cũ khác có bảng `students/groups`: bộ source này dùng `teams`, `profiles`, `duties`, `makeup_duties`.
