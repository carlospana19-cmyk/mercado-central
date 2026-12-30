-- Migración aplicada a Mercados Central el 30-12-2026; prueba temporal incluida.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE FUNCTION public.mc_registrar_rebaja_precio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.precio_original := NULL;
  ELSIF NEW.precio IS NOT DISTINCT FROM OLD.precio THEN
    NEW.precio_original := OLD.precio_original;
  ELSIF NEW.precio > 0 AND NEW.precio < 'Infinity'::numeric
    AND OLD.precio > NEW.precio AND OLD.precio < 'Infinity'::numeric THEN
    NEW.precio_original := OLD.precio;
  ELSE
    NEW.precio_original := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.mc_registrar_rebaja_precio() FROM PUBLIC, anon, authenticated, service_role;
CREATE TEMP TABLE mc_rebaja_prueba (id int PRIMARY KEY, precio numeric, precio_original numeric, titulo text) ON COMMIT DROP;
CREATE TRIGGER mc_rebaja_prueba_trigger
BEFORE INSERT OR UPDATE OF precio, precio_original ON mc_rebaja_prueba
FOR EACH ROW EXECUTE FUNCTION public.mc_registrar_rebaja_precio();
DO $check$
DECLARE actual numeric; anterior numeric;
BEGIN
  INSERT INTO mc_rebaja_prueba VALUES (1,20000,90000,'prueba');
  SELECT precio,precio_original INTO actual,anterior FROM mc_rebaja_prueba WHERE id=1;
  IF actual IS DISTINCT FROM 20000 OR anterior IS NOT NULL THEN RAISE EXCEPTION 'falso precio original al insertar'; END IF;
  UPDATE mc_rebaja_prueba SET precio=15000,precio_original=99000 WHERE id=1;
  SELECT precio,precio_original INTO actual,anterior FROM mc_rebaja_prueba WHERE id=1;
  IF actual IS DISTINCT FROM 15000 OR anterior IS DISTINCT FROM 20000 THEN RAISE EXCEPTION 'rebaja no registrada'; END IF;
  UPDATE mc_rebaja_prueba SET titulo='edicion',precio_original=100000 WHERE id=1;
  SELECT precio_original INTO anterior FROM mc_rebaja_prueba WHERE id=1;
  IF anterior IS DISTINCT FROM 20000 THEN RAISE EXCEPTION 'referencia manipulada'; END IF;
  UPDATE mc_rebaja_prueba SET precio=12000 WHERE id=1;
  SELECT precio_original INTO anterior FROM mc_rebaja_prueba WHERE id=1;
  IF anterior IS DISTINCT FROM 15000 THEN RAISE EXCEPTION 'segunda rebaja incorrecta'; END IF;
  UPDATE mc_rebaja_prueba SET precio=14000 WHERE id=1;
  SELECT precio_original INTO anterior FROM mc_rebaja_prueba WHERE id=1;
  IF anterior IS NOT NULL THEN RAISE EXCEPTION 'rebaja al aumentar'; END IF;
  UPDATE mc_rebaja_prueba SET precio=0 WHERE id=1;
  SELECT precio_original INTO anterior FROM mc_rebaja_prueba WHERE id=1;
  IF anterior IS NOT NULL THEN RAISE EXCEPTION 'rebaja con precio cero'; END IF;
  UPDATE mc_rebaja_prueba SET precio='NaN'::numeric WHERE id=1;
  UPDATE mc_rebaja_prueba SET precio=10000 WHERE id=1;
  SELECT precio_original INTO anterior FROM mc_rebaja_prueba WHERE id=1;
  IF anterior IS NOT NULL THEN RAISE EXCEPTION 'rebaja con precio previo no finito'; END IF;
END;
$check$;
CREATE TRIGGER tg_mc_registrar_rebaja_precio
BEFORE INSERT OR UPDATE OF precio, precio_original ON public.anuncios
FOR EACH ROW EXECUTE FUNCTION public.mc_registrar_rebaja_precio();
COMMIT;
