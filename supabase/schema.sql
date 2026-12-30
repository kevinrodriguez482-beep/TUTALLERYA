-- Ejecutar UNA vez en un proyecto NUEVO de Supabase (SQL Editor).
create table talleres (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  email text not null,
  pagado_hasta timestamptz not null default now() + interval '1 month',
  payment_source_id bigint,
  created_at timestamptz not null default now()
);
create table perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  taller_id uuid not null references talleres(id),
  email text,
  rol text not null default 'empleado' check (rol in ('admin','empleado'))
);

create function mi_taller() returns uuid language sql stable security definer set search_path = public as
$$ select taller_id from perfiles where id = auth.uid() $$;
create function mi_rol() returns text language sql stable security definer set search_path = public as
$$ select rol from perfiles where id = auth.uid() $$;
create function activo() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select pagado_hasta > now() from talleres where id = mi_taller()), false) $$;

create table categorias (id uuid primary key, taller_id uuid not null default mi_taller() references talleres(id),
  nombre text, created_at timestamptz default now());
create table productos (id uuid primary key, taller_id uuid not null default mi_taller() references talleres(id),
  nombre text, stock numeric default 0, stock_min numeric default 0, precio_costo numeric default 0,
  precio_venta numeric default 0, categoria_id text, categoria_nombre text, foto_url text, created_at timestamptz default now());
create table ventas (id uuid primary key, taller_id uuid not null default mi_taller() references talleres(id),
  fecha timestamptz, producto_id text, cliente text, producto_nombre text, cantidad numeric, precio_unitario numeric,
  total numeric, pago text default 'Pagado', created_at timestamptz default now());
create table servicios (id uuid primary key, taller_id uuid not null default mi_taller() references talleres(id),
  fecha timestamptz, cliente text, telefono text, placa text, moto text, descripcion text, mano_obra numeric default 0,
  estado text, pago text, repuestos_usados jsonb default '[]', total_repuestos numeric default 0, total numeric default 0,
  historial jsonb default '[]', created_at timestamptz default now());
create table clientes (id uuid primary key, taller_id uuid not null default mi_taller() references talleres(id),
  nombre text, telefono text, placa text, moto text, created_at timestamptz default now());
create table gastos (id uuid primary key, taller_id uuid not null default mi_taller() references talleres(id),
  concepto text, valor numeric, fecha timestamptz, created_at timestamptz default now());
create table auditoria (id bigint generated always as identity primary key, taller_id uuid not null,
  tabla text, accion text, created_at timestamptz default now());
create table pagos (
  referencia text primary key,
  taller_id uuid not null references talleres(id),
  monto_centavos bigint not null check (monto_centavos > 0),
  estado text not null default 'PENDING',
  transaccion_id text unique,
  creado timestamptz not null default now()
);

create function auditar() returns trigger language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if TG_OP = 'DELETE' then t := old.taller_id; else t := new.taller_id; end if;
  insert into auditoria(taller_id, tabla, accion) values (t, TG_TABLE_NAME, TG_OP);
  return null;
end $$;

do $$
declare n text; cond text;
begin
  foreach n in array array['categorias','productos','ventas','servicios','clientes','gastos'] loop
    cond := 'taller_id = mi_taller()';
    if n = 'gastos' then cond := cond || ' and mi_rol() = ''admin'''; end if;
    execute format('alter table %I enable row level security', n);
    execute format('create policy ver on %I for select using (%s)', n, cond);
    execute format('create policy crear on %I for insert with check (%s and activo())', n, cond);
    execute format('create policy editar on %I for update using (%s and activo()) with check (%s and activo())', n, cond, cond);
    execute format('create policy borrar on %I for delete using (%s and activo())', n, cond);
    execute format('create trigger auditar after insert or update or delete on %I for each row execute function auditar()', n);
    execute format('create index on %I (taller_id)', n);
    execute format('grant select, insert, update, delete on %I to authenticated', n);
    execute format('alter publication supabase_realtime add table %I', n);
  end loop;
end $$;

alter table talleres enable row level security;
alter table perfiles enable row level security;
alter table auditoria enable row level security;
alter table pagos enable row level security;
create policy ver on talleres for select using (id = mi_taller());
create policy ver on perfiles for select using (taller_id = mi_taller());
create policy ver on auditoria for select using (taller_id = mi_taller() and mi_rol() = 'admin');
create policy ver on pagos for select using (taller_id = mi_taller() and mi_rol() = 'admin');
grant select on talleres, perfiles, auditoria, pagos to authenticated;

-- Registro de un taller nuevo. Los empleados los crea el servidor.
create function nuevo_taller() returns trigger language plpgsql security definer set search_path = public as $$
declare t uuid; n text := left(trim(new.raw_user_meta_data->>'nombre_taller'), 80);
begin
  if coalesce(n, '') <> '' then
    insert into talleres(nombre, email) values (n, new.email) returning id into t;
    insert into perfiles(id, taller_id, email, rol) values (new.id, t, new.email, 'admin');
  end if;
  return new;
end $$;
create trigger nuevo_taller after insert on auth.users for each row execute function nuevo_taller();

-- Aplica un resultado de Wompi una sola vez, aunque el aviso llegue repetido.
create or replace function aplicar_pago(p_ref text, p_tx text, p_estado text, p_monto bigint)
returns text language plpgsql as $$
declare v pagos%rowtype;
begin
  select * into v from pagos where referencia = p_ref for update;
  if not found then return 'referencia_desconocida'; end if;
  if v.monto_centavos <> p_monto then return 'monto_distinto'; end if;

  if v.estado = 'APPROVED' then
    if p_estado = 'VOIDED' and v.transaccion_id = p_tx then
      update pagos set estado = 'VOIDED' where referencia = p_ref;
      update talleres set pagado_hasta = pagado_hasta - interval '1 month'
        where id = v.taller_id;
      return 'anulado';
    end if;
    return 'sin_cambios';
  end if;
  if v.estado = 'VOIDED' then return 'sin_cambios'; end if;

  update pagos set estado = p_estado, transaccion_id = p_tx where referencia = p_ref;
  if p_estado = 'APPROVED' then
    update talleres
       set pagado_hasta = greatest(pagado_hasta, now()) + interval '1 month'
     where id = v.taller_id;
    return 'activado';
  end if;
  return 'registrado';
end $$;

revoke execute on function aplicar_pago(text,text,text,bigint) from public, anon, authenticated;
grant execute on function aplicar_pago(text,text,text,bigint) to service_role;
