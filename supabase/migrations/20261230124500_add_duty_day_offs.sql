-- Persist non-duty school days in the weekly planner.
CREATE TABLE IF NOT EXISTS public.duty_day_offs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  duty_date date NOT NULL,
  week_key date NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, duty_date)
);

ALTER TABLE public.duty_day_offs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "duty days off visible by team"
ON public.duty_day_offs
FOR SELECT TO authenticated
USING (public.is_class_leader() OR team_id = public.current_team());

CREATE POLICY "leaders manage duty days off"
ON public.duty_day_offs
FOR INSERT TO authenticated
WITH CHECK (
  public.is_class_leader()
  OR (public.current_role() = 'team_leader'::public.app_role AND team_id = public.current_team())
);

CREATE POLICY "leaders update duty days off"
ON public.duty_day_offs
FOR UPDATE TO authenticated
USING (
  public.is_class_leader()
  OR (public.current_role() = 'team_leader'::public.app_role AND team_id = public.current_team())
)
WITH CHECK (
  public.is_class_leader()
  OR (public.current_role() = 'team_leader'::public.app_role AND team_id = public.current_team())
);

CREATE POLICY "leaders delete duty days off"
ON public.duty_day_offs
FOR DELETE TO authenticated
USING (
  public.is_class_leader()
  OR (public.current_role() = 'team_leader'::public.app_role AND team_id = public.current_team())
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.duty_day_offs TO authenticated;
