# Plantilla · Registro de decisión arquitectónica (ADR)

## ADR-003: Desacoplar eventos de dominio mediante puerto de publicación e imponer auditoría obligatoria en núcleo y persistencia

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Responsables:** Ivanna Amelia Mendoza Chávez
- **Iteración ADD relacionada:** [docs/add/iteracion-1.md](../add/iteracion-1.md)
- **Módulo(s) relacionado(s):** `ModuloReservasYDisponibilidad` (`DomainEventPublisherPort`, `InMemoryDomainEventPublisher`, `src/domain/audit.ts`, `src/adapters/out/postgres/schema.sql`)
- **Drivers relacionados:** `QA-03` (Disponibilidad y Resiliencia), `QA-05` (Modificabilidad), `CU-01`, `CU-02`, `R-03`, y requerimiento de auditoría del Criterio 2

---

## 1. Contexto

### Problema que requiere una decisión

SmartPark Enterprise necesita emitir eventos de dominio como `Reserva_Realizada` (`CU-01`) y futuros eventos de ingreso/salida (`CU-02`, `CU-03`) hacia procesos secundarios (notificaciones, expiración automática por regla `R-02` y mensajería RabbitMQ definida en `QA-03`). Al mismo tiempo, la retroalimentación docente del Criterio 2 estableció como requisito obligatorio que **todos los registros en base de datos y dominio manejen usuario y fecha para una correcta auditoría**, manteniendo el cumplimiento de `R-03` (uso exclusivo de datos sintéticos). Se requiere decidir cómo integrar la emisión de eventos y la auditoría sin acoplar el núcleo hexagonal a RabbitMQ ni duplicar lógica de trazabilidad en cada adaptador.

### Drivers y restricciones

- **`QA-03` (Disponibilidad y Resiliencia):** ante caídas momentáneas de servicios secundarios o del broker RabbitMQ, el sistema no debe bloquear la operación principal ni perder eventos generados (recuperación en `≤ 30 s`, `0` eventos perdidos).
- **`QA-05` (Modificabilidad):** el núcleo de reservas debe operar en memoria durante pruebas locales (`Vitest`) sin requerir un servidor RabbitMQ levantado, y permitir conectar RabbitMQ o patrón Outbox en una iteración posterior.
- **`R-03` y observación de Criterio 2:** todos los registros de entidades y tablas SQL (`sedes`, `tarifas_dinamicas`, `plazas`, `reservas`) deben almacenar actor y marca temporal de creación y actualización con identificadores sintéticos.

### Consecuencia de no decidir

Si los casos de uso invocaran directamente clientes de RabbitMQ (`amqplib`) o notificadores HTTP dentro de `CreateReservationUseCase`, el dominio quedaría acoplado a infraestructura (`QA-05`), las pruebas fallarían sin broker activo y una caída de RabbitMQ bloquearía la creación de reservas (`QA-03`). Asimismo, sin un contrato único de auditoría en `src/domain`, cada tabla o adaptador registraría fechas y usuarios de forma inconsistente.

---

## 2. Alternativas consideradas

| Alternativa | Cómo funcionaría | Ventajas respecto a los drivers | Costos, riesgos o límites |
|---|---|---|---|
| **A. Llamadas síncronas o cliente RabbitMQ directo dentro de `CreateReservationUseCase`** | El caso de uso importa un cliente de red/broker y publica el mensaje directamente en la lógica de aplicación; la auditoría se delega únicamente a defaults SQL (`DEFAULT NOW()`). | Integración directa hacia RabbitMQ sin crear interfaces intermedias. | Viola la Arquitectura Hexagonal (`QA-05`), rompe pruebas aisladas sin broker, bloquea o falla `CU-01` si RabbitMQ cae (`QA-03`) y deja al dominio sin trazabilidad del actor (`createdBy`/`updatedBy`). |
| **B. Puerto `DomainEventPublisherPort` desacoplado + contrato `AuditMetadata` obligatorio en `src/domain`** | El dominio construye `AuditMetadata` (`buildInitialAudit`) y el objeto `ReservationCreatedEvent` (`Reserva_Realizada`) de forma pura; el caso de uso publica vía interfaz `DomainEventPublisherPort`. En desarrollo/pruebas se inyecta `InMemoryDomainEventPublisher`, y en producción se podrá inyectar un adaptador RabbitMQ / Outbox sin cambiar `domain` ni `use-cases`. | Permite probar emisión de eventos y auditoría al 100% sin infraestructura (`QA-05`), prepara la frontera limpia para resiliencia/reintentos en `QA-03` y garantiza auditoría uniforme tanto en memoria como en PostgreSQL (`creado_por`, `creado_en`, `actualizado_por`, `actualizado_en`). | El adaptador actual `InMemoryDomainEventPublisher` no persiste eventos en disco ante reinicios; para garantizar `0` eventos perdidos en producción (`QA-03`), la Iteración 2 deberá implementar un adaptador persistente (Outbox o RabbitMQ con cola local/confirmaciones). |
| **C. Solo logs de aplicación y triggers SQL para auditoría sin eventos de dominio** | Registrar líneas de texto en consola al crear reservas y poblar auditoría mediante triggers en PostgreSQL. | Menos clases y puertos en TypeScript. | No produce eventos estructurados consumibles por `CU-02`/`R-02` ni permite verificar el contrato de evento en pruebas unitarias sin PostgreSQL (`QA-05`). |

---

## 3. Decisión

**Se decide:** Adoptar la **Alternativa B — Desacoplar la publicación mediante `DomainEventPublisherPort` (con evento `Reserva_Realizada` construido en `src/domain`) e imponer `AuditMetadata` obligatorio desde `src/domain/audit.ts` reflejado en todas las tablas de `schema.sql`**.

**Justificación:** Esta decisión preserva la pureza del núcleo hexagonal (`QA-05`) al construir el evento `Reserva_Realizada` y los metadatos `AuditMetadata` con un `ClockPort` inyectable, permitiendo verificar fecha, actor y payload exactos en `Vitest` sin relojes no deterministas ni broker externo. Además, define la interfaz exacta sobre la cual la Iteración 2 conectará el adaptador resiliente hacia RabbitMQ para cumplir `QA-03` (`≤ 30 s` de recuperación y `0` eventos perdidos) sin modificar una sola línea de `CreateReservationUseCase`. Se acepta que el adaptador por defecto (`InMemoryDomainEventPublisher`) sea solo para desarrollo/pruebas hasta implementar el adaptador RabbitMQ/Outbox en la siguiente iteración.

---

## 4. Consecuencias

### Positivas

- **`QA-05` y testabilidad:** `CreateReservationUseCase` verifica en pruebas automatizadas tanto el `domainEvent` (`Reserva_Realizada`) como los 4 campos de auditoría (`createdBy`, `createdAt`, `updatedBy`, `updatedAt`).
- **Cumplimiento de observación C2 y `R-03`:** todas las entidades (`ParkingSpot`, `ParkingReservation`) y tablas PostgreSQL (`sedes`, `tarifas_dinamicas`, `plazas`, `reservas`) registran actor y fecha con datos sintéticos.
- **Preparación para `QA-03`:** la frontera `DomainEventPublisherPort` deja listo el punto de extensión para reintentos idempotentes, cola local o patrón *Transactional Outbox*.

### Costos o consecuencias negativas

- Requiere propagar el identificador del actor (`driver` / usuario autenticado) desde los adaptadores primarios hasta el dominio en todas las operaciones de escritura (`create`, `markAsReserved`).
- La versión inicial en rama `hexagonal` incluye `InMemoryDomainEventPublisher`; todavía no incluye el adaptador productivo hacia RabbitMQ.

### Riesgos y mitigaciones

| Riesgo | Mitigación / responsable |
|---|---|
| Pérdida de eventos si el proceso cae entre `COMMIT` en PostgreSQL y la publicación en RabbitMQ (*dual-write problem*, riesgo `QA-03`). | En la Iteración 2, implementar el adaptador productivo de `DomainEventPublisherPort` con patrón **Transactional Outbox** (guardar evento en tabla local dentro de la misma transacción SQL y despacharlo asíncronamente a RabbitMQ con reintentos e idempotencia) (Ivanna Mendoza). |
| Omisión de columnas de auditoría al añadir nuevas tablas para `CU-02`/`CU-03` (`estancias`). | Mantener como regla de revisión de `schema.sql` que toda tabla nueva incluya `creado_por`, `creado_en`, `actualizado_por`, `actualizado_en` (Ivanna Mendoza). |

---

## 5. Verificación y condiciones para revisar la decisión

- **Evidencia para comprobarla:**
  - Inspección de `src/domain/audit.ts`, `src/domain/reservation.ts` y `src/adapters/out/postgres/schema.sql`.
  - Pruebas en `tests/reservation.usecase.test.ts` y `tests/http.integration.test.ts` que comprueban la publicación de `Reserva_Realizada` y la coincidencia exacta de `createdBy`/`createdAt`/`updatedBy`/`updatedAt` tanto en la reserva como en la plaza reservada.
- **Resultado esperado:**
  - `100%` de entidades y tablas con los 4 campos de auditoría poblados con actores sintéticos (`R-03`).
  - `1` evento `Reserva_Realizada` publicado por cada reserva creada exitosamente.
- **Se revisará esta ADR si:**
  - En la Iteración 2 se adopta *Transactional Outbox* estricto que requiera pasar el contexto transaccional de BD al publicador o almacenar eventos en tabla `outbox_events` antes de emitirlos.

---

## 6. Trazabilidad y referencias

- **Driver(s):** `QA-03`, `QA-05`, `CU-01`, `CU-02`, `R-03` (Criterio 1 Parte 1 y Parte 2) y retroalimentación Criterio 2.
- **Sección de la iteración ADD:** [Secciones 1, 5 y 6 de `docs/add/iteracion-1.md`](../add/iteracion-1.md).
- **Archivos/código afectados o previstos:** `src/domain/audit.ts`, `src/domain/reservation.ts`, `src/application/ports/out/DomainEventPublisherPort.ts`, `src/adapters/out/memory/InMemoryDomainEventPublisher.ts`, `src/adapters/out/postgres/schema.sql`, `src/adapters/out/postgres/PostgresParkingSpotRepository.ts`, `src/adapters/out/postgres/PostgresReservationRepository.ts`.
- **Fuentes consultadas:** Richards, M., & Ford, N. (2020) *Fundamentals of Software Architecture*; Richardson, C. *Microservices Patterns (Transactional Outbox)*; retroalimentación docente Criterio 2 (`48/50`).
