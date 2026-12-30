// Cobro automatico con Nequi: 1) iniciar  2) aprobar en el celular  3) confirmar.
import { admin, ok, soloAdmin, responder } from '../server/supabase.js';
import { configuracion } from '../server/config.js';
import { api } from '../server/wompi.js';

async function publico(cfg, ruta, opciones = {}) {
  const r = await fetch(cfg.apiUrl + ruta, { ...opciones, signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.publicKey}`, 'x-merchant-public-key': cfg.publicKey } });
  if (!r.ok) throw new Error(`Wompi respondio ${r.status}`);
  return (await r.json()).data;
}

export const POST = responder(async (request) => {
  const sb = admin();
  const yo = await soloAdmin(request, sb);
  if (!yo) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const cfg = configuracion();
  const { paso, telefono, token, acepto } = await request.json();

  if (paso === 'terminos') {
    const m = await publico(cfg, '/merchants/info');
    return Response.json({ terminos: m.presigned_acceptance.permalink, datos: m.presigned_personal_data_auth.permalink });
  }
  if (paso === 'iniciar') {
    if (!/^3\d{9}$/.test(telefono || '')) return Response.json({ error: 'Numero Nequi invalido' }, { status: 400 });
    const t = await publico(cfg, '/tokens/nequi', { method: 'POST', body: JSON.stringify({ phone_number: telefono }) });
    return Response.json({ token: t.id });
  }
  if (paso === 'confirmar') {
    if (acepto !== true || !/^nequi_\w+$/.test(token || '')) return Response.json({ error: 'Datos incompletos' }, { status: 400 });
    const t = await publico(cfg, `/tokens/nequi/${token}`);
    if (t.status !== 'APPROVED') return Response.json({ error: 'Aun no has aprobado en Nequi' }, { status: 409 });
    const m = await publico(cfg, '/merchants/info');
    const fuente = await api(cfg, '/payment_sources', { method: 'POST', body: JSON.stringify({
      type: 'NEQUI', token, customer_email: yo.email,
      acceptance_token: m.presigned_acceptance.acceptance_token,
      accept_personal_auth: m.presigned_personal_data_auth.acceptance_token }) });
    ok(await sb.from('talleres').update({ payment_source_id: fuente.id }).eq('id', yo.taller_id));
    return Response.json({ listo: true });
  }
  if (paso === 'cancelar') {
    ok(await sb.from('talleres').update({ payment_source_id: null }).eq('id', yo.taller_id));
    return Response.json({ listo: true });
  }
  return Response.json({ error: 'Paso desconocido' }, { status: 400 });
});
