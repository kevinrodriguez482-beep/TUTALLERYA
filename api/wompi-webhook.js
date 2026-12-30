import { admin, baseDeDatos, responder } from '../server/supabase.js';
import { configuracion } from '../server/config.js';
import { procesarEvento } from '../server/cobros.js';

export const POST = responder(async (request) => {
  let evento;
  try { evento = await request.json(); } catch { return new Response('json', { status: 400 }); }
  const { codigo, resultado } = await procesarEvento(baseDeDatos(admin()), configuracion(), evento);
  return Response.json({ resultado }, { status: codigo });
});
