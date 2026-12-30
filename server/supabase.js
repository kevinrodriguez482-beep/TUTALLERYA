import { createClient } from '@supabase/supabase-js';

export function admin() {
  return createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } });
}
export const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// Adapta el cliente de Supabase a las pocas consultas de server/cobros.js
export function baseDeDatos(sb) {
  return {
    async query(sql, p = []) {
      if (sql.startsWith('select aplicar_pago')) {
        const r = ok(await sb.rpc('aplicar_pago', { p_ref: p[0], p_tx: p[1], p_estado: p[2], p_monto: p[3] }));
        return { rows: [{ r }] };
      }
      if (sql.startsWith('insert into pagos')) {
        const { error } = await sb.from('pagos').insert({ referencia: p[0], taller_id: p[1], monto_centavos: p[2] });
        if (error && error.code !== '23505') throw new Error(error.message);
        return { rows: error ? [] : [{ referencia: p[0] }] };
      }
      if (sql.startsWith('select id as taller_id')) {
        const d = ok(await sb.from('talleres').select('id,email,payment_source_id,pagado_hasta')
          .not('payment_source_id', 'is', null).lte('pagado_hasta', new Date().toISOString()));
        return { rows: d.map((t) => ({ taller_id: t.id, email: t.email, payment_source_id: t.payment_source_id,
          periodo: new Date(t.pagado_hasta).toISOString().replace(/\D/g, '').slice(0, 14) })) };
      }
      throw new Error('Consulta no soportada');
    },
  };
}

/** Identifica al usuario por su sesion y exige que sea el administrador. */
export async function soloAdmin(request, sb) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return null;
  const { data } = await sb.auth.getUser(token);
  if (!data?.user) return null;
  const perfil = ok(await sb.from('perfiles').select('taller_id,rol,email').eq('id', data.user.id).maybeSingle());
  return perfil?.rol === 'admin' ? { id: data.user.id, ...perfil } : null;
}

export const responder = (fn) => async (request) => {
  try { return await fn(request); }
  catch (e) { console.error(e.message); return Response.json({ error: 'No se pudo completar' }, { status: 500 }); }
};
