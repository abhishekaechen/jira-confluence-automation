BEGIN;

CREATE TABLE public.operations (
  operation_id text PRIMARY KEY,
  preview_id text NOT NULL UNIQUE,
  mock_owner_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'uncertain')),
  simulated_page_reference text,
  safe_error_category text
);

COMMIT;
