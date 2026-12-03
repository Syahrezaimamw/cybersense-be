BEGIN;

DO $$
BEGIN
  IF to_regclass('public.url_checks') IS NULL
     OR to_regclass('public.url_check_results') IS NULL
     OR to_regclass('public.security_apis') IS NULL THEN
    RAISE EXCEPTION 'Expected URL-check tables are missing from the public schema; migration stopped.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('url_checks', 'id'),
      ('url_checks', 'user_id'),
      ('url_checks', 'url'),
      ('url_checks', 'normalized_url'),
      ('url_checks', 'status'),
      ('url_checks', 'risk_level'),
      ('url_checks', 'risk_score'),
      ('url_checks', 'checked_at'),
      ('url_checks', 'created_at'),
      ('url_checks', 'updated_at'),
      ('url_check_results', 'id'),
      ('url_check_results', 'url_check_id'),
      ('url_check_results', 'api_id'),
      ('url_check_results', 'in_database'),
      ('url_check_results', 'detected'),
      ('url_check_results', 'verified'),
      ('url_check_results', 'valid'),
      ('url_check_results', 'phish_id'),
      ('url_check_results', 'detail_url'),
      ('url_check_results', 'raw_response'),
      ('url_check_results', 'checked_at'),
      ('url_check_results', 'created_at'),
      ('security_apis', 'id'),
      ('security_apis', 'name'),
      ('security_apis', 'provider'),
      ('security_apis', 'endpoint'),
      ('security_apis', 'is_active'),
      ('security_apis', 'updated_at')
    ) AS expected(table_name, column_name)
    WHERE NOT EXISTS (
      SELECT 1
      FROM information_schema.columns actual
      WHERE actual.table_schema = 'public'
        AND actual.table_name = expected.table_name
        AND actual.column_name = expected.column_name
    )
  ) THEN
    RAISE EXCEPTION 'URL-check table columns do not match the reviewed Supabase schema; migration stopped.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.url_checks'::regclass
      AND contype = 'f'
      AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (user_id) REFERENCES users(id)%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.url_check_results'::regclass
      AND contype = 'f'
      AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (url_check_id) REFERENCES url_checks(id)%'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.url_check_results'::regclass
      AND contype = 'f'
      AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (api_id) REFERENCES security_apis(id)%'
  ) THEN
    RAISE EXCEPTION 'URL-check foreign keys do not match the reviewed Supabase schema; migration stopped.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.security_apis'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (name)'
  ) THEN
    RAISE EXCEPTION 'security_apis.name must be unique before seeding PhishTank; migration stopped.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.url_check_results
    GROUP BY url_check_id, api_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate URL-check/provider results exist; unique index was not created.';
  END IF;
END;
$$;

ALTER TABLE public.url_checks
  ALTER COLUMN status SET DEFAULT 'PENDING';

ALTER TABLE public.url_check_results
  ADD COLUMN IF NOT EXISTS provider_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS threat_type TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS response_time_ms INTEGER;

ALTER TABLE public.url_check_results
  ALTER COLUMN in_database DROP NOT NULL,
  ALTER COLUMN detected DROP NOT NULL,
  ALTER COLUMN verified DROP NOT NULL,
  ALTER COLUMN valid DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS url_check_results_check_api_unique_idx
  ON public.url_check_results (url_check_id, api_id);

CREATE INDEX IF NOT EXISTS url_checks_user_created_at_idx
  ON public.url_checks (user_id, created_at DESC);

INSERT INTO public.security_apis AS current_provider (name, provider, endpoint, is_active)
VALUES (
  'PhishTank',
  'PhishTank',
  'https://checkurl.phishtank.com/checkurl/',
  TRUE
)
ON CONFLICT (name) DO UPDATE
SET provider = EXCLUDED.provider,
    endpoint = CASE
      WHEN current_provider.endpoint = 'http://checkurl.phishtank.com/checkurl/'
        THEN EXCLUDED.endpoint
      ELSE current_provider.endpoint
    END,
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;

COMMIT;
