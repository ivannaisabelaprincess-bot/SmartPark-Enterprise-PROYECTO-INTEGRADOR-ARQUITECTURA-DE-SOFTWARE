# Plantilla · Registro de decisión arquitectónica (ADR)

## ADR-001: Adoptar Arquitectura Hexagonal (Puertos y Adaptadores) para el núcleo de SmartPark Enterprise

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Responsables:** Ivanna Amelia Mendoza Chávez
- **Iteración ADD relacionada:** [docs/add/iteracion-1.md](../add/iteracion-1.md)
- **Módulo(s) relacionado(s):** `ModuloReservasYDisponibilidad` (`src/domain/`, `src/application/`, `src/adapters/`, `src/bootstrap/`)
- **Drivers relacionados:** `QA-05` (Modificabilidad y Extensibilidad), `QA-02` (Consistencia e Integridad), `CU-01` (Reservar espacio de parqueo), `R-01`, `R-03`

---

## 1. Contexto

### Problema que requiere una decisión

En la entrega previa del Criterio 2 (rama `main`), SmartPark Enterprise operaba como un monolito en 3 capas (`src/presentation/`, `src/application/`, `src/persistence/`). Aunque cumplía las funcionalidades base, la evaluación docente señaló un acoplamiento estructural importante: las reglas de negocio no estaban aisladas en un núcleo `domain`, el archivo de arranque del servidor HTTP convivía dentro de la capa de presentación (`server.ts`) y la persistencia requería trazabilidad de auditoría uniforme. Además, el sistema debe evolucionar hacia nuevos flujos (`CU-02` a `CU-04`), soporte de pruebas automatizadas sin base de datos y futura integración asíncrona (`QA-03` con RabbitMQ) sin romper el dominio.

### Drivers y restricciones

- **`QA-05` (Modificabilidad y Extensibilidad):** incorporar o ajustar reglas de negocio/tarifas y adaptadores en `≤ 1 día hábil` sin alterar capas de transporte o persistencia.
- **`QA-02` (Consistencia e Integridad):** proteger la invariante `R-01` (cero traslapes horarios) en el núcleo del negocio independientemente de cómo lleguen o se almacenen los datos.
- **`R-03` (Restricción técnica):** trabajar con datos sintéticos y permitir pruebas automatizadas reproducibles sin exponer credenciales reales ni depender de BD externa en CI/pruebas unitarias.
- **Retroalimentación del Criterio 2:** aislar la lógica de dominio en `src/domain/`, sacar el arranque del servidor de la capa de presentación y garantizar auditoría en todos los registros.

### Consecuencia de no decidir

Si no se define una frontera arquitectónica explícita, los casos de uso seguirán acoplados a Express y a consultas SQL concretas en PostgreSQL; cada cambio de infraestructura (como pasar de memoria a PostgreSQL o conectar RabbitMQ en `QA-03`) obligará a modificar lógica de negocio y dificultará las pruebas automatizadas.

---

## 2. Alternativas consideradas

| Alternativa | Cómo funcionaría | Ventajas respecto a los drivers | Costos, riesgos o límites |
|---|---|---|---|
| **A. Mantener el monolito en 3 capas (`main`)** | `routes.ts` llama a `parkService.ts` y este importa directamente `parkRepository.ts` (`pg`). | Menor cantidad de archivos e interfaces; curva de aprendizaje mínima. | Viola el aislamiento del dominio (`QA-05`), dificulta pruebas sin mocks de módulo (`vi.mock`), acopla `CU-01` a PostgreSQL y mantiene la deuda señalada en C2. |
| **B. Arquitectura Hexagonal (Puertos y Adaptadores) en monolito modular (`hexagonal`)** | `src/domain` contiene entidades y reglas puras; `src/application` define casos de uso y puertos `in`/`out`; `src/adapters` implementa HTTP, memoria y PostgreSQL; `src/bootstrap` ensambla todo y `src/main.ts` arranca el servidor. | Satisface `QA-05` al aislar reglas (`R-01`, tarifa pico) y permitir intercambiar `memory` / `postgres` vía `STORAGE_DRIVER`; facilita pruebas deterministas de `QA-02` y cumple exactamente la corrección de C2. | Introduce mayor número de archivos e interfaces (`ports/in`, `ports/out`) y exige disciplina para no filtrar imports de infraestructura hacia `domain` o `application`. |
| **C. Microservicios independientes desde la iteración 1** | Separar reservas, plazas, tarifas y auditoría en servicios HTTP/gRPC con bases de datos propias desde el inicio. | Despliegue independiente por dominio acotado y aislamiento físico temprano. | Sobredimensionado para el equipo individual y el estado actual del proyecto; multiplica la latencia de red (`QA-01`), la complejidad de consistencia distribuida (`QA-02`) y el costo operativo. |

---

## 3. Decisión

**Se decide:** Adoptar la **Alternativa B — Arquitectura Hexagonal (Puertos y Adaptadores) sobre un monolito modular en TypeScript/Node.js**.

**Justificación:** Esta opción responde directamente a `QA-05` al desacoplar las reglas puras del dominio (`R-01`, compatibilidad de vehículo, franja pico y auditoría) de Express y PostgreSQL, permitiendo probar todo `CU-01` en memoria sin infraestructura externa (`R-03`) y validar reglas de frontera automáticamente mediante `dependency-cruiser`. Al mismo tiempo, evita la complejidad prematura y las fallas de red entre procesos de los microservicios (Alternativa C), preservando transacciones locales ACID para `QA-02` y latencia baja para `QA-01`. El costo adicional de mantener interfaces `ports/in` y `ports/out` es razonable y acotado.

---

## 4. Consecuencias

### Positivas

- **`QA-05` (Modificabilidad):** cambiar entre almacenamiento `memory` y `postgres` (o añadir un adaptador RabbitMQ futuro) ocurre en `src/adapters/out` y `src/bootstrap`, sin tocar `src/domain` ni `src/application`.
- **`QA-02` y testabilidad:** los invariantes de negocio (`hasTimeOverlap`, `buildReservation`) se prueban de forma determinista con `InMemory*`, `ClockPort` y `ReservationIdGeneratorPort`.
- **Corrección integral de C2:** `src/main.ts` y `src/app.ts` quedan fuera de `src/adapters/in/http/`, dejando los controladores enfocados únicamente en HTTP.

### Costos o consecuencias negativas

- Incremento en la cantidad de archivos y contratos explícitos (`ports/in`, `ports/out`, mapeos entre filas SQL y entidades de dominio).
- Requiere mantener un ensamblador centralizado (`src/bootstrap/createReservationController.ts`) y reglas de linter arquitectónico para evitar atajos entre capas.

### Riesgos y mitigaciones

| Riesgo | Mitigación / responsable |
|---|---|
| Un desarrollador importa `express`, `pg` o un adaptador directamente dentro de `src/domain` o `src/application`. | Configurar reglas estrictas en `.dependency-cruiser.cjs` (`domain-must-be-pure`, `application-must-not-depend-on-adapters-or-bootstrap`) y ejecutar `npm run architecture:check` antes de cada commit (Ivanna Mendoza). |
| Divergencia de comportamiento entre los adaptadores `memory` y `postgres` (p. ej. al validar concurrencia). | Compartir exactamente la misma suite de pruebas de casos de uso e integración HTTP y documentar las garantías transaccionales en [ADR-002](./ADR-002-estrategia-concurrencia-reservas.md) (Ivanna Mendoza). |

---

## 5. Verificación y condiciones para revisar la decisión

- **Evidencia para comprobarla:**
  - Ejecución de `npm run architecture:check` y generación del grafo `docs/dependency-graph.dot` con `dependency-cruiser`.
  - Ejecución de `npm run typecheck` y `npm test` (`Vitest`) en `memory`.
- **Resultado esperado:**
  - `0` violaciones de fronteras hexagonales y `0` ciclos en el grafo de dependencias.
  - `100%` de pruebas unitarias y de integración HTTP aprobadas sin requerir PostgreSQL en ejecución.
- **Se revisará esta ADR si:**
  - El equipo crece a múltiples equipos independientes que necesiten desplegar `CU-01`, `CU-02/03` y tarifas por separado (evaluando extracción a microservicios).
  - La carga sobre un único proceso Node.js excede la capacidad vertical proyectada y exige escalar consumidores asíncronos en procesos separados.

---

## 6. Trazabilidad y referencias

- **Driver(s):** `QA-05`, `QA-02`, `CU-01`, `R-01`, `R-03` (Criterio 1 Parte 1 y Parte 2).
- **Sección de la iteración ADD:** [Secciones 3, 4 y 5 de `docs/add/iteracion-1.md`](../add/iteracion-1.md).
- **Archivos/código afectados o previstos:** `src/domain/*`, `src/application/ports/*`, `src/application/use-cases/*`, `src/adapters/*`, `src/bootstrap/createReservationController.ts`, `src/app.ts`, `src/main.ts`, `.dependency-cruiser.cjs`.
- **Fuentes consultadas:** Martin, R. C. (2017) *Clean Architecture*; Cockburn, A. (2005) *Hexagonal Architecture (Ports and Adapters)*; retroalimentación docente Criterio 2 (`48/50`).
