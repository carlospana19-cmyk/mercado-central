begin;
create temp table anuncios(id bigint primary key, user_id uuid, featured_plan text, selected_plan text, plan_priority smallint, featured_until timestamptz, fecha_eliminacion timestamptz, plan text, activo boolean);
create temp table conversaciones(anuncio_id bigint);
create temp table plan_tokens(id uuid default gen_random_uuid(), codigo text, usado boolean default false, activo boolean default true, expira_en timestamptz, usado_por uuid, usado_en timestamptz, plan_tipo text default 'destacado', dias int, duracion_dias int);
create temp table cortesias_aplicadas(id uuid,user_id uuid,anuncio_id bigint,plan_tipo text,fecha_inicio timestamptz,fecha_fin timestamptz,token_usado uuid,metodo text,activo boolean,notas text);
CREATE OR REPLACE FUNCTION pg_temp.canjear_token_anuncio(p_codigo text, p_anuncio_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := '11111111-1111-4111-8111-111111111111'::uuid;
  v_tok record;
  v_anuncio record;
  v_plan text;
  v_prio smallint;
  v_dias int;
  v_hasta timestamptz;
  v_consumido uuid;
  v_prio_actual smallint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'motivo', 'sin_sesion');
  end if;

  if p_codigo is null or length(trim(p_codigo)) = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'token_invalido');
  end if;

  select * into v_tok from pg_temp.plan_tokens
   where codigo = upper(trim(p_codigo))
   limit 1;

  if not found or v_tok.usado or not coalesce(v_tok.activo, false) then
    return jsonb_build_object('ok', false, 'motivo', 'token_invalido');
  end if;

  if v_tok.expira_en is not null and v_tok.expira_en < now() then
    return jsonb_build_object('ok', false, 'motivo', 'token_expirado',
                              'fecha', to_char(v_tok.expira_en, 'DD/MM/YYYY'));
  end if;

  if v_tok.usado_por is not null and v_tok.usado_por <> v_uid then
    return jsonb_build_object('ok', false, 'motivo', 'token_ajeno');
  end if;

  select * into v_anuncio from pg_temp.anuncios where id = p_anuncio_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'anuncio_ajeno');
  end if;

  if v_anuncio.user_id is distinct from v_uid and not public.fn_es_admin() then
    return jsonb_build_object('ok', false, 'motivo', 'anuncio_ajeno');
  end if;

  -- 'top' es un tipo de token legado equivalente a 'destacado'
  v_plan := case lower(coalesce(v_tok.plan_tipo, ''))
              when 'top' then 'destacado'
              else public.fn_plan_valido(v_tok.plan_tipo)
            end;

  if v_plan = 'free' then
    return jsonb_build_object('ok', false, 'motivo', 'plan_desconocido',
                              'plan_tipo', v_tok.plan_tipo);
  end if;

  v_prio := case v_plan
              when 'destacado' then 3
              when 'premium'   then 2
              when 'basico'    then 1
              else 0 end::smallint;

  v_prio_actual := coalesce(v_anuncio.plan_priority, 0)::smallint;
  if v_prio_actual > v_prio then
    return jsonb_build_object('ok', false, 'motivo', 'plan_no_aplicable');
  end if;

  update pg_temp.plan_tokens
     set usado = true, usado_por = v_uid, usado_en = now()
   where id = v_tok.id and usado = false and coalesce(activo, false) = true
  returning id into v_consumido;

  if v_consumido is null then
    return jsonb_build_object('ok', false, 'motivo', 'token_invalido');
  end if;

  v_dias := coalesce(nullif(v_tok.dias, 0), nullif(v_tok.duracion_dias, 0), 30);
  v_hasta := greatest(now(), coalesce(v_anuncio.featured_until, now()))
             + make_interval(days => v_dias);

  perform set_config('mc.bypass_blindaje', '1', true);
  update pg_temp.anuncios
     set featured_plan  = v_plan,
         selected_plan  = v_plan,
         plan_priority  = v_prio,
         featured_until = v_hasta,
         fecha_eliminacion = v_hasta + interval '30 days'
   where id = p_anuncio_id;
  perform set_config('mc.bypass_blindaje', '0', true);

  insert into pg_temp.cortesias_aplicadas
    (id, user_id, anuncio_id, plan_tipo, fecha_inicio, fecha_fin,
     token_usado, metodo, activo, notas)
  values
    (gen_random_uuid(), v_uid, p_anuncio_id, v_plan, now(), v_hasta,
     v_tok.id, 'token', true, 'canje via RPC canjear_token_anuncio');

  return jsonb_build_object(
    'ok', true, 'motivo', 'ok', 'plan', v_plan,
    'dias', v_dias, 'featured_hasta', v_hasta
  );
end
$function$;
CREATE OR REPLACE FUNCTION pg_temp.mc_ciclo_vida_anuncios()
 RETURNS TABLE(bajados_a_gratis integer, eliminados integer, desactivados integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_bajados      integer := 0;
    v_eliminados   integer := 0;
    v_desactivados integer := 0;
    r              record;
BEGIN
    -- a) Plan de pago / token vencido -> pasa a GRATIS con 30 dias de visibilidad
    UPDATE pg_temp.anuncios
    SET featured_plan = 'free',
        selected_plan = 'free',
        plan_priority = 0,
        featured_until = NULL,
        fecha_eliminacion = featured_until + interval '30 days',
        plan = CASE WHEN plan IS NULL THEN NULL ELSE 'free' END
    WHERE featured_until IS NOT NULL
      AND featured_until <= now()
      AND lower(coalesce(featured_plan, '')) NOT IN ('', 'free', 'gratis');
    GET DIAGNOSTICS v_bajados = ROW_COUNT;

    -- b) Vencidos
    FOR r IN
        SELECT a.id,
               coalesce(a.plan_priority, 0) = 0 AS nunca_pago,
               EXISTS (SELECT 1 FROM pg_temp.conversaciones c WHERE c.anuncio_id = a.id) AS tiene_chat
          FROM pg_temp.anuncios a
         WHERE a.fecha_eliminacion IS NOT NULL
           AND a.fecha_eliminacion <= now()
           AND (a.featured_until IS NULL OR a.featured_until <= now())
         FOR UPDATE OF a SKIP LOCKED
    LOOP
        IF r.nunca_pago AND NOT r.tiene_chat THEN
            BEGIN
                DELETE FROM pg_temp.anuncios WHERE id = r.id;
                v_eliminados := v_eliminados + 1;
            EXCEPTION WHEN OTHERS THEN
                UPDATE pg_temp.anuncios SET activo = false
                 WHERE id = r.id AND activo IS DISTINCT FROM false;
                v_desactivados := v_desactivados + 1;
            END;
        ELSE
            UPDATE pg_temp.anuncios SET activo = false
             WHERE id = r.id AND activo IS DISTINCT FROM false;
            v_desactivados := v_desactivados + 1;
        END IF;
    END LOOP;

    -- c) Cortesias (tokens) vencidas -> inactivas
    UPDATE pg_temp.cortesias_aplicadas
    SET activo = false
    WHERE activo = true
      AND fecha_fin IS NOT NULL
      AND fecha_fin < now();

    RETURN QUERY SELECT v_bajados, v_eliminados, v_desactivados;
END;
$function$;
insert into pg_temp.anuncios(id,user_id,featured_plan,plan_priority,featured_until,fecha_eliminacion,activo)
select id,'11111111-1111-4111-8111-111111111111','free',0,null,now()-interval '1 day',true from generate_series(1,6) id;
insert into pg_temp.plan_tokens(codigo,duracion_dias)
select 'PRUEBA-'||i,d from unnest(array[5,10,15,20,30,90]) with ordinality t(d,i);
do $test$
declare i int; d int; outcome jsonb;
begin
  for i in 1..6 loop
    d := (array[5,10,15,20,30,90])[i];
    outcome := pg_temp.canjear_token_anuncio('PRUEBA-'||i,i);
    if not (outcome->>'ok')::boolean or not exists (
       select 1 from pg_temp.anuncios where id=i and featured_until=now()+make_interval(days=>d)
       and fecha_eliminacion=featured_until+interval '30 days'
    ) then raise exception 'Falló duración %',d; end if;
  end loop;
  insert into pg_temp.plan_tokens(codigo,duracion_dias) values('RENOVAR',10);
  outcome := pg_temp.canjear_token_anuncio('RENOVAR',1);
  if not (outcome->>'ok')::boolean or not exists (
    select 1 from pg_temp.anuncios where id=1 and featured_until=now()+interval '15 days'
    and fecha_eliminacion=now()+interval '45 days'
  ) then raise exception 'Falló renovación'; end if;

  update pg_temp.anuncios set fecha_eliminacion=now()-interval '1 day' where id=1;
  update pg_temp.anuncios set featured_until=now()-interval '1 hour' where id=2;
  update pg_temp.anuncios set featured_until=now()-interval '31 days' where id in (3,4);
  insert into pg_temp.conversaciones values (4);
  perform pg_temp.mc_ciclo_vida_anuncios();
  if not exists (select 1 from pg_temp.anuncios where id=1 and activo and featured_plan='destacado')
  or not exists (select 1 from pg_temp.anuncios where id=2 and activo and featured_plan='free' and fecha_eliminacion=now()+interval '30 days'-interval '1 hour')
  or exists (select 1 from pg_temp.anuncios where id=3)
  or not exists (select 1 from pg_temp.anuncios where id=4 and not activo) then raise exception 'Falló limpieza'; end if;
end;
$test$;
select 'OK: 6 plazos, renovación, plan vigente, degradación y retiro con y sin chat' as resultado;
rollback;