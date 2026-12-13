-- Keep the legacy snapshot and write responses for existing clients.
do $migration$
declare
  previous text;
  updated text;
begin
  previous := pg_get_functiondef('public.film_stock(uuid,uuid,text,jsonb)'::regprocedure);
  if strpos(previous, 'inventoryOverview') = 0 then
    updated := replace(previous, $old$'trips',coalesce(($old$,
      $new$'trips',case when p_site is null and p_action='get'
       and p_body->>'inventoryOverview'='true' then '[]'::jsonb else coalesce(($new$);
    updated := replace(updated, $old$   ),'[]'::jsonb),
   'events',$old$, $new$   ),'[]'::jsonb) end,
   'events',$new$);
    if updated = previous or strpos(updated, $check$::jsonb) end,
   'events',$check$) = 0 then
      raise exception 'Unexpected film_stock definition';
    end if;
    execute updated;
  end if;

  previous := pg_get_functiondef('public.film_dealers(uuid,text,jsonb)'::regprocedure);
  if strpos(previous, 'p_body->>''inventoryView''') = 0 then
    updated := replace(previous, $old$'prices',
   coalesce(($old$, $new$'prices',
   case when p_action='get' and p_body->>'inventoryView'='stock'
     then null else coalesce(($new$);
    updated := replace(updated, $old$   ),'[]'::jsonb),

   'purchases',$old$, $new$   ),'[]'::jsonb) end,

   'purchases',$new$);
    updated := replace(updated, $old$'purchases',
   coalesce(($old$, $new$'purchases',
   case when p_action='get' and p_body->>'inventoryView'='details'
     then null else coalesce(($new$);
    updated := replace(updated, $old$   ),'[]'::jsonb),

   'stock',public.film_stock(p_user,null,'get','{}')$old$, $new$   ),'[]'::jsonb) end,

   'stock',case when p_action='get' and p_body->>'inventoryView'='details'
     then null else public.film_stock(
       p_user,null,'get',jsonb_build_object('inventoryOverview',
         p_action='get' and coalesce(p_body->>'inventoryView'='stock',false))
     ) end$new$);
    if updated = previous
       or strpos(updated, $check$::jsonb) end,

   'purchases',$check$) = 0
       or strpos(updated, 'jsonb_build_object(''inventoryOverview''') = 0 then
      raise exception 'Unexpected film_dealers definition';
    end if;
    execute updated;
  end if;
end
$migration$;
