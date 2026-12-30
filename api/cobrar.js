import { admin, baseDeDatos, responder } from '../server/supabase.js';
import { configuracion } from '../server/config.js';
import { cobrarVencidos } from '../server/cobros.js';

export const GET = responder(async (request) => {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || request.headers.get('authorization') !== `Bearer ${secreto}`)
    return new Response('no autorizado', { status: 401 });
  const hechos = await cobrarVencidos(baseDeDatos(admin()), configuracion());
  return Response.json({ enviados: hechos.length });
});
