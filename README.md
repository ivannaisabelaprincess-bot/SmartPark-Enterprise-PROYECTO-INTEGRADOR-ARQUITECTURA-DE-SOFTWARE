# SmartPark Enterprise — Arquitectura Hexagonal (Primer Flujo: CU-01)

Implementación del primer flujo vertical de **SmartPark Enterprise** (**CU-01: Consultar disponibilidad y reservar espacio de parqueo**) bajo **Arquitectura Hexagonal (Puertos y Adaptadores)** con **Node.js, TypeScript y Express 5**.

> La versión monolítica en capas del criterio anterior se mantiene intacta en la rama `main`. Esta rama (`hexagonal`) implementa la migración limpia a arquitectura hexagonal.

---

## Estructura del proyecto

```text
src/
├── domain/                          # Núcleo puro de negocio (sin Express ni BD)
│   ├── audit.ts                     # Metadatos de auditoría (createdBy, createdAt, updatedBy, updatedAt)
│   ├── parkingSpot.ts               # Entidad plaza, reglas de tipo de vehículo y franja pico
│   └── reservation.ts               # Entidad reserva, regla R-01 (no traslape) y evento Reserva_Realizada
├── application/
│   ├── errors/
│   │   └── InvalidCreateReservationInputError.ts
│   ├── ports/
│   │   ├── in/                      # Puertos de entrada (contratos de casos de uso)
│   │   │   ├── CreateReservationPort.ts
│   │   │   ├── ListAvailableSpotsPort.ts
│   │   │   └── ListReservationsPort.ts
│   │   └── out/                     # Puertos de salida (dependencias invertidas)
│   │       ├── ClockPort.ts
│   │       ├── DomainEventPublisherPort.ts
│   │       ├── ParkingSpotRepositoryPort.ts
│   │       ├── ReservationIdGeneratorPort.ts
│   │       └── ReservationRepositoryPort.ts
│   └── use-cases/                   # Implementación de casos de uso
│       ├── CreateReservationUseCase.ts
│       ├── ListAvailableSpotsUseCase.ts
│       └── ListReservationsUseCase.ts
├── adapters/
│   ├── in/http/                     # Adaptadores primarios (Express HTTP)
│   │   ├── ReservationController.ts
│   │   ├── parkingSpotRoutes.ts
│   │   └── reservationRoutes.ts
│   └── out/                         # Adaptadores secundarios (persistencia y sistema)
│       ├── memory/                  # Adaptadores en memoria (por defecto, cero configuración)
│       │   ├── InMemoryDomainEventPublisher.ts
│       │   ├── InMemoryParkingSpotRepository.ts
│       │   └── InMemoryReservationRepository.ts
│       ├── postgres/                # Adaptadores PostgreSQL opcionales (STORAGE_DRIVER=postgres)
│       │   ├── PostgresParkingSpotRepository.ts
│       │   ├── PostgresReservationRepository.ts
│       │   ├── db.ts
│       │   └── schema.sql           # Todas las tablas incluyen columnas de auditoría
│       └── system/
│           ├── CryptoReservationIdGenerator.ts
│           └── SystemClock.ts
├── bootstrap/
│   └── createReservationController.ts  # Composición e inyección de dependencias
├── app.ts                           # Construcción de la aplicación Express
└── main.ts                          # Punto de arranque del servidor (fuera de adapters/in)
```

---

## Correcciones aplicadas respecto a la entrega anterior

1. **Separación estricta de lógica de negocio en `src/domain`:** las entidades, validaciones de periodo, compatibilidad de vehículo, franja tarifaria pico y regla **R-01** (`hasTimeOverlap`, `ReservationOverlapError`) viven exclusivamente en `src/domain`, sin dependencias de infraestructura.
2. **Arranque del servidor fuera de presentación:** `src/main.ts` y `src/app.ts` están en la raíz de `src/`, dejando en `src/adapters/in/http` únicamente controladores y rutas HTTP.
3. **Auditoría en todos los registros:** todos los registros del dominio (`ParkingSpot`, `ParkingReservation`) y todas las tablas del esquema PostgreSQL (`sedes`, `tarifas_dinamicas`, `plazas`, `reservas`) manejan usuario y fecha de creación y actualización (`createdBy`/`createdAt`/`updatedBy`/`updatedAt` y `creado_por`/`creado_en`/`actualizado_por`/`actualizado_en`).
4. **Composición en `src/bootstrap`:** el cableado entre puertos y adaptadores se concentra en `src/bootstrap/createReservationController.ts`, permitiendo alternar entre `memory` y `postgres` sin tocar el dominio ni los casos de uso.

---

## Ejecución local

### 1. Instalar dependencias

```bash
npm install
```

### 2. Iniciar en modo desarrollo (memoria por defecto, sin necesidad de BD)

```bash
npm run dev
```

Servidor disponible en `http://localhost:3000`.

### 3. Scripts disponibles

```bash
npm run typecheck          # Verifica tipos TypeScript
npm run build              # Compila a dist/
npm start                  # Ejecuta dist/main.js
npm test                   # Ejecuta pruebas unitarias e integración (Vitest)
npm run architecture:check # Verifica reglas hexagonales con dependency-cruiser
npm run architecture:graph # Genera docs/dependency-graph.dot
```

### 4. Documentación arquitectónica (Criterio 3 · RdA 2)

- **Iteración ADD 1:** [docs/add/iteracion-1.md](docs/add/iteracion-1.md)
- **Registros de Decisión Arquitectónica (ADR):**
  - [ADR-001: Adopción de Arquitectura Hexagonal](docs/adr/ADR-001-adopcion-arquitectura-hexagonal.md)
  - [ADR-002: Estrategia de concurrencia en reservas](docs/adr/ADR-002-estrategia-concurrencia-reservas.md)
  - [ADR-003: Desacoplamiento de eventos y auditoría obligatoria](docs/adr/ADR-003-desacoplamiento-eventos-y-auditoria.md)
- **Grafo de dependencias:** [docs/dependency-graph.dot](docs/dependency-graph.dot) y [docs/dependency-graph-graphviz.svg](docs/dependency-graph-graphviz.svg)
- **Vistas del Modelo C4 (C5):** [docs/c4/README.md](docs/c4/README.md) (fuentes Graphviz `.dot` y exportaciones `.svg` y `.png` de los 4 niveles)

### 5. Uso opcional con PostgreSQL

1. Copia `.env.example` a `.env`, cambia `STORAGE_DRIVER=postgres` y ajusta tus credenciales.
2. Crea la base y ejecuta `src/adapters/out/postgres/schema.sql`.
3. Arranca con `npm run dev`.

---

## Endpoints del primer flujo (CU-01)

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/health` | Verifica estado del servicio |
| `GET` | `/api/parking-spots` | Consulta plazas (filtros opcionales: `siteId`, `vehicleType`, `startsAt`, `endsAt`) |
| `POST` | `/api/reservations` | Crea una reserva validando horario, compatibilidad de vehículo, regla R-01 y auditoría |
| `GET` | `/api/reservations` | Lista reservas (filtros opcionales: `siteId`, `parkingSpotId`) |

### Ejemplo de solicitud `POST /api/reservations`

```json
{
  "parkingSpotId": 1,
  "driver": "conductor.demo",
  "vehiclePlate": "MBA-1234",
  "vehicleType": "AUTO",
  "startsAt": "2026-12-10T10:00:00Z",
  "endsAt": "2026-12-10T12:00:00Z"
}
```
