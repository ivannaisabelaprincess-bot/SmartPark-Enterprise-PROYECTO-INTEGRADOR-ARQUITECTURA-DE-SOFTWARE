import type { ParkingReservation } from "../../domain/reservation.js";
import { InvalidCreateReservationInputError } from "../errors/InvalidCreateReservationInputError.js";
import type {
  ListReservationsFilter,
  ListReservationsPort,
} from "../ports/in/ListReservationsPort.js";
import type { ReservationRepositoryPort } from "../ports/out/ReservationRepositoryPort.js";

export class ListReservationsUseCase implements ListReservationsPort {
  constructor(private readonly reservations: ReservationRepositoryPort) {}

  async execute(filter?: ListReservationsFilter): Promise<ParkingReservation[]> {
    const siteId = this.optionalPositiveInteger(filter?.siteId, "siteId");
    const parkingSpotId = this.optionalPositiveInteger(filter?.parkingSpotId, "parkingSpotId");
    return this.reservations.findAll({ siteId, parkingSpotId });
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
}
