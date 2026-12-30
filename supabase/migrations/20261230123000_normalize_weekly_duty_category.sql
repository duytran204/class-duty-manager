-- Normalize the duty catalog to one category while preserving existing duty rows.
-- Existing task records remain in place; only their category label is normalized.
DO $$
DECLARE
  constraint_row record;
BEGIN
  FOR constraint_row IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.duties'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%task_name%'
  LOOP
    EXECUTE format('ALTER TABLE public.duties DROP CONSTRAINT %I', constraint_row.conname);
  END LOOP;
END;
$$;

UPDATE public.duties
SET task_name = 'Trực nhật'
WHERE task_name IS DISTINCT FROM 'Trực nhật';

ALTER TABLE public.duties
  ADD CONSTRAINT duties_task_name_check
  CHECK (task_name = 'Trực nhật');

-- Keep the assignment table unchanged: one row represents one team's
-- daily assignment inside the selected weekly plan. Team leaders can update
-- assignees only within their own team under the existing RLS + guard trigger.
