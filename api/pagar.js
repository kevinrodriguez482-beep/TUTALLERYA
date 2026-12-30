import { admin, baseDeDatos, soloAdmin, responder } from '../server/supabase.js';
import { configuracion } from '../server/config.js';
import { crearEnlacePago } from '../server/cobros.js';

export const POST = responder(async (request) => {
  const sb = admin();
  const yo = await soloAdmin(request, sb);
  if (!yo) return Response.json({ error: 'No autorizado' }, { status: 401 });
  return Response.json({ url: await crearEnlacePago(baseDeDatos(sb), configuracion(), yo.taller_id) });
});
