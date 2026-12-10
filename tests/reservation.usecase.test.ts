import { describe, expect, it } from "vitest";
import { InMemoryDomainEventPublisher } from "../src/adapters/out/memory/InMemoryDomainEventPublisher.js";
import { InMemoryParkingSpotRepository } from "../src/adapters/out/memory/InMemoryParkingSpotRepository.js";
import { InMemoryReservationRepository } from "../src/adapters/out/memory/InMemoryReservationRepository.js";
import { InvalidCreateReservationInputError } from "../src/application/errors/InvalidCreateReservationInputError.js";
import type { ClockPort } from "../src/application/ports/out/ClockPort.js";
import type { ReservationIdGeneratorPort } from "../src/application/ports/out/ReservationIdGeneratorPort.js";
import { CreateReservationUseCase } from "../src/application/use-cases/CreateReservationUseCase.js";
import { ListAvailableSpotsUseCase } from "../src/application/use-cases/ListAvailableSpotsUseCase.js";
import { ListReservationsUseCase } from "../src/application/use-cases/ListReservationsUseCase.js";
import {
  IncompatibleVehicleTypeError,
  ParkingSpotNotFoundError,
} from "../src/domain/parkingSpot.js";
import {
  InvalidReservationPeriodError,
  ReservationOverlapError,
} from "../src/domain/reservation.js";

function createTestContext() {
  const reservations = new InMemoryReservationRepository();
  const parkingSpots = new InMemoryParkingSpotRepository();
  const eventPublisher = new InMemoryDomainEventPublisher();
  let seq = 0;

  const idGenerator: ReservationIdGeneratorPort = {
    nextId: () => `00000000-0000-0000-0000-00000000000${++seq}`,
    nextCode: (spotId) => `SP-TEST-${spotId}-${seq}`,
  };

  const fixedNow = new Date("2026-12-10T09:00:00.000Z");
  const clock: ClockPort = {
    now: () => fixedNow,
  };

  const createUseCase = new CreateReservationUseCase(
    reservations,
    parkingSpots,
    idGenerator,
    clock,
    eventPublisher,
  );
  const listReservationsUseCase = new ListReservationsUseCase(reservations);
  const listAvailableSpotsUseCase = new ListAvailableSpotsUseCase(parkingSpots, reservations);

  return {
    createUseCase,
    listReservationsUseCase,
    listAvailableSpotsUseCase,
    parkingSpots,
    eventPublisher,
    fixedNow,
  };
}

describe("CU-01: Reservar espacio de parqueo (Arquitectura Hexagonal)", () => {
  it("crea una reserva válida con auditoría, tarifa pico y evento Reserva_Realizada", async () => {
    const { createUseCase, parkingSpots, eventPublisher, fixedNow } = createTestContext();

    const result = await createUseCase.execute({
      parkingSpotId: 1,
      driver: "conductor.demo",
      vehiclePlate: "mba-1234",
      vehicleType: "auto",
      startsAt: "2026-12-10T10:00:00Z",
      endsAt: "2026-12-10T12:00:00Z",
    });

    expect(result.reservation.vehiclePlate).toBe("MBA-1234");
    expect(result.reservation.status).toBe("CONFIRMADA");
    expect(result.reservation.appliedBaseRate).toBe(1.5);
    expect(result.reservation.appliedMultiplier).toBe(1.5);
    expect(result.reservation.audit).toEqual({
      createdBy: "conductor.demo",
      createdAt: fixedNow.toISOString(),
      updatedBy: "conductor.demo",
      updatedAt: fixedNow.toISOString(),
    });

    expect(result.domainEvent.eventName).toBe("Reserva_Realizada");
    expect(eventPublisher.getPublishedEvents()).toHaveLength(1);

    const updatedSpot = await parkingSpots.findById(1);
    expect(updatedSpot?.status).toBe("RESERVADA");
    expect(updatedSpot?.audit.updatedBy).toBe("conductor.demo");
    expect(updatedSpot?.audit.updatedAt).toBe(fixedNow.toISOString());
  });

  it("rechaza traslape horario en la misma plaza (R-01) y sugiere alternativas disponibles", async () => {
    const { createUseCase } = createTestContext();

    await createUseCase.execute({
      parkingSpotId: 1,
      driver: "conductor.1",
      vehiclePlate: "ABC-100",
      vehicleType: "AUTO",
      startsAt: "2026-12-10T10:00:00Z",
      endsAt: "2026-12-10T12:00:00Z",
    });

    try {
      await createUseCase.execute({
        parkingSpotId: 1,
        driver: "conductor.2",
        vehiclePlate: "XYZ-200",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T11:00:00Z",
        endsAt: "2026-12-10T13:00:00Z",
      });
      expect.fail("Debió lanzar ReservationOverlapError");
    } catch (error) {
      expect(error).toBeInstanceOf(ReservationOverlapError);
      const overlapError = error as ReservationOverlapError;
      expect(overlapError.parkingSpotCode).toBe("A-01");
      expect(overlapError.suggestedAlternatives.map((s) => s.code)).toEqual(["A-02"]);
    }
  });

  it("rechaza tipo de vehículo incompatible con la plaza", async () => {
    const { createUseCase } = createTestContext();

    await expect(
      createUseCase.execute({
        parkingSpotId: 3, // M-01 es MOTO
        driver: "conductor.demo",
        vehiclePlate: "ABC-999",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T10:00:00Z",
        endsAt: "2026-12-10T11:00:00Z",
      }),
    ).rejects.toBeInstanceOf(IncompatibleVehicleTypeError);
  });

  it("rechaza plaza inexistente, rango inválido y campos faltantes", async () => {
    const { createUseCase } = createTestContext();

    await expect(
      createUseCase.execute({
        parkingSpotId: 999,
        driver: "conductor.demo",
        vehiclePlate: "ABC-999",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T10:00:00Z",
        endsAt: "2026-12-10T11:00:00Z",
      }),
    ).rejects.toBeInstanceOf(ParkingSpotNotFoundError);

    await expect(
      createUseCase.execute({
        parkingSpotId: 1,
        driver: "conductor.demo",
        vehiclePlate: "ABC-999",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T12:00:00Z",
        endsAt: "2026-12-10T11:00:00Z",
      }),
    ).rejects.toBeInstanceOf(InvalidReservationPeriodError);

    await expect(
      createUseCase.execute({
        parkingSpotId: 1,
        driver: "",
        vehiclePlate: "ABC-999",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T10:00:00Z",
        endsAt: "2026-12-10T11:00:00Z",
      }),
    ).rejects.toBeInstanceOf(InvalidCreateReservationInputError);
  });

  it("filtra plazas disponibles excluyendo las ocupadas en la franja consultada", async () => {
    const { createUseCase, listAvailableSpotsUseCase, listReservationsUseCase } =
      createTestContext();

    await createUseCase.execute({
      parkingSpotId: 1,
      driver: "conductor.1",
      vehiclePlate: "ABC-100",
      vehicleType: "AUTO",
      startsAt: "2026-12-10T10:00:00Z",
      endsAt: "2026-12-10T12:00:00Z",
    });

    const available = await listAvailableSpotsUseCase.execute({
      vehicleType: "AUTO",
      startsAt: "2026-12-10T10:30:00Z",
      endsAt: "2026-12-10T11:30:00Z",
    });
    expect(available.map((spot) => spot.code)).toEqual(["A-02"]);

    const listed = await listReservationsUseCase.execute({ parkingSpotId: 1 });
    expect(listed).toHaveLength(1);
  });
});
