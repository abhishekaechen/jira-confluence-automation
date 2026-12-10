BEGIN;

DO $$
DECLARE
  columns text[];
  prefix text := gen_random_uuid()::text;
  state text;
  invalid_row record;
  rejected boolean;
BEGIN
  SELECT array_agg(column_name::text ORDER BY column_name)
    INTO columns
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'operations';

  IF columns IS DISTINCT FROM ARRAY[
    'mock_owner_id', 'operation_id', 'preview_id', 'safe_error_category',
    'simulated_page_reference', 'status'
  ]::text[] THEN
    RAISE EXCEPTION 'Unexpected operation metadata columns: %', columns;
  END IF;

  FOREACH state IN ARRAY ARRAY['pending', 'succeeded', 'failed', 'uncertain']
  LOOP
    INSERT INTO public.operations (operation_id, preview_id, mock_owner_id, status)
    VALUES (prefix || state, prefix || '-preview-' || state, prefix || '-owner', state);
  END LOOP;

  UPDATE public.operations
     SET simulated_page_reference = 'synthetic-reference'
   WHERE operation_id = prefix || 'succeeded';
  UPDATE public.operations
     SET safe_error_category = 'synthetic-error'
   WHERE operation_id = prefix || 'failed';

  IF NOT EXISTS (
    SELECT 1 FROM public.operations
     WHERE operation_id = prefix || 'pending'
       AND simulated_page_reference IS NULL AND safe_error_category IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.operations
     WHERE operation_id = prefix || 'succeeded'
       AND simulated_page_reference = 'synthetic-reference'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.operations
     WHERE operation_id = prefix || 'failed'
       AND safe_error_category = 'synthetic-error'
  ) THEN
    RAISE EXCEPTION 'Optional operation metadata was not stored as expected';
  END IF;

  rejected := false;
  BEGIN
    INSERT INTO public.operations (operation_id, preview_id, mock_owner_id, status)
    VALUES (prefix || '-duplicate', prefix || '-preview-pending', prefix || '-owner', 'pending');
  EXCEPTION WHEN unique_violation THEN
    rejected := true;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'Duplicate preview ID was accepted';
  END IF;

  rejected := false;
  BEGIN
    INSERT INTO public.operations (operation_id, preview_id, mock_owner_id, status)
    VALUES (prefix || '-invalid', prefix || '-invalid-preview', prefix || '-owner', 'invalid');
  EXCEPTION WHEN check_violation THEN
    rejected := true;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'Invalid status was accepted';
  END IF;

  FOR invalid_row IN
    SELECT * FROM (VALUES
      (NULL::text, prefix || '-p1', prefix || '-owner', 'pending'),
      (prefix || '-o2', NULL::text, prefix || '-owner', 'pending'),
      (prefix || '-o3', prefix || '-p3', NULL::text, 'pending'),
      (prefix || '-o4', prefix || '-p4', prefix || '-owner', NULL::text)
    ) AS rows(operation_id, preview_id, mock_owner_id, status)
  LOOP
    rejected := false;
    BEGIN
      INSERT INTO public.operations (operation_id, preview_id, mock_owner_id, status)
      VALUES (invalid_row.operation_id, invalid_row.preview_id, invalid_row.mock_owner_id, invalid_row.status);
    EXCEPTION WHEN not_null_violation THEN
      rejected := true;
    END;
    IF NOT rejected THEN
      RAISE EXCEPTION 'Missing required operation metadata was accepted';
    END IF;
  END LOOP;
END
$$;

ROLLBACK;
