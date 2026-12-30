-- BORRADOR DE REVISIÓN. No ejecutar en producción sin validación y aprobación.
-- Usa precio_original existente. Guarda el precio inmediatamente anterior
-- realmente publicado, nunca un valor enviado por el vendedor.
BEGIN;
CREATE OR REPLACE FUNCTION public.mc_registrar_rebaja_precio()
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
    -- Aumento, precio negociable, negativo, nulo o no numérico válido:
    -- no se muestra una comparación obsoleta.
    NEW.precio_original := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.mc_registrar_rebaja_precio() FROM PUBLIC;
DROP TRIGGER IF EXISTS tg_mc_registrar_rebaja_precio ON public.anuncios;
CREATE TRIGGER tg_mc_registrar_rebaja_precio
BEFORE INSERT OR UPDATE OF precio, precio_original ON public.anuncios
FOR EACH ROW EXECUTE FUNCTION public.mc_registrar_rebaja_precio();
COMMIT;
