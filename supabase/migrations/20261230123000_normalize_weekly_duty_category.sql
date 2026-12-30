-- Normalize the duty catalog to one category while preserving existing duty rows.
-- Existing task records remain in place; only their category label is normalized.
-- The existing production schema uses this exact constraint name.
UPDATE public.duties
SET task_name = 'Trực nhật'
WHERE task_name IS DISTINCT FROM 'Trực nhật';

ALTER TABLE public.duties
  DROP CONSTRAINT duties_task_name_check;

ALTER TABLE public.duties
  ADD CONSTRAINT duties_task_name_check
  CHECK (task_name = 'Trực nhật');

-- Keep the assignment table unchanged: one row represents one team's
-- daily assignment inside the selected weekly plan. Team leaders can update
-- assignees only within their own team under the existing RLS + guard trigger.
