export function configuracion(env = process.env) {
  const req = (n) => { if (!env[n]) throw new Error(`Falta la variable ${n}`); return env[n]; };
  const precio = Number(req('PRECIO_CENTAVOS'));
  if (!Number.isInteger(precio) || precio <= 0) throw new Error('PRECIO_CENTAVOS invalido');
  return {
    apiUrl: req('WOMPI_API_URL'), publicKey: req('WOMPI_PUBLIC_KEY'),
    privateKey: req('WOMPI_PRIVATE_KEY'), integritySecret: req('WOMPI_INTEGRITY_SECRET'),
    eventsSecret: req('WOMPI_EVENTS_SECRET'), appUrl: req('APP_URL'), precio,
  };
}
