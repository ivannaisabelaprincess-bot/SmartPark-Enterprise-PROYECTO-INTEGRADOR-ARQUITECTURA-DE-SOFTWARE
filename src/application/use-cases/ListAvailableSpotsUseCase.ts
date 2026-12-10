import type { ParkingSpot, VehicleType } from "../../domain/parkingSpot.js";
import { InvalidReservationPeriodError } from "../../domain/reservation.js";
import { InvalidCreateReservationInputError } from "../errors/InvalidCreateReservationInputError.js";
import type {
  ListAvailableSpotsPort,
  ListAvailableSpotsQuery,
} from "../ports/in/ListAvailableSpotsPort.js";
import type { ParkingSpotRepositoryPort } from "../ports/out/ParkingSpotRepositoryPort.js";
import type { ReservationRepositoryPort } from "../ports/out/ReservationRepositoryPort.js";

const VALID_VEHICLE_TYPES = new Set<VehicleType>(["AUTO", "MOTO"]);
const ISO_DATE_TIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Consulta plazas y filtra disponibilidad real para una franja horaria (paso 1 de CU-01). */
export class ListAvailableSpotsUseCase implements ListAvailableSpotsPort {
  constructor(
    private readonly parkingSpots: ParkingSpotRepositoryPort,
    private readonly reservations: ReservationRepositoryPort,
  ) {}

  async execute(query?: ListAvailableSpotsQuery): Promise<ParkingSpot[]> {
    const siteId = this.optionalPositiveInteger(query?.siteId, "siteId");
    const vehicleType = this.optionalVehicleType(query?.vehicleType);
    const hasStartsAt = query?.startsAt !== undefined && query?.startsAt !== "";
    const hasEndsAt = query?.endsAt !== undefined && query?.endsAt !== "";

    if (hasStartsAt !== hasEndsAt) {
      throw new InvalidCreateReservationInputError(
        "Si filtra por horario, debe enviar tanto startsAt como endsAt.",
      );
    }

    const spots = await this.parkingSpots.findAll({ siteId, vehicleType });

    if (!hasStartsAt || !hasEndsAt) {
      return spots;
    }

    const startsAt = this.validDate(query?.startsAt, "startsAt");
    const endsAt = this.validDate(query?.endsAt, "endsAt");

    if (startsAt >= endsAt) {
      throw new InvalidReservationPeriodError();
    }

    const overlapping = await this.reservations.findConfirmedOverlapping(startsAt, endsAt);
    const busySpotIds = new Set(overlapping.map((item) => item.parkingSpotId));

    return spots.filter((spot) => !busySpotIds.has(spot.id));
  }

  private optionalPositiveInteger(value: unknown, field: string): number | undefined {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }
    const parsed = typeof value === "string" ? Number(value) : value;
    if (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed <= 0) {
      throw new InvalidCreateReservationInputError(`${field} debe ser un entero positivo.`);
    }
    return parsed;
  }

  private optionalVehicleType(value: unknown): VehicleType | undefined {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }
    if (typeof value !== "string") {
      throw new InvalidCreateReservationInputError(
        "vehicleType debe ser texto (AUTO o MOTO).",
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
        `${field} debe ser una fecha ISO-8601 con zona horaria.`,
      );
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new InvalidCreateReservationInputError(`${field} no representa una fecha válida.`);
    }
    return parsed;
  }
}
