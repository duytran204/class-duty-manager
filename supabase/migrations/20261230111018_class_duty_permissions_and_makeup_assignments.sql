-- Reconstructed migration:
-- Makeup duty assignments, role-based policies and protected updates.
-- This is based on the verified live database state.

-- 1. Extend makeup duties.
ALTER TABLE public.makeup_duties
  ADD COLUMN IF NOT EXISTS requested_for_week date,
  ADD COLUMN IF NOT EXISTS assigned_date date,
  ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS overdue boolean NOT NULL DEFAULT false;

-- 2. Store the students assigned to each makeup duty.
CREATE TABLE IF NOT EXISTS public.makeup_duty_assignees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  makeup_duty_id uuid NOT NULL
    REFERENCES public.makeup_duties(id) ON DELETE CASCADE,
  student_id uuid NOT NULL
    REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (makeup_duty_id, student_id)
);

CREATE INDEX IF NOT EXISTS makeup_duty_assignees_student_idx
  ON public.makeup_duty_assignees(student_id);

ALTER TABLE public.makeup_duty_assignees ENABLE ROW LEVEL SECURITY;

-- 3. Helper used by makeup-duty policies.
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

ALTER FUNCTION public.is_makeup_assignee(uuid) OWNER TO postgres;

-- 4. Duties: members can read all duties in their own team.
DROP POLICY IF EXISTS "duties visible by scope" ON public.duties;

CREATE POLICY "duties visible by scope"
ON public.duties
FOR SELECT TO authenticated
USING (
  public.is_class_leader()
  OR (
    public.current_role() = 'team_leader'::public.app_role
    AND team_id = public.current_team()
  )
  OR (
    public.current_role() = 'member'::public.app_role
    AND team_id = public.current_team()
  )
);

-- 5. Makeup-duty policies.
DROP POLICY IF EXISTS "makeup visible by team" ON public.makeup_duties;
DROP POLICY IF EXISTS "class administrators manage makeup" ON public.makeup_duties;
DROP POLICY IF EXISTS "makeup duties visible by team" ON public.makeup_duties;
DROP POLICY IF EXISTS "class and team leaders create makeup duties" ON public.makeup_duties;
DROP POLICY IF EXISTS "authorized users update makeup duties" ON public.makeup_duties;
DROP POLICY IF EXISTS "class and team leaders delete makeup duties" ON public.makeup_duties;

CREATE POLICY "makeup duties visible by team"
ON public.makeup_duties
FOR SELECT TO authenticated
USING (
  public.is_class_leader()
  OR team_id = public.current_team()
);

CREATE POLICY "class and team leaders create makeup duties"
ON public.makeup_duties
FOR INSERT TO authenticated
WITH CHECK (
  public.is_class_leader()
  OR (
    public.current_role() = 'team_leader'::public.app_role
    AND team_id = public.current_team()
  )
);

CREATE POLICY "authorized users update makeup duties"
ON public.makeup_duties
FOR UPDATE TO authenticated
USING (
  public.is_class_leader()
  OR (
    public.current_role() = 'team_leader'::public.app_role
    AND team_id = public.current_team()
  )
  OR (
    public.current_role() = 'member'::public.app_role
    AND team_id = public.current_team()
    AND public.is_makeup_assignee(id)
  )
)
WITH CHECK (
  public.is_class_leader()
  OR (
    public.current_role() = 'team_leader'::public.app_role
    AND team_id = public.current_team()
  )
  OR (
    public.current_role() = 'member'::public.app_role
    AND team_id = public.current_team()
    AND public.is_makeup_assignee(id)
  )
);

CREATE POLICY "class and team leaders delete makeup duties"
ON public.makeup_duties
FOR DELETE TO authenticated
USING (
  public.is_class_leader()
  OR (
    public.current_role() = 'team_leader'::public.app_role
    AND team_id = public.current_team()
  )
);

-- 6. Assignee visibility and management.
CREATE POLICY "makeup assignees visible by team"
ON public.makeup_duty_assignees
FOR SELECT TO authenticated
USING (
  public.is_class_leader()
  OR EXISTS (
    SELECT 1
    FROM public.makeup_duties m
    WHERE m.id = makeup_duty_assignees.makeup_duty_id
      AND m.team_id = public.current_team()
  )
);

CREATE POLICY "team leaders manage own makeup assignees"
ON public.makeup_duty_assignees
FOR ALL TO authenticated
USING (
  public.is_class_leader()
  OR EXISTS (
    SELECT 1
    FROM public.makeup_duties m
    WHERE m.id = makeup_duty_assignees.makeup_duty_id
      AND m.team_id = public.current_team()
      AND public.current_role() = 'team_leader'::public.app_role
  )
)
WITH CHECK (
  public.is_class_leader()
  OR EXISTS (
    SELECT 1
    FROM public.makeup_duties m
    JOIN public.profiles p
      ON p.id = makeup_duty_assignees.student_id
    WHERE m.id = makeup_duty_assignees.makeup_duty_id
      AND m.team_id = public.current_team()
      AND p.team_id = m.team_id
      AND public.current_role() = 'team_leader'::public.app_role
  )
);

-- 7. Protect duty updates.
CREATE OR REPLACE FUNCTION public.guard_duty_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  assignee_team uuid;
  actor_role public.app_role;
BEGIN
  IF TG_OP = 'INSERT' AND NOT public.is_class_leader() THEN
    NEW.created_by := auth.uid();
    NEW.confirmed := false;
    NEW.excused := false;
    NEW.status := 'todo'::public.duty_status;
  END IF;

  IF NEW.assignee_id IS NOT NULL THEN
    SELECT p.team_id
    INTO assignee_team
    FROM public.profiles p
    WHERE p.id = NEW.assignee_id;

    IF assignee_team IS DISTINCT FROM NEW.team_id THEN
      RAISE EXCEPTION 'Người được phân công phải thuộc đúng tổ của nhiệm vụ.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NOT public.is_class_leader() THEN
    actor_role := public.current_role();

    IF actor_role = 'team_leader'::public.app_role THEN
      IF OLD.team_id = public.current_team()
        AND NEW.team_id = OLD.team_id
        AND NEW.id = OLD.id
        AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
        AND NEW.created_at = OLD.created_at THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Tổ trưởng chỉ được quản lý nhiệm vụ trong tổ của mình.';
      END IF;

    ELSIF actor_role = 'member'::public.app_role THEN
      IF OLD.team_id = public.current_team()
        AND OLD.assignee_id = auth.uid()
        AND NEW.team_id = OLD.team_id
        AND NEW.id = OLD.id
        AND NEW.duty_date = OLD.duty_date
        AND NEW.week_key = OLD.week_key
        AND NEW.task_name = OLD.task_name
        AND NEW.assignee_id IS NOT DISTINCT FROM OLD.assignee_id
        AND NEW.confirmed = OLD.confirmed
        AND NEW.excused = OLD.excused
        AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
        AND NEW.created_at = OLD.created_at THEN
        NULL;
      ELSE
        RAISE EXCEPTION 'Thành viên chỉ được cập nhật tiến độ nhiệm vụ được giao cho mình.';
      END IF;

    ELSE
      RAISE EXCEPTION 'Bạn không có quyền cập nhật nhiệm vụ.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

-- 8. Protect makeup-duty updates.
CREATE OR REPLACE FUNCTION public.guard_makeup_duty_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  actor_role public.app_role;
BEGIN
  actor_role := public.current_role();

  IF TG_OP = 'INSERT' THEN
    IF NOT public.is_class_leader() THEN
      IF actor_role <> 'team_leader'::public.app_role
        OR NEW.team_id IS DISTINCT FROM public.current_team() THEN
        RAISE EXCEPTION 'Chỉ giáo viên hoặc tổ trưởng đúng tổ mới được tạo trực nhật bù.';
      END IF;

      NEW.created_by := auth.uid();
      NEW.assigned_by := COALESCE(NEW.assigned_by, auth.uid());
      NEW.confirmed_by := NULL;
      NEW.confirmed_at := NULL;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NOT public.is_class_leader() THEN
    IF actor_role = 'team_leader'::public.app_role THEN
      IF OLD.team_id = public.current_team()
        AND NEW.team_id = OLD.team_id
        AND NEW.id = OLD.id
        AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
        AND NEW.created_at = OLD.created_at
        AND NEW.confirmed_by IS NOT DISTINCT FROM OLD.confirmed_by
        AND NEW.confirmed_at IS NOT DISTINCT FROM OLD.confirmed_at THEN
        RETURN NEW;
      END IF;

      RAISE EXCEPTION 'Tổ trưởng chỉ được quản lý trực nhật bù trong tổ mình và không được tự xác nhận.';

    ELSIF actor_role = 'member'::public.app_role THEN
      IF OLD.team_id = public.current_team()
        AND public.is_makeup_assignee(OLD.id)
        AND NEW.team_id = OLD.team_id
        AND NEW.id = OLD.id
        AND NEW.scheduled_date IS NOT DISTINCT FROM OLD.scheduled_date
        AND NEW.reason IS NOT DISTINCT FROM OLD.reason
        AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
        AND NEW.created_at = OLD.created_at
        AND NEW.requested_for_week IS NOT DISTINCT FROM OLD.requested_for_week
        AND NEW.assigned_date IS NOT DISTINCT FROM OLD.assigned_date
        AND NEW.assigned_by IS NOT DISTINCT FROM OLD.assigned_by
        AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at
        AND NEW.confirmed_by IS NOT DISTINCT FROM OLD.confirmed_by
        AND NEW.confirmed_at IS NOT DISTINCT FROM OLD.confirmed_at
        AND NEW.overdue = OLD.overdue THEN
        RETURN NEW;
      END IF;

      RAISE EXCEPTION 'Thành viên chỉ được cập nhật trạng thái và ghi chú của lượt trực bù được giao.';
    END IF;

    RAISE EXCEPTION 'Bạn không có quyền cập nhật trực nhật bù.';
  END IF;

  RETURN NEW;
END;
$$;

-- Keep existing trigger names and replace their function definitions.
DROP TRIGGER IF EXISTS duties_guard_changes ON public.duties;
CREATE TRIGGER duties_guard_changes
BEFORE INSERT OR UPDATE ON public.duties
FOR EACH ROW EXECUTE FUNCTION public.guard_duty_changes();

DROP TRIGGER IF EXISTS makeup_duties_guard_changes ON public.makeup_duties;
CREATE TRIGGER makeup_duties_guard_changes
BEFORE INSERT OR UPDATE ON public.makeup_duties
FOR EACH ROW EXECUTE FUNCTION public.guard_makeup_duty_changes();

-- 9. Weekly violation summary.
CREATE OR REPLACE VIEW public.weekly_team_violations
WITH (security_invoker = true)
AS
SELECT
  team_id,
  week_key,
  count(*) FILTER (
    WHERE confirmed = true
      AND excused = false
      AND status <> 'done'::public.duty_status
  ) AS incomplete_confirmed_duties,
  count(*) AS total_duties
FROM public.duties
GROUP BY team_id, week_key;

-- 10. Required browser table privileges.
GRANT SELECT, INSERT, UPDATE, DELETE
ON public.makeup_duty_assignees TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.makeup_duties TO authenticated;

GRANT SELECT ON public.weekly_team_violations TO authenticated;
