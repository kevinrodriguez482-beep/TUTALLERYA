import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { crearEnlacePago, procesarEvento, cobrarVencidos } from '../server/cobros.js';

const cfg = { apiUrl: 'http://x', publicKey: 'pub', privateKey: 'prv', integritySecret: 'int',
  eventsSecret: 'evs', appUrl: 'http://app', precio: 5000000 };
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';

async function base() {
  const db = new PGlite();
  // Imitacion minima de lo que Supabase ya trae
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
    grant usage on schema auth to authenticated; create publication supabase_realtime;`);
  await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  for (const [id, n] of [[A, 'Uno'], [B, 'Dos']])
    await db.query('insert into auth.users values ($1,$2,$3)', [id, `${n}@x.co`, { nombre_taller: n }]);
  return db;
}
async function como(db, uid, sql) {
  await db.exec(`set test.uid = '${uid}'; set role authenticated`);
  try { return await db.query(sql); } finally { await db.exec('reset role'); }
}
const nuevo = `insert into clientes(id,nombre) values (gen_random_uuid(),'x')`;
const taller = async (db, uid) => (await db.query('select t.* from talleres t join perfiles p on p.taller_id=t.id where p.id=$1', [uid])).rows[0];

test('cada taller ve solo sus datos', async () => {
  const db = await base();
  await como(db, A, nuevo);
  assert.equal((await como(db, A, 'select * from clientes')).rows.length, 1);
  assert.equal((await como(db, B, 'select * from clientes')).rows.length, 0);
  assert.equal((await como(db, B, 'delete from clientes returning id')).rows.length, 0);
  const tA = (await taller(db, A)).id;
  await assert.rejects(como(db, B, `insert into clientes(id,taller_id) values (gen_random_uuid(),'${tA}')`));
});
test('vencido queda en solo lectura', async () => {
  const db = await base();
  await como(db, A, nuevo);
  await db.exec(`update talleres set pagado_hasta = now() - interval '1 day'`);
  await assert.rejects(como(db, A, nuevo));
  assert.equal((await como(db, A, 'select * from clientes')).rows.length, 1);
});
test('un usuario no puede regalarse dias ni cambiar su rol', async () => {
  const db = await base();
  for (const sql of [`update talleres set pagado_hasta = now() + interval '10 years'`,
    `update perfiles set rol='admin'`, `select aplicar_pago('a','b','APPROVED',1)`])
    await assert.rejects(como(db, A, sql));
});
test('empleado no ve gastos', async () => {
  const db = await base();
  await como(db, A, `insert into gastos(id,valor) values (gen_random_uuid(),5)`);
  const e = '00000000-0000-0000-0000-00000000000e';
  await db.query('insert into auth.users values ($1,$2,$3)', [e, 'e@x.co', {}]);
  await db.query(`insert into perfiles values ($1,$2,'e@x.co','empleado')`, [e, (await taller(db, A)).id]);
  assert.equal((await como(db, e, 'select * from gastos')).rows.length, 0);
});

function evento(tx, secreto = 'evs') {
  const checksum = createHash('sha256').update(`${tx.id}${tx.status}${tx.amount_in_cents}1${secreto}`).digest('hex');
  return { event: 'transaction.updated', data: { transaction: tx }, timestamp: 1,
    signature: { properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'], checksum } };
}
const wompi = (tx) => async () => ({ ok: true, json: async () => ({ data: tx }) });

test('pago aprobado desbloquea una sola vez; firma falsa o rechazo no', async () => {
  const db = await base();
  await db.exec(`update talleres set pagado_hasta = now() - interval '1 day'`);
  const url = new URL(await crearEnlacePago(db, cfg, (await taller(db, A)).id));
  const tx = { id: 't1', status: 'APPROVED', amount_in_cents: cfg.precio, currency: 'COP', reference: url.searchParams.get('reference') };
  assert.equal((await procesarEvento(db, cfg, evento(tx, 'mala'), wompi(tx))).codigo, 401);
  await assert.rejects(como(db, A, nuevo));
  assert.equal((await procesarEvento(db, cfg, evento(tx), wompi(tx))).resultado, 'activado');
  const fecha = (await taller(db, A)).pagado_hasta.getTime();
  await como(db, A, nuevo);
  assert.equal((await procesarEvento(db, cfg, evento(tx), wompi(tx))).resultado, 'sin_cambios');
  assert.equal((await taller(db, A)).pagado_hasta.getTime(), fecha);
  await assert.rejects(como(db, B, nuevo));
});
test('cobro automatico no se duplica', async () => {
  const db = await base();
  await db.exec(`update talleres set pagado_hasta = now() - interval '1 day', payment_source_id = 7`);
  assert.equal((await cobrarVencidos(db, cfg, wompi({}))).length, 2);
  assert.equal((await cobrarVencidos(db, cfg, wompi({}))).length, 0);
});
