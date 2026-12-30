import { createHash, timingSafeEqual } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export const firmaIntegridad = (ref, monto, secreto) => sha256(`${ref}${monto}COP${secreto}`);

export function eventoValido(evento, secreto) {
  const props = evento?.signature?.properties;
  const recibido = String(evento?.signature?.checksum ?? '').toLowerCase();
  if (!secreto || !Array.isArray(props) || evento.timestamp == null) return false;
  if (!/^[0-9a-f]{64}$/.test(recibido)) return false;
  const valores = props.map((p) => String(p).split('.').reduce((o, k) => o?.[k], evento.data));
  if (valores.some((v) => v === undefined)) return false;
  const esperado = sha256(valores.join('') + evento.timestamp + secreto);
  return timingSafeEqual(Buffer.from(esperado), Buffer.from(recibido));
}

export async function api(cfg, ruta, opciones = {}, fetchFn = fetch) {
  const r = await fetchFn(cfg.apiUrl + ruta, {
    ...opciones,
    headers: { Authorization: `Bearer ${cfg.privateKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Wompi respondio ${r.status}`);
  return (await r.json()).data;
}
