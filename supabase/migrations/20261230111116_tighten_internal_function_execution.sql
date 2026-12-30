-- Revoke public execution from internal security-definer functions.
-- Only authenticated users may execute RLS helper functions.

REVOKE EXECUTE ON FUNCTION public.current_role()
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.current_team()
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.is_class_leader()
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.is_teacher()
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.is_makeup_assignee(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_role()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_team()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_class_leader()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_teacher()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_makeup_assignee(uuid)
TO authenticated;

-- Trigger functions must not be directly executable by API roles.
REVOKE EXECUTE ON FUNCTION public.guard_duty_changes()
FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.guard_makeup_duty_changes()
FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.handle_new_user()
FROM PUBLIC, anon, authenticated;
