# TallerYa

## Puesta en marcha
1. Crea un proyecto NUEVO en Supabase y ejecuta `supabase/schema.sql` en SQL Editor.
2. Sube esta carpeta a un repositorio NUEVO de GitHub.
3. En Vercel: importa el repositorio y agrega las variables de `.env.example`
   (empieza con las llaves de PRUEBA de Wompi).
4. Vuelve a desplegar y pon en `APP_URL` tu dirección real.
5. En Wompi (modo pruebas), URL de eventos: `https://TU-DOMINIO/api/wompi-webhook`.
6. En Supabase, Authentication > URL Configuration: pon tu dominio como Site URL.

## Probar antes de vender
- Crear dos talleres y confirmar que ninguno ve datos del otro.
- Pagar en modo pruebas y ver que la fecha del plan avanza.
- En Supabase, poner `pagado_hasta` en el pasado y ver el modo solo lectura.
- Activar Nequi en pruebas y llamar el cobro automático.

## Límites conocidos
- Cada lista carga hasta 1000 registros (límite por defecto de Supabase).
- Cobro automático solo con Nequi; con tarjeta se paga con el botón.
- Si un cobro automático falla no se reintenta: el taller paga con el botón.
- Cancelar una orden no devuelve repuestos al inventario; eliminarla sí.
- Falta publicar tus términos y política de datos antes de vender.
