# Plantilla · Registro de decisión arquitectónica (ADR)

## ADR-002: Controlar la concurrencia en reservas mediante bloqueo pesimista granular por plaza (`SELECT ... FOR UPDATE`) y validación de dominio `R-01`

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Responsables:** Ivanna Amelia Mendoza Chávez
- **Iteración ADD relacionada:** [docs/add/iteracion-1.md](../add/iteracion-1.md)
- **Módulo(s) relacionado(s):** `ModuloReservasYDisponibilidad` (`PostgresReservationRepository`, `CreateReservationUseCase`, `src/domain/reservation.ts`)
- **Drivers relacionados:** `QA-02` (Consistencia e Integridad — Crítica), `QA-01` (Desempeño / Latencia — Alta), `R-01` (Exclusividad de reserva), `CU-01`

---

## 1. Contexto

### Problema que requiere una decisión

En el flujo `CU-01` (*Reservar espacio de parqueo*), dos o más conductores pueden solicitar la misma plaza en el mismo rango horario y en el mismo milisegundo durante horas pico. Si la verificación de traslapes (`hasTimeOverlap`) se ejecuta únicamente leyendo reservas previas antes de insertar, una condición de carrera (*race condition*) permitiría que ambas transacciones pasen la validación e inserten dos reservas confirmadas solapadas (*double-booking*). En el análisis de tensiones de *Criterio 1 · Parte 2* (sección 6.1) quedó abierta la decisión entre aislamiento `SERIALIZABLE` y bloqueo optimista u otra estrategia transaccional que proteja `QA-02` sin degradar `QA-01`.

### Drivers y restricciones

- **`QA-02` (Prioridad Crítica):** exige `0` reservas duplicadas (*double-booking*) bajo `1,000` intentos concurrentes en horarios de máxima ocupación (`R-01`).
- **`QA-01` (Prioridad Alta):** exige latencia `p95 ≤ 1.5 s` y tasa de error técnico `< 1%` bajo `60` usuarios concurrentes (`10,000` registros), sin bloquear consultas de disponibilidad ni reservas en otras plazas.
- **`CU-01` / `R-01`:** cuando existe traslape, el sistema debe rechazar limpiamente la petición colisionante (HTTP `409`) y sugerir plazas alternativas libres.

### Consecuencia de no decidir

Sin una estrategia explícita de control de concurrencia en el adaptador de persistencia, el sistema quedaría expuesto a reservas duplicadas en PostgreSQL bajo carga real (`QA-02`) o sufriría caídas de rendimiento y errores de serialización masivos (`QA-01`) si se aplicara un bloqueo global de tabla.

---

## 2. Alternativas consideradas

| Alternativa | Cómo funcionaría | Ventajas respecto a los drivers | Costos, riesgos o límites |
|---|---|---|---|
| **A. Nivel de aislamiento `SERIALIZABLE` en toda la transacción** | PostgreSQL ejecuta cada transacción bajo aislamiento `SERIALIZABLE`; si detecta conflictos de lectura/escritura sobre el rango de reservas, aborta con error `40001` y la aplicación debe reintentar. | Garantiza integridad estricta (`QA-02`) sin cambiar el esquema de tablas. | Penaliza fuertemente el rendimiento (`QA-01`) en alta concurrencia por aborts en cascada (*serialization failures*) incluso entre operaciones cercanas y obliga a implementar lógica compleja de reintentos. |
| **B. Bloqueo Optimista puro (`version` en fila de plaza + reintentos)** | Se añade columna `version` en `plazas` o detección al `UPDATE`; si dos hilos leen la misma versión, el segundo falla al actualizar y el caso de uso reintenta o devuelve conflicto. | Sin bloqueos de lectura durante la validación previa; buena latencia cuando hay baja contención (`QA-01`). | En colisión extrema sobre una misma plaza (`1,000` intentos simultáneos), genera ráfagas de fallos y reintentos; además, si una plaza tiene dos reservas en horarios *no* solapados en el mismo día, bloquear por `version` de la fila `plazas` rechazaría innecesariamente reservas válidas en franjas distintas. |
| **C. Bloqueo Pesimista granular por fila de plaza (`SELECT ... FOR UPDATE`) + re-verificación de traslape `R-01`** | Dentro de una transacción (`BEGIN`), `PostgresReservationRepository.save` ejecuta `SELECT id FROM plazas WHERE id = $1 FOR UPDATE`, re-consulta reservas confirmadas solapadas para esa plaza (`hora_inicio < $3 AND hora_fin > $2`), inserta si está libre o lanza `ReservationOverlapError` haciendo `ROLLBACK`. | Garantiza **0 duplicados** (`QA-02`) serializando *únicamente* las peticiones dirigidas al mismo `plaza_id`; permite paralelismo completo entre distintas plazas protegiendo `QA-01` y mantiene las reglas puras en `domain/reservation.ts`. | Introduce espera secuencial corta solo cuando múltiples clientes compiten por la *misma* plaza; requiere mantener la lógica transaccional encapsulada en el adaptador PostgreSQL. |

---

## 3. Decisión

**Se decide:** Adoptar la **Alternativa C — Bloqueo Pesimista granular por fila de plaza (`SELECT ... FOR UPDATE`) en `PostgresReservationRepository.save` combinado con la validación pura `hasTimeOverlap` en `src/domain/reservation.ts`**.

**Justificación:** Esta decisión resuelve la tensión entre `QA-02` (Crítica) y `QA-01` (Alta) identificada en *Criterio 1 · Parte 2*: serializa con certeza matemática los intentos simultáneos sobre una misma plaza (`0` *double-booking* para `QA-02`), mientras que las solicitudes sobre plazas distintas o consultas de disponibilidad (`ListAvailableSpotsUseCase`) no quedan bloqueadas entre sí (`QA-01`). Asimismo, a diferencia del bloqueo optimista por versión de plaza, permite que dos conductores reserven la misma plaza en **horarios no solapados** sin falsos conflictos, y evita los aborts masivos de `SERIALIZABLE`. Se acepta una breve contención localizada únicamente cuando varios usuarios compiten por exactamente la misma plaza, un compromiso razonable frente al impacto económico de un sobrecupo.

---

## 4. Consecuencias

### Positivas

- **`QA-02` y `R-01`:** elimina condiciones de carrera al revalidar el traslape dentro de la sección crítica protegida por `FOR UPDATE`.
- **`QA-01`:** mantiene alto paralelismo entre plazas diferentes y aprovecha el índice compuesto `idx_reservas_plaza_estado_rango` en `schema.sql`.
- **Coherencia hexagonal:** el caso de uso (`CreateReservationUseCase`) no contiene SQL ni conoce `FOR UPDATE`; el detalle vive encapsulado en `src/adapters/out/postgres/PostgresReservationRepository.ts`.

### Costos o consecuencias negativas

- Las peticiones simultáneas exactas sobre el mismo `plaza_id` esperan brevemente el turno del candado de fila antes de recibir `201` o `409`.
- Cuando la colisión ocurre *después* de la pre-lectura inicial del caso de uso (justo entre transacciones simultáneas), el error lanzado desde `PostgresReservationRepository.save` aún no incluye `suggestedAlternatives` precalculadas (devuelve lista vacía salvo reconsulta).

### Riesgos y mitigaciones

| Riesgo | Mitigación / responsable |
|---|---|
| Posibles *deadlocks* si en el futuro una transacción bloquea múltiples plazas en distinto orden. | Mantener bloqueo sobre una sola plaza por reserva (`CU-01`) o imponer orden ascendente por `plaza_id` si se agregan reservas múltiples; configurar `lock_timeout` en PostgreSQL (Ivanna Mendoza). |
| Degradación de latencia `p95` si miles de usuarios atacan una única plaza popular. | Configurar pool acotado en `db.ts`, índice `idx_reservas_plaza_estado_rango` y verificar el umbral `p95 ≤ 1.5 s` con prueba `k6` (Ivanna Mendoza). |
| Colisión exacta en `save()` retorna `suggestedAlternatives: []` en el `409`. | En una mejora menor del caso de uso, capturar `ReservationOverlapError` de `save()` y consultar alternativas libres fuera de la transacción abortada antes de responder al controlador (Ivanna Mendoza). |

---

## 5. Verificación y condiciones para revisar la decisión

- **Evidencia para comprobarla:**
  - Pruebas automatizadas en `tests/reservation.usecase.test.ts` y `tests/http.integration.test.ts` verificando rechazo `409 ReservationOverlapError` ante rangos solapados.
  - Prueba de estrés `k6` ejecutando `1,000` solicitudes concurrentes contra `STORAGE_DRIVER=postgres` sobre la misma plaza.
- **Resultado esperado:**
  - `0` reservas confirmadas solapadas en la tabla `reservas` (`QA-02`).
  - Latencia `p95 ≤ 1.5 s` y `< 1%` de errores técnicos inesperados (`5xx`) bajo `60` usuarios concurrentes (`QA-01`).
- **Se revisará esta ADR si:**
  - La prueba `k6` muestra que la contención por `FOR UPDATE` eleva `p95` por encima de `1.5 s`.
  - Se introduce particionamiento o sharding de base de datos entre múltiples nodos donde `FOR UPDATE` local no alcance.

---

## 6. Trazabilidad y referencias

- **Driver(s):** `QA-02`, `QA-01`, `R-01`, `CU-01` (Criterio 1 Parte 1 y Parte 2, sección 6.1).
- **Sección de la iteración ADD:** [Secciones 2, 4 y 6 de `docs/add/iteracion-1.md`](../add/iteracion-1.md).
- **Archivos/código afectados o previstos:** `src/domain/reservation.ts`, `src/application/use-cases/CreateReservationUseCase.ts`, `src/adapters/out/postgres/PostgresReservationRepository.ts`, `src/adapters/out/postgres/schema.sql`.
- **Fuentes consultadas:** PostgreSQL Documentation (*Explicit Locking — Row-Level Locks `FOR UPDATE`*); Bass, Clements & Kazman (2012) *Software Architecture in Practice*.
