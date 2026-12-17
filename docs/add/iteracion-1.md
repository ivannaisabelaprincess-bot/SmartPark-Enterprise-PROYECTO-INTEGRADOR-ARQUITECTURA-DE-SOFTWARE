# Criterio 3 · Registro de la primera iteración ADD

## Datos del equipo

- **Proyecto:** SmartPark Enterprise (Sistema Inteligente de Gestión de Estacionamientos Multi-Sede)
- **Integrantes:** Ivanna Amelia Mendoza Chávez (proyecto individual)
- **Repositorio y rama/commit:** `https://github.com/ivannaisabelaprincess-bot/SmartPark-Enterprise-PROYECTO-INTEGRADOR-ARQUITECTURA-DE-SOFTWARE.git` · rama `hexagonal` (rama base previa: `main` en commit `f9c698b`; el commit de esta entrega corresponde al que registra `docs/add/` y `docs/adr/`)
- **Fecha:** 2026-12-16
- **Iteración:** 1
- **Módulo o elemento seleccionado:** Sistema SmartPark Enterprise → Módulo Core de Reservas y Disponibilidad (`CU-01`)

---

## 1. Propósito y alcance de esta iteración

**¿Qué problema de diseño van a atender en esta iteración y qué parte del proyecto van a refinar?**

En esta primera iteración se atiende la descomposición del núcleo de **SmartPark Enterprise** para garantizar la consistencia transaccional y la exclusividad de reservas bajo concurrencia (`QA-02` / `R-01`), corrigiendo el acoplamiento entre lógica de negocio, HTTP y persistencia heredado del monolito en 3 capas (`main`).

- **Dentro del alcance:** desacoplar y estructurar el **Módulo Core de Reservas y Disponibilidad (`CU-01`)** mediante Arquitectura Hexagonal (`src/domain`, `src/application`, puertos `in`/`out`, adaptadores primarios/secundarios y `src/bootstrap`), incorporar metadatos obligatorios de auditoría (`createdBy`, `createdAt`, `updatedBy`, `updatedAt`) y definir el mecanismo de control de concurrencia y emisión desacoplada del evento `Reserva_Realizada`.
- **Fuera del alcance:** implementación de `CU-02` (check-in y caducidad `R-02`), `CU-03` (check-out y recargos), `CU-04` completo (administración de tarifas), capa de autenticación JWT (`QA-04`) y el despliegue de RabbitMQ en producción (`QA-03`), los cuales se abordarán en iteraciones posteriores.

---

## 2. Driver arquitectónico que guiará la iteración

- **ID y nombre del driver:** `QA-02 · Consistencia e Integridad` (enlazado directamente con la regla de negocio `R-01 · Exclusividad de reserva` y el caso de uso primario `CU-01 · Reservar espacio de parqueo`)
- **Tipo:** Atributo de calidad (con respaldo funcional en `CU-01` y regla de negocio `R-01`)
- **Fuente:** `F-01` (Operador de Estacionamientos — evitar sobreocupación de espacios) y `F-02` (Conductores Frecuentes — confirmación inmediata y confiable), registrados en el documento de *Criterio 1 · Parte 1 y Parte 2*.
- **Prioridad e importancia:** **Prioridad Crítica** (posición #1 en el Árbol de Utilidad de *Criterio 1 · Parte 2*: Importancia para el negocio **Alta**, Riesgo técnico **Alto**).
- **Riesgo o incertidumbre:** Ante picos de demanda simultánea, dos solicitudes concurrentes pueden leer una plaza como `DISPONIBLE` al mismo tiempo y confirmar reservas solapadas (*double-booking*). Además, existe tensión directa con `QA-01` (latencia `p95 ≤ 1.5 s`): un aislamiento demasiado rígido en toda la base de datos (`SERIALIZABLE`) degradaría el rendimiento.

### 2.1 Escenario de atributo de calidad (`QA-02`)

| Parte | Descripción |
|---|---|
| Fuente del estímulo | Dos o más conductores autenticados simultáneamente. |
| Estímulo | Intentan reservar exactamente la misma plaza de estacionamiento en el mismo milisegundo. |
| Artefacto | Capa de persistencia (PostgreSQL) y motor transaccional del dominio de reservas. |
| Entorno | Alta competencia por plazas en horarios de máxima ocupación de la sede. |
| Respuesta | El sistema aplica aislamiento estricto de transacciones, asigna la plaza al primer intento exitoso y rechaza limpiamente las peticiones colisionantes sugiriendo alternativas disponibles en la misma sede. |
| Medida de respuesta | **0 reservas duplicadas (*double-booking*)** en una prueba de estrés de **1,000 intentos concurrentes**. |

### 2.2 Requerimiento funcional y restricciones vinculadas (`CU-01`, `R-01`, `R-03`)

- **Caso de uso / regla / restricción:** `CU-01` (Reservar espacio de parqueo) sujeto a `R-01` (ninguna plaza puede asociarse a dos reservas confirmadas cuya franja horaria se solape) y `R-03` (uso exclusivo de datos sintéticos, sin datos personales reales).
- **Condiciones de aceptación o cumplimiento:** Al detectar traslape horario (`hasTimeOverlap`), la operación rechaza el registro con `ReservationOverlapError` (HTTP `409`) y devuelve plazas alternativas compatibles libres en la sede; toda entidad creada o actualizada registra usuario y marca temporal de auditoría.
- **Impacto arquitectónico:** Obliga a separar las reglas puras del dominio (`domain/reservation.ts`) del mecanismo transaccional concreto de persistencia (`PostgresReservationRepository` / `InMemoryReservationRepository`) mediante un puerto de salida.

### 2.3 ¿Por qué se toma este driver ahora?

`QA-02` es el único escenario clasificado con prioridad **Crítica** en el Árbol de Utilidad del proyecto. Una falla de consistencia rompe la promesa central de SmartPark Enterprise (garantizar un puesto libre al conductor y evitar sobrecupos al operador), generando pérdidas económicas y reclamos operativos inmediatos. Atender `QA-02` en la primera iteración también permite definir la frontera estructural entre dominio, aplicación y persistencia desde el inicio, resolviendo la observación del docente en el Criterio 2 (separar la lógica de negocio hacia `domain`, sacar el arranque del servidor de la capa de presentación y asegurar auditoría en todos los registros) antes de escalar hacia check-in/out (`CU-02`, `CU-03`) o mensajería (`QA-03`).

---

## 3. Elemento que se va a descomponer

- **Elemento elegido:** Sistema SmartPark Enterprise (versión monolítica en 3 capas de la rama `main`), específicamente el flujo central de consulta de disponibilidad y creación de reservas (`CU-01`).
- **Responsabilidad actual / situación inicial:** En la rama `main`, `src/application/parkService.ts` mezclaba validaciones de negocio, cálculo de tarifas y coordinación transaccional directamente sobre `src/persistence/parkRepository.ts`, mientras `src/presentation/server.ts` contenía el arranque del servidor Express y las tablas carecían de trazabilidad uniforme de usuario creador/actualizador.
- **Motivo para seleccionarlo en esta iteración:** Concentra el mayor riesgo técnico (`QA-02` en concurrencia y `QA-01` en latencia) y requería refactorización estructural hacia arquitectura hexagonal (`QA-05`) para poder probar las invariantes de negocio de forma aislada y evolucionar la persistencia o mensajería sin reescribir el núcleo.
- **Drivers asociados a este elemento:** `QA-02` (Crítica), `QA-01` (Alta), `QA-05` (Media), `CU-01`, `R-01`, `R-03`, además de la preparación de frontera de eventos para `QA-03` (`Reserva_Realizada`).

---

## 4. Concepto de diseño seleccionado

- **Patrón, táctica o principio que proponen:** **Arquitectura Hexagonal (Puertos y Adaptadores)** combinada con **Encapsulamiento de Invariantes en Modelo de Dominio** y **Control de Concurrencia mediante Bloqueo Pesimista Granular por Fila (`SELECT ... FOR UPDATE`) en el Adaptador de Persistencia**.
- **Cómo responde al driver:**
  1. **Aislamiento de invariantes (`domain`):** la función pura `hasTimeOverlap` y el constructor `buildReservation` validan `R-01`, compatibilidad de vehículo, periodo válido (`endsAt > startsAt`), franja pico y auditoría sin depender de Express ni PostgreSQL (`QA-05` y verificabilidad rápida con Vitest).
  2. **Serialización granular (`adapters/out/postgres`):** dentro de `PostgresReservationRepository.save`, la transacción bloquea únicamente la fila de la plaza involucrada (`SELECT id FROM plazas WHERE id = $1 FOR UPDATE`), verifica traslapes confirmados en ese rango y confirma la inserción (`COMMIT`). De este modo, las reservas sobre plazas distintas avanzan en paralelo (protegiendo `QA-01`), mientras que dos peticiones simultáneas sobre la misma plaza se serializan estrictamente (garantizando `0` duplicados para `QA-02`).
  3. **Inversión de dependencias (`ports/out`):** los casos de uso dependen de `ReservationRepositoryPort`, `ParkingSpotRepositoryPort`, `ClockPort`, `ReservationIdGeneratorPort` y `DomainEventPublisherPort`, permitiendo alternar entre `InMemory*` (pruebas unitarias rápidas) y `Postgres*` (persistencia transaccional) desde `src/bootstrap`.
- **Alternativa de diseño considerada:** Mantener la arquitectura en 3 capas de `main` con nivel de aislamiento `SERIALIZABLE` global en PostgreSQL, o implementar bloqueo optimista puro (`version`) con reintentos en la capa de aplicación (ver análisis detallado en [ADR-001](../adr/ADR-001-adopcion-arquitectura-hexagonal.md) y [ADR-002](../adr/ADR-002-estrategia-concurrencia-reservas.md)).
- **Compromiso o costo aceptado:** Mayor número de archivos e interfaces (`ports/in`, `ports/out`, `bootstrap`) respecto a un monolito simple de 3 capas, y necesidad de mantener consistencia entre las validaciones de aplicación/dominio y la restricción transaccional en PostgreSQL. Se acepta porque reduce el acoplamiento y protege el núcleo ante cambios futuros (`CU-02` a `CU-04`, RabbitMQ).

---

## 5. Diseño propuesto del módulo

- **Nombre del módulo:** `ModuloReservasYDisponibilidad` (núcleo hexagonal de reservas en `src/domain/`, `src/application/` y sus puertos/adaptadores para `CU-01`)
- **Responsabilidad principal (una frase):** Gestionar la consulta de plazas disponibles y el registro consistente y auditable de reservas (`CU-01`), garantizando la exclusividad horaria (`R-01`) y emitiendo el evento `Reserva_Realizada`.
- **Qué no es responsabilidad del módulo:**
  - No gestiona transporte HTTP, parseo de rutas ni códigos de estado (`src/adapters/in/http`).
  - No ejecuta sentencias SQL directas ni maneja pools de conexión en el dominio o casos de uso (`src/adapters/out/postgres`).
  - No implementa autenticación/autorización JWT (`QA-04`), check-in con tolerancia de 15 min (`CU-02`, `R-02`), check-out (`CU-03`) ni configuración de tarifas (`CU-04`).
  - No levanta el servidor HTTP (`src/main.ts` y `src/app.ts`).
- **Información o decisiones internas que oculta:**
  - Algoritmo de detección de traslapes horarios (`hasTimeOverlap`) y cálculo de multiplicador en franja pico (`isPeakTimeWindow`).
  - Motor de almacenamiento activo (`memory` vs `postgres` seleccionado vía `STORAGE_DRIVER` en `src/bootstrap`).
  - Estrategia SQL de bloqueo por fila (`SELECT ... FOR UPDATE`) y mapeo de columnas de auditoría (`creado_por`, `creado_en`, `actualizado_por`, `actualizado_en`).
  - Generación de UUIDs, códigos `SP-*` y obtención del reloj del sistema.

### Elementos internos que propone

| Elemento interno | Responsabilidad | Colabora con / depende de |
|---|---|---|
| `src/domain/` (`audit.ts`, `parkingSpot.ts`, `reservation.ts`) | Definir entidades (`ParkingSpot`, `ParkingReservation`), metadatos de auditoría, reglas puras (`hasTimeOverlap`, `isPeakTimeWindow`, `buildReservation`), errores de dominio y evento `Reserva_Realizada`. | No depende de ningún otro módulo interno ni de paquetes npm (núcleo puro). |
| `src/application/ports/in/` (`CreateReservationPort`, `ListAvailableSpotsPort`, `ListReservationsPort`) | Exponer contratos de entrada tipados para que cualquier adaptador primario invoque los casos de uso de `CU-01`. | Depende únicamente de tipos de `src/domain/`. |
| `src/application/ports/out/` (`ReservationRepositoryPort`, `ParkingSpotRepositoryPort`, `ClockPort`, `ReservationIdGeneratorPort`, `DomainEventPublisherPort`) | Invertir las dependencias hacia persistencia, reloj, generación de IDs y publicación de eventos. | Depende únicamente de tipos de `src/domain/`. |
| `src/application/use-cases/` (`CreateReservationUseCase`, `ListAvailableSpotsUseCase`, `ListReservationsUseCase`) | Validar entradas externas, verificar disponibilidad, calcular alternativas ante `R-01`, invocar al dominio, persistir la reserva, actualizar la plaza y publicar `Reserva_Realizada`. | Depende de `src/domain/`, `src/application/errors/` y `src/application/ports/` (`in` y `out`). |
| `src/adapters/out/` (`memory/`, `postgres/`, `system/`) | Implementar los puertos de salida en memoria (cero configuración para pruebas) o en PostgreSQL transaccional (`FOR UPDATE` + auditoría), además del reloj e IDs. | Depende de `src/application/ports/out/`, `src/domain/` y librerías de infraestructura (`pg`, `node:crypto`). |
| `src/adapters/in/http/` (`ReservationController`, `reservationRoutes`, `parkingSpotRoutes`) | Traducir solicitudes/respuestas HTTP Express y mapear errores de dominio/aplicación a códigos `400`, `404`, `409` y `500`. | Depende de `src/application/ports/in/`, errores de aplicación/dominio y `express`. |
| `src/bootstrap/createReservationController.ts` y `src/app.ts` / `src/main.ts` | Ensamblar dependencias según `STORAGE_DRIVER` (`memory` o `postgres`), construir la app Express y arrancar el servidor HTTP fuera de `adapters/in`. | Depende de todos los puertos/adaptadores concretos únicamente en la raíz de composición. |

### 5.1 Interfaz y colaboración

- **Operaciones o eventos que expone:**
  - `CreateReservationPort.execute(input: CreateReservationInput): Promise<CreateReservationResult>` — valida datos, verifica `R-01`, crea reserva auditable, marca plaza como `RESERVADA` si estaba `DISPONIBLE` y publica el evento `Reserva_Realizada`.
  - `ListAvailableSpotsPort.execute(query?: ListAvailableSpotsQuery): Promise<ParkingSpot[]>` — consulta plazas filtrando por `siteId`, `vehicleType` y disponibilidad libre en `[startsAt, endsAt]`.
  - `ListReservationsPort.execute(filter?: ListReservationsFilter): Promise<ParkingReservation[]>` — lista reservas filtradas por sede o plaza.
  - Evento de dominio emitido: `ReservationCreatedEvent` (`eventName: "Reserva_Realizada"`).
- **Datos de entrada y salida:**
  - *Entrada (`CreateReservationInput`)*: `parkingSpotId` (entero positivo), `driver` (identificador sintético de actor, p. ej. `"conductor.demo"` según `R-03`), `vehiclePlate` (texto normalizado a mayúsculas), `vehicleType` (`"AUTO" | "MOTO"`), `startsAt` y `endsAt` (cadenas ISO-8601 con zona horaria).
  - *Salida (`CreateReservationResult`)*: objeto `ParkingReservation` (incluye `appliedBaseRate`, `appliedMultiplier`, `status: "CONFIRMADA"` y `audit`) más `domainEvent` (`Reserva_Realizada`). Ante conflicto `R-01`, emite `ReservationOverlapError` con `suggestedAlternatives: ParkingSpot[]`.
- **Dependencias permitidas:**
  - `adapters/in/http` → `application/ports/in`, `application/errors`, `domain` (solo tipos/errores).
  - `application/use-cases` → `application/ports/in`, `application/ports/out`, `application/errors`, `domain`.
  - `adapters/out/*` → `application/ports/out`, `domain`, librerías de infraestructura (`pg`, `node:crypto`).
  - `bootstrap` → `application/use-cases`, `adapters/in/http`, `adapters/out/*` (raíz de composición).
- **Dependencias que deben evitarse (validadas con `dependency-cruiser`):**
  - `domain` NO puede importar `application`, `adapters`, `bootstrap`, `express`, `pg` ni `dotenv`.
  - `application` NO puede importar `adapters`, `bootstrap`, `app.ts`, `main.ts`, `express`, `pg` ni `dotenv`.
  - `adapters/in` NO puede importar `adapters/out` ni `bootstrap`.
  - `adapters/out` NO puede importar `adapters/in` ni `bootstrap`.
  - Cero dependencias circulares en todo `src/`.
- **Flujo principal de colaboración (`CU-01` — Crear reserva):**
  1. `main.ts` inicia la app creada por `app.ts`, que obtiene `ReservationController` desde `bootstrap/createReservationController.ts`.
  2. El cliente envía `POST /api/reservations`; `reservationRoutes` delega en `ReservationController.create`.
  3. `ReservationController` normaliza el cuerpo en `CreateReservationInput` e invoca `CreateReservationPort.execute(...)` (`CreateReservationUseCase`).
  4. `CreateReservationUseCase` valida formato/tipos y rango (`startsAt < endsAt`), consulta la plaza mediante `ParkingSpotRepositoryPort.findById` y comprueba reservas confirmadas existentes mediante `ReservationRepositoryPort.findConfirmedBySpot` + `hasTimeOverlap` (`domain`).
  5. Si hay traslape (`R-01`), consulta plazas compatibles y reservas solapadas en esa franja y lanza `ReservationOverlapError` con `suggestedAlternatives`, que el controlador traduce a `HTTP 409`.
  6. Si no hay traslape, obtiene hora actual (`ClockPort.now`) e identificadores (`ReservationIdGeneratorPort`), y delega en `buildReservation` (`domain`) para construir la reserva con tarifa pico y `AuditMetadata`, más el evento `Reserva_Realizada`.
  7. `ReservationRepositoryPort.save` persiste la reserva (en `PostgresReservationRepository`, dentro de transacción `BEGIN` + `SELECT ... FOR UPDATE` sobre la plaza + re-verificación de traslape + `COMMIT`); luego actualiza la plaza vía `ParkingSpotRepositoryPort.markAsReserved` si estaba `DISPONIBLE`.
  8. `DomainEventPublisherPort.publish` publica `Reserva_Realizada` y el controlador responde `HTTP 201` con `{ reservation, domainEvent }`.

### 5.2 Representación gráfica del módulo y dependencias

> **Leyenda de flechas:** `A --> B` significa **"A importa o depende de B"** (verificable automáticamente con `npm run architecture:graph`, cuyo resultado reside en [docs/dependency-graph.dot](../dependency-graph.dot) y exportado en [docs/dependency-graph-graphviz.svg](../dependency-graph-graphviz.svg)).

```mermaid
flowchart LR
  Main["src/main.ts / app.ts"] --> Bootstrap["src/bootstrap"]
  Main --> HttpIn["src/adapters/in/http"]
  Bootstrap --> HttpIn
  Bootstrap --> UseCases["src/application/use-cases"]
  Bootstrap --> OutMem["src/adapters/out/memory"]
  Bootstrap --> OutPg["src/adapters/out/postgres"]
  Bootstrap --> OutSys["src/adapters/out/system"]

  HttpIn --> PortsIn["src/application/ports/in"]
  UseCases --> PortsIn
  UseCases --> PortsOut["src/application/ports/out"]
  UseCases --> Domain["src/domain (Puro)"]

  PortsIn --> Domain
  PortsOut --> Domain
  OutMem --> PortsOut
  OutPg --> PortsOut
  OutSys --> PortsOut
  OutMem --> Domain
  OutPg --> Domain
```

---

## 6. Verificación del driver y refinamiento

- **¿Cómo comprobarían que el diseño responde al driver?**
  1. **Verificación de fronteras hexagonales:** ejecutar `npm run architecture:check` (`dependency-cruiser`) y `npm run typecheck` para demostrar 0 violaciones de capas ni dependencias circulares.
  2. **Pruebas unitarias y de integración HTTP automatizadas:** ejecutar `npm test` (`vitest run`) para validar `CU-01`, `R-01`, cálculo de tarifa pico, auditoría y retorno `409 Conflict` con alternativas.
  3. **Prueba de estrés de concurrencia (`QA-02` + `QA-01`):** ejecutar un script de carga con `k6` lanzando **1,000 intentos concurrentes** sobre la misma plaza y sede contra `STORAGE_DRIVER=postgres`.
- **Medida o evidencia esperada:**
  - `npm run architecture:check` → `0` errores de violación arquitectónica.
  - `npm test` → `100%` de pruebas aprobadas sin errores.
  - Prueba de estrés `k6` contra PostgreSQL → **`0` reservas duplicadas (*double-booking*)** para la misma plaza/rango (`QA-02`), al menos **1 reserva `201`** y las colisionantes rechazadas con **`409 Conflict`**, manteniendo latencia **`p95 ≤ 1.5 s`** y tasa de error técnico `< 1%` (`QA-01`).
- **Restricciones convertidas en reglas para el módulo:**
  - `R-01`: Toda inserción en `PostgresReservationRepository.save` debe revalidar traslapes bajo bloqueo de fila `FOR UPDATE` sobre `plazas` (no basta la validación previa en memoria).
  - `R-03`: Prohibido registrar datos personales reales; todo registro de prueba/semilla usa identificadores sintéticos (`conductor.demo`, `system.seed`).
  - **Regla de auditoría (retroalimentación C2):** Ninguna entidad de dominio o tabla SQL puede persistirse sin `createdBy`, `createdAt`, `updatedBy` y `updatedAt`.
  - **Regla de frontera (`.dependency-cruiser.cjs`):** `src/domain` y `src/application` no importan `express`, `pg` ni `adapters/*`.
- **Riesgos o preguntas que quedan abiertos:**
  - Cuando el bloqueo `FOR UPDATE` en PostgreSQL rechaza una colisión concurrente dentro de `PostgresReservationRepository.save`, este lanza `ReservationOverlapError` con `suggestedAlternatives: []`; queda por evaluar si en alta contención conviene reconsultar alternativas tras el `ROLLBACK` antes de responder el `409`.
  - Falta ejecutar en un entorno con PostgreSQL activo el script de carga `k6` de 1,000 peticiones para confirmar empíricamente el umbral `p95 ≤ 1.5 s` (`QA-01`) junto al bloqueo granular.
- **¿Qué elemento requiere otra iteración y por qué?:**
  - **Módulo de Control de Estancias (`CU-02` Check-in con `R-02` de 15 min y `CU-03` Check-out) + Adaptador Asíncrono de Eventos (`QA-03`):** requiere una Iteración 2 para diseñar el consumidor resiliente sobre RabbitMQ (con idempotencia y reintentos < 30 s) y el proceso programado que expira reservas tras 15 minutos, además del **Módulo de Control de Acceso / JWT (`QA-04`)** para autorizar propietarios de reservas.

---

## 7. Resumen de la iteración

En esta primera iteración del método ADD se tomó como guía el driver prioritario **`QA-02` (Consistencia e Integridad)** —único escenario de prioridad **Crítica** en el Árbol de Utilidad, directamente vinculado con la regla **`R-01`** y el caso de uso **`CU-01`**— para descomponer el monolito en 3 capas de SmartPark Enterprise hacia el **Módulo Core de Reservas y Disponibilidad**. Aplicando **Arquitectura Hexagonal (Puertos y Adaptadores)**, se aislaron las invariantes de negocio (`hasTimeOverlap`, tarifa pico y auditoría obligatoria) dentro de `src/domain`, se definieron casos de uso y puertos `in`/`out` en `src/application`, y se delegó el control transaccional concurrente al adaptador `PostgresReservationRepository` mediante bloqueo pesimista granular por fila (`SELECT ... FOR UPDATE`), evitando el bloqueo global `SERIALIZABLE` para no penalizar `QA-01`. La adherencia al diseño se verifica mediante reglas automatizadas en `dependency-cruiser`, pruebas de unidad e integración en `Vitest` y una prueba de estrés concurrente en `k6` con umbral de `0` reservas duplicadas en `1,000` intentos.

---

## 8. Trazabilidad

| Driver (ID) | Decisión de diseño | Módulo / interfaz afectada | ADR que la registra | Evidencia de verificación |
|---|---|---|---|---|
| `QA-05`, `QA-02`, `R-03` | Adoptar Arquitectura Hexagonal (Puertos y Adaptadores) separando `domain`, `application`, `adapters` y `bootstrap` | `ModuloReservasYDisponibilidad` (`src/domain/`, `src/application/ports/*`, `src/bootstrap/`) | [ADR-001](../adr/ADR-001-adopcion-arquitectura-hexagonal.md) | `npm run architecture:check` (`0` violaciones), `npm run typecheck`, `npm test` |
| `QA-02`, `QA-01`, `R-01`, `CU-01` | Controlar concurrencia de reservas mediante bloqueo pesimista granular por plaza (`FOR UPDATE`) + validación `hasTimeOverlap` | `ReservationRepositoryPort`, `PostgresReservationRepository.save`, `domain/reservation.ts` | [ADR-002](../adr/ADR-002-estrategia-concurrencia-reservas.md) | Pruebas `Vitest` de traslape (`409`) y prueba de estrés `k6` (`0` duplicados en `1,000` intentos, `p95 ≤ 1.5 s`) |
| `QA-03`, `QA-05`, `CU-01`, `R-03` | Desacoplar eventos de dominio mediante `DomainEventPublisherPort` y exigir `AuditMetadata` en todo registro | `DomainEventPublisherPort`, `InMemoryDomainEventPublisher`, `domain/audit.ts`, `schema.sql` | [ADR-003](../adr/ADR-003-desacoplamiento-eventos-y-auditoria.md) | Verificación de emisión `Reserva_Realizada` y campos `audit` en `Vitest`; columnas de auditoría en `schema.sql` |
