# Vistas C4 · SmartPark Enterprise (Arquitectura Hexagonal · TypeScript)

Las cuatro vistas del modelo **C4** documentan la arquitectura de **SmartPark Enterprise** con un nivel progresivo de detalle (zoom desde el contexto del sistema hasta el código real del primer flujo **CU-01: Reservar espacio de parqueo**), manteniendo trazabilidad directa con los drivers (`QA-02`, `QA-01`, `QA-05`, `QA-03`, `R-01`, `R-03`), la primera iteración ADD ([`docs/add/iteracion-1.md`](../add/iteracion-1.md)) y los ADRs ([`ADR-001`](../adr/ADR-001-adopcion-arquitectura-hexagonal.md), [`ADR-002`](../adr/ADR-002-estrategia-concurrencia-reservas.md), [`ADR-003`](../adr/ADR-003-desacoplamiento-eventos-y-auditoria.md)).

| Nivel | Contenido | Imagen | Fuente |
|---|---|---|---|
| **1 · Contexto** | Actores (Conductor, Operador/Administrador), sistema SmartPark Enterprise y sistemas externos previstos (Control de Acceso, RabbitMQ). | [SVG](01-contexto.svg) · [PNG](01-contexto.png) | [01-contexto.dot](01-contexto.dot) |
| **2 · Contenedores** | API Node.js/TypeScript con Express 5, almacenamiento PostgreSQL (`FOR UPDATE` + auditoría), almacén en memoria por defecto y RabbitMQ previsto. | [SVG](02-contenedores.svg) · [PNG](02-contenedores.png) | [02-contenedores.dot](02-contenedores.dot) |
| **3 · Componentes** | Colaboración interna dentro de la API: arranque/composición (`bootstrap`), adaptadores HTTP, casos de uso, núcleo puro de dominio y adaptadores de salida. | [SVG](03-componentes.svg) · [PNG](03-componentes.png) | [03-componentes.dot](03-componentes.dot) |
| **4 · Código** | Clases, interfaces TypeScript (`ports/in`, `ports/out`), errores, reglas de dominio y adaptadores del caso de uso **CU-01 (Crear Reserva)**. | [SVG](04-codigo.svg) · [PNG](04-codigo.png) | [04-codigo.dot](04-codigo.dot) |

---

## Relación directa con el código

Los contratos de entrada y salida viven dentro de `src/application/ports/in` y `src/application/ports/out`, mientras que las implementaciones de infraestructura se aíslan en `src/adapters/in` y `src/adapters/out`:

- `src/main.ts` y `src/app.ts` arrancan y configuran el servidor Express fuera de los adaptadores HTTP.
- `src/bootstrap/createReservationController.ts` ensambla las dependencias y selecciona `memory` o `postgres` según `STORAGE_DRIVER`.
- `src/adapters/in/http/ReservationController.ts`, `reservationRoutes.ts` y `parkingSpotRoutes.ts` traducen las solicitudes HTTP (`/api/reservations`, `/api/parking-spots`) y mapean errores de dominio/aplicación a códigos `400`, `404`, `409` y `500`.
- `src/application/use-cases/CreateReservationUseCase.ts`, `ListAvailableSpotsUseCase.ts` y `ListReservationsUseCase.ts` coordinan el flujo `CU-01` usando únicamente los puertos.
- `src/domain/reservation.ts`, `parkingSpot.ts` y `audit.ts` encapsulan las reglas puras del negocio (`hasTimeOverlap` para `R-01`, compatibilidad de vehículo, tarifa pico, auditoría obligatoria y evento `Reserva_Realizada`).
- `src/adapters/out/memory/`, `src/adapters/out/postgres/` (`SELECT ... FOR UPDATE` y `schema.sql` con auditoría) y `src/adapters/out/system/` implementan los puertos de salida.

La adherencia entre estas vistas y el código real se verifica automáticamente con `npm run architecture:check` (`.dependency-cruiser.cjs`).

---

## Editar y regenerar las vistas

Los archivos `.dot` son las fuentes editables de **Graphviz**. Si modificas alguna vista y tienes Graphviz (`dot`) en tu `PATH`, ejecuta desde esta carpeta:

```powershell
.\generar-vistas.ps1
```

El script regenera todos los archivos `.svg` y `.png`. También puedes exportar una vista individual:

```powershell
dot -Tsvg 03-componentes.dot -o 03-componentes.svg
dot -Tpng 03-componentes.dot -o 03-componentes.png
```
