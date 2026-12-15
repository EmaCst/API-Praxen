# Fase 2 — Calendario, asistencias y anuncios

## Calendario y asistencias
- Un administrador de asociación crea entrenamientos asociados a un grupo de su contexto.
- Cada evento registra título, descripción, inicio, fin opcional, estado y trazabilidad de creación/edición.
- Al crear el evento se genera una fila pendiente para cada deportista que pertenezca al grupo y mantenga membresía activa en la asociación.
- Los administradores consultan eventos por asociación/grupo y registran en lote estados `present`, `absent`, `justified` o `pending`.
- El deportista consulta su calendario y su actividad personal. Los eventos personales no se modelan como anuncios.
- Las fechas se almacenan como `TIMESTAMPTZ`; los clientes deben enviar ISO 8601 con zona horaria.

## Anuncios
- `global`: solo superadmin/dueño de Praxen; categoría `praxen`.
- `association`: administrador con contexto activo; categoría `association`; opcionalmente se dirige a un grupo.
- Estados `draft` y `published`, fecha de publicación, inicio de vigencia y expiración opcional.
- La lectura se persiste por usuario en `announcement_reads`.
- El feed del deportista expone las categorías Asociación y Praxen; Mi actividad se consulta en el endpoint separado de actividad de entrenamientos.

## Rutas
- Admin: `GET/POST /api/admin/entrenamientos`, `PATCH /api/admin/entrenamientos/:eventId`, `DELETE /api/admin/entrenamientos/:eventId`, `GET/PUT /api/admin/entrenamientos/:eventId/asistencias`.
- Deportista: `GET /api/atletas/me/entrenamientos`, `GET /api/atletas/me/actividad`.
- Admin: `GET/POST /api/admin/anuncios`, `GET/PATCH/DELETE /api/admin/anuncios/:announcementId`.
- Deportista: `GET /api/atletas/me/anuncios`, `GET /api/atletas/me/anuncios/no-leidos`, `GET /api/atletas/me/anuncios/:announcementId`, `POST /api/atletas/me/anuncios/:announcementId/leido`.

## Seguridad
- La autorización de asociación se valida en servidor con el contexto/membresía activa.
- Los anuncios globales requieren superadmin. Los anuncios de asociación requieren admin.
- Las asistencias solo se pueden registrar sobre filas creadas para miembros del grupo al programar el evento; trigger SQL valida asociación y pertenencia al grupo.
- Los endpoints personales derivan el usuario del token y no aceptan IDs de usuario/deportista en el cuerpo.
- Migración 016 aditiva; validar en PostgreSQL de pruebas antes de desplegar.
