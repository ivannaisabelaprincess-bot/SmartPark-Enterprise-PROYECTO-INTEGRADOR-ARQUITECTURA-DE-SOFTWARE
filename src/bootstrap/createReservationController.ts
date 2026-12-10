import { CreateReservationUseCase } from "../application/use-cases/CreateReservationUseCase.js";
import { ListAvailableSpotsUseCase } from "../application/use-cases/ListAvailableSpotsUseCase.js";
import { ListReservationsUseCase } from "../application/use-cases/ListReservationsUseCase.js";
import { ReservationController } from "../adapters/in/http/ReservationController.js";
import { InMemoryDomainEventPublisher } from "../adapters/out/memory/InMemoryDomainEventPublisher.js";
import { InMemoryParkingSpotRepository } from "../adapters/out/memory/InMemoryParkingSpotRepository.js";
import { InMemoryReservationRepository } from "../adapters/out/memory/InMemoryReservationRepository.js";
import { createPostgresPool } from "../adapters/out/postgres/db.js";
import { PostgresParkingSpotRepository } from "../adapters/out/postgres/PostgresParkingSpotRepository.js";
import { PostgresReservationRepository } from "../adapters/out/postgres/PostgresReservationRepository.js";
import { CryptoReservationIdGenerator } from "../adapters/out/system/CryptoReservationIdGenerator.js";
import { SystemClock } from "../adapters/out/system/SystemClock.js";
import type { ParkingSpotRepositoryPort } from "../application/ports/out/ParkingSpotRepositoryPort.js";
import type { ReservationRepositoryPort } from "../application/ports/out/ReservationRepositoryPort.js";

export type StorageDriver = "memory" | "postgres";

export interface BootstrapOptions {
  storageDriver?: StorageDriver;
}

export function createReservationController(
  options: BootstrapOptions = {},
): ReservationController {
  const driver: StorageDriver =
    options.storageDriver ??
    (process.env.STORAGE_DRIVER === "postgres" ? "postgres" : "memory");

  let reservationRepository: ReservationRepositoryPort;
  let parkingSpotRepository: ParkingSpotRepositoryPort;

  if (driver === "postgres") {
    const pool = createPostgresPool();
    reservationRepository = new PostgresReservationRepository(pool);
    parkingSpotRepository = new PostgresParkingSpotRepository(pool);
  } else {
    reservationRepository = new InMemoryReservationRepository();
    parkingSpotRepository = new InMemoryParkingSpotRepository();
  }

  const idGenerator = new CryptoReservationIdGenerator();
  const clock = new SystemClock();
  const eventPublisher = new InMemoryDomainEventPublisher();

  const createReservation = new CreateReservationUseCase(
    reservationRepository,
    parkingSpotRepository,
    idGenerator,
    clock,
    eventPublisher,
  );
  const listReservations = new ListReservationsUseCase(reservationRepository);
  const listAvailableSpots = new ListAvailableSpotsUseCase(
    parkingSpotRepository,
    reservationRepository,
  );

  return new ReservationController(
    createReservation,
    listReservations,
    listAvailableSpots,
  );
}
