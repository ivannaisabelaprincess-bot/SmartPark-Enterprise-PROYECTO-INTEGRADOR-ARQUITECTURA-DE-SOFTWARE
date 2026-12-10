import {
  ParkingSpotNotFoundError,
  type VehicleType,
} from "../../domain/parkingSpot.js";
import {
  buildReservation,
  hasTimeOverlap,
  InvalidReservationPeriodError,
  ReservationOverlapError,
} from "../../domain/reservation.js";
import { InvalidCreateReservationInputError } from "../errors/InvalidCreateReservationInputError.js";
import type {
  CreateReservationInput,
  CreateReservationPort,
  CreateReservationResult,
} from "../ports/in/CreateReservationPort.js";
import type { ClockPort } from "../ports/out/ClockPort.js";
import type { DomainEventPublisherPort } from "../ports/out/DomainEventPublisherPort.js";
import type { ParkingSpotRepositoryPort } from "../ports/out/ParkingSpotRepositoryPort.js";
import type { ReservationIdGeneratorPort } from "../ports/out/ReservationIdGeneratorPort.js";
import type { ReservationRepositoryPort } from "../ports/out/ReservationRepositoryPort.js";

const VALID_VEHICLE_TYPES = new Set<VehicleType>(["AUTO", "MOTO"]);
const ISO_DATE_TIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

interface ValidatedReservationInput {
  parkingSpotId: number;
  driver: string;
  vehiclePlate: string;
  vehicleType: VehicleType;
  startsAt: Date;
  endsAt: Date;
}

/** Caso de uso CU-01: Reservar espacio de parqueo con validación R-01 y auditoría. */
export class CreateReservationUseCase implements CreateReservationPort {
  constructor(
    private readonly reservations: ReservationRepositoryPort,
    private readonly parkingSpots: ParkingSpotRepositoryPort,
    private readonly ids: ReservationIdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly eventPublisher: DomainEventPublisherPort,
  ) {}

  async execute(input: CreateReservationInput): Promise<CreateReservationResult> {
    const validated = this.validateInput(input);

    if (validated.startsAt >= validated.endsAt) {
      throw new InvalidReservationPeriodError();
    }

    const parkingSpot = await this.parkingSpots.findById(validated.parkingSpotId);
    if (!parkingSpot) {
      throw new ParkingSpotNotFoundError(validated.parkingSpotId);
    }

    const existingForSpot = await this.reservations.findConfirmedBySpot(parkingSpot.id);
    const hasOverlap = existingForSpot.some((existing) =>
      hasTimeOverlap(
        validated.startsAt,
        validated.endsAt,
        new Date(existing.startsAt),
        new Date(existing.endsAt),
      ),
    );

    if (hasOverlap) {
      const sameSiteSpots = await this.parkingSpots.findAll({
        siteId: parkingSpot.siteId,
        vehicleType: validated.vehicleType,
      });
      const overlappingAll = await this.reservations.findConfirmedOverlapping(
        validated.startsAt,
        validated.endsAt,
      );
      const busySpotIds = new Set(overlappingAll.map((item) => item.parkingSpotId));
      const suggestedAlternatives = sameSiteSpots.filter(
        (spot) => spot.id !== parkingSpot.id && !busySpotIds.has(spot.id),
      );

      throw new ReservationOverlapError(parkingSpot.code, suggestedAlternatives);
    }

    const now = this.clock.now();
    const { reservation, event } = buildReservation(
      this.ids.nextId(),
      this.ids.nextCode(parkingSpot.id),
      {
        parkingSpot,
        driver: validated.driver,
        vehiclePlate: validated.vehiclePlate,
        vehicleType: validated.vehicleType,
        startsAt: validated.startsAt,
        endsAt: validated.endsAt,
        createdAt: now,
      },
    );

    const saved = await this.reservations.save(reservation);

    if (parkingSpot.status === "DISPONIBLE") {
      await this.parkingSpots.markAsReserved(parkingSpot.id, validated.driver, now);
    }

    await this.eventPublisher.publish(event);

    return {
      reservation: saved,
      domainEvent: event,
    };
  }

  private validateInput(input: CreateReservationInput): ValidatedReservationInput {
    const parkingSpotId = this.positiveInteger(input.parkingSpotId, "parkingSpotId");
    const driver = this.requiredText(input.driver, "driver");
    const vehiclePlate = this.requiredText(input.vehiclePlate, "vehiclePlate").toUpperCase();
    const vehicleType = this.validVehicleType(input.vehicleType);
    const startsAt = this.validDate(input.startsAt, "startsAt");
    const endsAt = this.validDate(input.endsAt, "endsAt");

    return {
      parkingSpotId,
      driver,
      vehiclePlate,
      vehicleType,
      startsAt,
      endsAt,
    };
  }

  private positiveInteger(value: unknown, field: string): number {
    const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed <= 0) {
      throw new InvalidCreateReservationInputError(
        `${field} es obligatorio y debe ser un entero positivo.`,
      );
    }
    return parsed;
  }

  private requiredText(value: unknown, field: string): string {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new InvalidCreateReservationInputError(`${field} es obligatorio y debe ser texto.`);
    }
    return value.trim();
  }

  private validVehicleType(value: unknown): VehicleType {
    if (typeof value !== "string") {
      throw new InvalidCreateReservationInputError(
        "vehicleType es obligatorio y debe ser AUTO o MOTO.",
      );
    }
    const normalized = value.trim().toUpperCase() as VehicleType;
    if (!VALID_VEHICLE_TYPES.has(normalized)) {
      throw new InvalidCreateReservationInputError(
        "vehicleType inválido; valores permitidos: AUTO, MOTO.",
      );
    }
    return normalized;
  }

  private validDate(value: unknown, field: string): Date {
    if (typeof value !== "string" || !ISO_DATE_TIME_REGEX.test(value)) {
      throw new InvalidCreateReservationInputError(
        `${field} debe ser una fecha ISO-8601 con zona horaria (ej. 2026-12-10T10:00:00Z).`,
      );
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new InvalidCreateReservationInputError(`${field} no representa una fecha válida.`);
    }
    return parsed;
  }
}
