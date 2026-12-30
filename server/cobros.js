import { randomUUID } from 'node:crypto';
import { api, eventoValido, firmaIntegridad } from './wompi.js';

// db: objeto con query(sql, params) -> { rows }, como el Pool de "pg".

/** Devuelve el enlace de pago. tallerId debe salir de la SESION, nunca del navegador. */
export async function crearEnlacePago(db, cfg, tallerId) {
  const referencia = `taller-${randomUUID()}`;
  await db.query('insert into pagos(referencia, taller_id, monto_centavos) values ($1,$2,$3)',
    [referencia, tallerId, cfg.precio]);
  const q = new URLSearchParams({
    'public-key': cfg.publicKey,
    currency: 'COP',
    'amount-in-cents': String(cfg.precio),
    reference: referencia,
    'signature:integrity': firmaIntegridad(referencia, cfg.precio, cfg.integritySecret),
    'redirect-url': `${cfg.appUrl}/?pago=1`,
  });
  return `https://checkout.wompi.co/p/?${q}`;
}

export async function procesarEvento(db, cfg, evento, fetchFn = fetch) {
  if (!eventoValido(evento, cfg.eventsSecret)) return { codigo: 401, resultado: 'firma_invalida' };
  const id = evento.data?.transaction?.id;
  if (evento.event !== 'transaction.updated' || !id) return { codigo: 200, resultado: 'ignorado' };
  // La firma no cubre todos los campos: se confirma la transaccion directamente con Wompi.
  const tx = await api(cfg, `/transactions/${encodeURIComponent(id)}`, {}, fetchFn);
  if (tx.currency !== 'COP') return { codigo: 200, resultado: 'moneda_distinta' };
  const { rows } = await db.query('select aplicar_pago($1,$2,$3,$4) as r',
    [tx.reference, tx.id, tx.status, tx.amount_in_cents]);
  return { codigo: 200, resultado: rows[0].r };
}

/** Cobro automatico a talleres vencidos que ya guardaron un medio de pago. */
export async function cobrarVencidos(db, cfg, fetchFn = fetch) {
  const { rows } = await db.query(
    `select id as taller_id, email, payment_source_id, to_char(pagado_hasta,'YYYYMMDDHH24MISS') as periodo
       from talleres where payment_source_id is not null and pagado_hasta <= now()`);
  const hechos = [];
  for (const s of rows) {
    // Referencia fija por periodo: nunca se cobra dos veces el mismo mes.
    const referencia = `auto-${s.taller_id}-${s.periodo}`;
    const nuevo = await db.query(
      `insert into pagos(referencia, taller_id, monto_centavos) values ($1,$2,$3)
       on conflict (referencia) do nothing returning referencia`,
      [referencia, s.taller_id, cfg.precio]);
    if (!nuevo.rows.length) continue;
    try {
      await api(cfg, '/transactions', {
        method: 'POST',
        body: JSON.stringify({
          amount_in_cents: cfg.precio, currency: 'COP', customer_email: s.email,
          reference: referencia, payment_source_id: Number(s.payment_source_id),
          signature: firmaIntegridad(referencia, cfg.precio, cfg.integritySecret),
          payment_method: { installments: 1 },
        }),
      }, fetchFn);
      hechos.push(referencia);
    } catch (e) {
      // No se reintenta solo: revisar en Wompi antes, para no duplicar el cobro.
      console.error('Cobro no confirmado', referencia, e.message);
    }
  }
  return hechos;
}
