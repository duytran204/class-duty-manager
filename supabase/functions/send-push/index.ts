// Deploy with: supabase functions deploy send-push
// Secrets: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
// Call only from trusted server-side workflows; never expose service-account credentials.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { GoogleAuth } from "npm:google-auth-library@9.14.2";

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { tokens, title, body, data } = await req.json();
  if (!Array.isArray(tokens) || !title || !body) return new Response("Invalid payload", { status: 400 });
  const projectId = Deno.env.get("FIREBASE_PROJECT_ID")!;
  const auth = new GoogleAuth({
    credentials: {
      client_email: Deno.env.get("FIREBASE_CLIENT_EMAIL"),
      private_key: Deno.env.get("FIREBASE_PRIVATE_KEY")?.replace(/\\\\n/g, "\\n")
    },
    scopes: ["https://www.googleapis.com/auth/firebase.messaging"]
  });
  const client = await auth.getClient();
  const access = await client.getAccessToken();
  const results = await Promise.all(tokens.map(async (token: string) => {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: { token, notification: { title, body }, data: data || {} } })
    });
    return { ok: response.ok, status: response.status };
  }));
  return Response.json({ sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length });
});
