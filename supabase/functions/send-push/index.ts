// Deploy with: supabase functions deploy send-push
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, FIREBASE_PROJECT_ID,
// FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY.
// JWT verification must remain enabled. Only teachers/class leaders may send.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { GoogleAuth } from "npm:google-auth-library@9.14.2";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const PROJECT_ID = Deno.env.get("FIREBASE_PROJECT_ID")!;

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const bearer = req.headers.get("Authorization");
  if (!bearer?.startsWith("Bearer ") || !URL || !ANON) {
    return Response.json({ error: "Bạn cần đăng nhập." }, { status: 401 });
  }

  const callerClient = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: bearer } },
  });
  const { data: auth, error: authError } = await callerClient.auth.getUser(bearer.slice(7));
  if (authError || !auth.user) return Response.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });

  const { data: profile, error: profileError } = await callerClient
    .from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
  if (profileError || !profile || !["teacher", "class_leader"].includes(profile.role)) {
    return Response.json({ error: "Chỉ giáo viên hoặc lớp trưởng được gửi thông báo." }, { status: 403 });
  }

  let payload: { tokens?: unknown; title?: unknown; body?: unknown; data?: unknown };
  try { payload = await req.json(); }
  catch { return Response.json({ error: "JSON không hợp lệ." }, { status: 400 }); }

  const tokens = payload.tokens;
  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!Array.isArray(tokens) || tokens.length < 1 || tokens.length > 500 ||
      !tokens.every((t) => typeof t === "string" && t.length > 0 && t.length < 4096) ||
      !title || title.length > 120 || !body || body.length > 1000) {
    return Response.json({ error: "Dữ liệu thông báo không hợp lệ." }, { status: 400 });
  }
  if (!PROJECT_ID) return Response.json({ error: "Thiếu FIREBASE_PROJECT_ID." }, { status: 500 });

  const authClient = new GoogleAuth({
    credentials: {
      client_email: Deno.env.get("FIREBASE_CLIENT_EMAIL"),
      private_key: Deno.env.get("FIREBASE_PRIVATE_KEY")?.replace(/\\n/g, "\n")
    },
    scopes: ["https://www.googleapis.com/auth/firebase.messaging"]
  });
  const client = await authClient.getClient();
  const access = await client.getAccessToken();
  const results = await Promise.all(tokens.map(async (token: string) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data: payload.data && typeof payload.data === "object" ? payload.data : {}
        }
      })
    });
    return { ok: response.ok, status: response.status };
  }));
  return Response.json({
    sent: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length
  });
});
