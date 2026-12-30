-- ============================================================================
-- EmberXDeals - Recuperar mínimos históricos perdidos (ejecutar UNA sola vez)
--
-- Versiones anteriores del sync podían reiniciar `lowest_price` cuando un juego pasaba un
-- día sin precio o cuando su primera oferta de Game Pass igualaba el mínimo público.
-- `price_history` conserva los precios reales, así que el mínimo se recalcula desde ahí.
--
-- Úsalo DESPUÉS de publicar el sync corregido. Solo baja mínimos; nunca los sube.
-- En el SQL Editor de Supabase: ejecuta el PASO 1, revisa la lista y luego el PASO 2.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PASO 1. Vista previa: qué juegos cambiarían (no modifica nada)
-- ----------------------------------------------------------------------------
create or replace view public.minimos_por_recuperar
with (security_invoker = true) as
select
  sl.id as listing_id,
  g.title,
  sl.lowest_price as minimo_actual,
  min(ph.sale_price) as minimo_recuperado
from public.store_listings sl
join public.games g on g.id = sl.game_id
join public.price_history ph on ph.listing_id = sl.id
where ph.sale_price > 0
  -- Antes de esta corrida el precio de Game Pass podía quedar guardado como público:
  -- se descartan esas filas si coinciden con un precio de Game Pass del mismo juego.
  and not (
    ph.recorded_at < timestamptz '2026-11-27 16:44:00+00'
    and exists (
      select 1
      from public.price_history gp
      where gp.listing_id = ph.listing_id
        and abs(gp.game_pass_price - ph.sale_price) < 0.02
    )
  )
group by sl.id, g.title, sl.lowest_price
having sl.lowest_price = 0 or min(ph.sale_price) < sl.lowest_price;

select title, minimo_actual, minimo_recuperado
from public.minimos_por_recuperar
order by title;

-- ----------------------------------------------------------------------------
-- PASO 2. Aplicar los cambios (selecciona desde `begin` hasta `commit`)
-- El trigger se pausa para no alterar `updated_at`, que la web muestra como
-- "Precio revisado hace X".
-- ----------------------------------------------------------------------------
begin;

alter table public.store_listings disable trigger trg_store_listings_updated_at;

update public.store_listings sl
set lowest_price = r.minimo_recuperado
from public.minimos_por_recuperar r
where r.listing_id = sl.id;

alter table public.store_listings enable trigger trg_store_listings_updated_at;

drop view public.minimos_por_recuperar;

commit;
