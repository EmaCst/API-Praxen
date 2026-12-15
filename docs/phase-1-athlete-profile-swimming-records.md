# Fase 1 — Perfil y marcas de natación
## Perfil
- GET /api/atletas/me y PATCH /api/atletas/me: consulta y edición propia de birthDate, age (calculada en servidor), category, specialty y federacion. Todos son opcionales y admiten null. Nombre, usuario, rol y asociación no se pueden cambiar desde aquí.
- GET /api/admin/atletas/:athleteId/perfil?associationId=ID y PATCH /api/admin/atletas/:athleteId/perfil (associationId en el cuerpo): lectura/edición de perfiles de atletas con membresía activa en el ámbito del administrador.
## Marcas
- GET /api/atletas/me/marcas: histórico propio, filtros associationId, style, distanceM, recordType, limit, offset.
- GET /api/admin/atletas/:athleteId/marcas?associationId=ID: histórico del atleta dentro de una asociación.
- POST /api/admin/atletas/:athleteId/marcas: crea marca; campos associationId, style, distanceM, timeMs, recordedAt, recordType y opcionales source, notes.
- PATCH /api/admin/marcas/:recordId y DELETE /api/admin/marcas/:recordId: corrige o elimina una marca; atleta, asociación y autor son inmutables. Cambios auditados.
## Reglas y seguridad
timeMs son milisegundos enteros (1-86400000); distanceM entre 1-10000. recordType es training/competition; source manual/sensor. PB es el menor tiempo por atleta+asociación+estilo+distancia, calculado contra todo el histórico (no solo la página). Autor siempre sale del token. Admin se limita a su asociación activa; superadmin debe indicar associationId al crear/editar. La base de datos aplica FKs, checks y trigger de membresía activa. Las respuestas no exponen hashes, tokens ni membresías ajenas; /api ya usa Cache-Control no-store.