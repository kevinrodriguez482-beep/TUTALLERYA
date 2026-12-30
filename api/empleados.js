import { admin, ok, soloAdmin, responder } from '../server/supabase.js';

const no = () => Response.json({ error: 'No autorizado' }, { status: 401 });

export const POST = responder(async (request) => {
  const sb = admin();
  const yo = await soloAdmin(request, sb);
  if (!yo) return no();
  const { email, password } = await request.json();
  if (!email || String(password || '').length < 8)
    return Response.json({ error: 'Correo y contraseña de minimo 8 caracteres' }, { status: 400 });
  const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return Response.json({ error: 'No se pudo crear (¿el correo ya existe?)' }, { status: 400 });
  const r = await sb.from('perfiles').insert({ id: data.user.id, taller_id: yo.taller_id, email, rol: 'empleado' });
  if (r.error) { await sb.auth.admin.deleteUser(data.user.id); throw new Error(r.error.message); }
  return Response.json({ listo: true });
});

export const DELETE = responder(async (request) => {
  const sb = admin();
  const yo = await soloAdmin(request, sb);
  if (!yo) return no();
  const id = new URL(request.url, 'http://x').searchParams.get('id');
  const p = ok(await sb.from('perfiles').select('id').eq('id', id).eq('taller_id', yo.taller_id).eq('rol', 'empleado').maybeSingle());
  if (!p) return Response.json({ error: 'Empleado no encontrado' }, { status: 404 });
  ok(await sb.auth.admin.deleteUser(p.id));
  return Response.json({ listo: true });
});
