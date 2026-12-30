-- Avoid recursive RLS evaluation when checking makeup assignees.
-- SECURITY DEFINER allows this narrowly scoped lookup to bypass
-- RLS on makeup_duty_assignees.

CREATE OR REPLACE FUNCTION public.is_makeup_assignee(
  p_makeup_duty_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.makeup_duty_assignees a
    WHERE a.makeup_duty_id = p_makeup_duty_id
      AND a.student_id = (SELECT auth.uid())
  );
$$;

-- Ensure the helper is owned by the database administrator.
ALTER FUNCTION public.is_makeup_assignee(uuid)
OWNER TO postgres;
