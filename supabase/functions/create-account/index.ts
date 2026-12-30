// Supabase Edge Function: create-account
// Deploy with JWT verification ENABLED.
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// Never expose the service-role key in frontend code or VITE_* variables.

import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers = {
  "Access-Control-Allow-Origin": Deno.env.get("SITE_URL") ?? "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const response = (status: number, data: Record<string, unknown>) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return response(405, { error: "Method not allowed" });
  if (!URL || !ANON || !SERVICE) return response(500, { error: "Thiếu Edge Function secrets." });

  const bearer = req.headers.get("Authorization");
  if (!bearer?.startsWith("Bearer ")) return response(401, { error: "Bạn cần đăng nhập." });

  const token = bearer.slice(7);
  const callerClient = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: bearer } },
  });
  const { data: auth, error: authError } = await callerClient.auth.getUser(token);
  if (authError || !auth.user) return response(401, { error: "Phiên đăng nhập không hợp lệ." });

  const { data: caller, error: roleError } = await callerClient
    .from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
  if (roleError || !caller || !["teacher", "class_leader"].includes(caller.role)) {
    return response(403, { error: "Chỉ giáo viên hoặc lớp trưởng được cấp tài khoản." });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return response(400, { error: "JSON không hợp lệ." }); }

  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const studentCode = typeof body.student_code === "string" ? body.student_code.trim() : "";
  const teamId = typeof body.team_id === "string" ? body.team_id : "";
  const role = body.role === "team_leader" ? "team_leader" : "member";
  const password = typeof body.password === "string" ? body.password : "";

  if (!fullName || fullName.length > 120) return response(400, { error: "Họ tên không hợp lệ." });
  if (!/^[a-zA-Z0-9._-]{2,40}$/.test(studentCode)) return response(400, { error: "Mã học sinh không hợp lệ." });
  if (!teamId) return response(400, { error: "Bạn cần chọn tổ." });
  if (password.length < 8 || password.length > 72) return response(400, { error: "Mật khẩu phải có 8–72 ký tự." });

  const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: team } = await admin.from("teams").select("id").eq("id", teamId).maybeSingle();
  if (!team) return response(400, { error: "Tổ không tồn tại." });

  const { data: duplicate } = await admin.from("profiles").select("id").eq("student_code", studentCode).maybeSingle();
  if (duplicate) return response(409, { error: "Mã học sinh đã tồn tại." });

  const email = `${studentCode.toLowerCase()}@lop.example.com`;
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { full_name: fullName, student_code: studentCode },
  });
  if (createError || !created.user) return response(400, { error: createError?.message ?? "Không tạo được tài khoản." });

  // The schema trigger creates profiles; attach team and selected student role.
  const { error: updateError } = await admin.from("profiles").update({
    full_name: fullName, student_code: studentCode, team_id: teamId, role,
  }).eq("id", created.user.id);

  if (updateError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return response(500, { error: "Không cập nhật được hồ sơ; tài khoản vừa tạo đã được hoàn tác." });
  }
  return response(201, { success: true, email, profile_id: created.user.id });
});
