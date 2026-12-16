-- Cuotas diarias para la Edge Function de búsqueda visual.
-- Los límites se reciben desde la función y deben aprobarse/configurarse por entorno.
-- No almacenar direcciones IP: solo UUID validado por Supabase Auth.
BEGIN;

CREATE TABLE public.mc_busqueda_visual_cuotas (
    quota_date date NOT NULL,
    scope text NOT NULL,
    user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
    request_count integer NOT NULL DEFAULT 0,
    CONSTRAINT mc_busqueda_visual_cuotas_scope_check
        CHECK (
            (scope = 'global' AND user_id IS NULL)
            OR (scope = 'user' AND user_id IS NOT NULL)
        ),
    CONSTRAINT mc_busqueda_visual_cuotas_count_check
        CHECK (request_count >= 0)
);

CREATE UNIQUE INDEX mc_busqueda_visual_cuotas_global_uidx
    ON public.mc_busqueda_visual_cuotas (quota_date)
    WHERE scope = 'global';

CREATE UNIQUE INDEX mc_busqueda_visual_cuotas_user_uidx
    ON public.mc_busqueda_visual_cuotas (quota_date, user_id)
    WHERE scope = 'user';

ALTER TABLE public.mc_busqueda_visual_cuotas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mc_busqueda_visual_cuotas FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mc_reservar_cuota_busqueda_visual(
    p_user_id uuid,
    p_user_daily_limit integer,
    p_global_daily_limit integer
)
RETURNS TABLE (allowed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_today date;
    v_global_count integer;
    v_user_count integer;
BEGIN
    IF p_user_id IS NULL
       OR p_user_daily_limit IS NULL
       OR p_global_daily_limit IS NULL
       OR p_user_daily_limit < 1
       OR p_global_daily_limit < 1
       OR p_user_daily_limit > 2147483647
       OR p_global_daily_limit > 2147483647 THEN
        RAISE EXCEPTION 'Invalid visual search quota parameters'
            USING ERRCODE = '22023';
    END IF;

    LOOP
        v_today := (clock_timestamp() AT TIME ZONE 'UTC')::date;

        INSERT INTO public.mc_busqueda_visual_cuotas (
            quota_date, scope, user_id, request_count
        )
        VALUES (v_today, 'global', NULL, 0)
        ON CONFLICT (quota_date) WHERE scope = 'global'
        DO NOTHING;

        SELECT quota.request_count
        INTO v_global_count
        FROM public.mc_busqueda_visual_cuotas AS quota
        WHERE quota.quota_date = v_today
          AND quota.scope = 'global'
        FOR UPDATE;

        INSERT INTO public.mc_busqueda_visual_cuotas (
            quota_date, scope, user_id, request_count
        )
        VALUES (v_today, 'user', p_user_id, 0)
        ON CONFLICT (quota_date, user_id) WHERE scope = 'user'
        DO NOTHING;

        SELECT quota.request_count
        INTO v_user_count
        FROM public.mc_busqueda_visual_cuotas AS quota
        WHERE quota.quota_date = v_today
          AND quota.scope = 'user'
          AND quota.user_id = p_user_id
        FOR UPDATE;

        EXIT WHEN v_today = (clock_timestamp() AT TIME ZONE 'UTC')::date;
    END LOOP;

    IF v_global_count >= p_global_daily_limit
       OR v_user_count >= p_user_daily_limit THEN
        RETURN QUERY SELECT false;
        RETURN;
    END IF;

    UPDATE public.mc_busqueda_visual_cuotas AS quota
    SET request_count = quota.request_count + 1
    WHERE quota.quota_date = v_today
      AND quota.scope = 'global';

    UPDATE public.mc_busqueda_visual_cuotas AS quota
    SET request_count = quota.request_count + 1
    WHERE quota.quota_date = v_today
      AND quota.scope = 'user'
      AND quota.user_id = p_user_id;

    RETURN QUERY SELECT true;
END;
$$;

REVOKE ALL ON FUNCTION public.mc_reservar_cuota_busqueda_visual(uuid, integer, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mc_reservar_cuota_busqueda_visual(uuid, integer, integer)
    TO service_role;

COMMIT;

-- Revisión de rollback: aplicar solo con aprobación explícita.
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.mc_reservar_cuota_busqueda_visual(uuid, integer, integer);
-- DROP TABLE IF EXISTS public.mc_busqueda_visual_cuotas;
-- COMMIT;
