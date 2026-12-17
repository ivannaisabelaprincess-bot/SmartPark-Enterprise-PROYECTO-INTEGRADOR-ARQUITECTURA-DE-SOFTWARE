import type {
  ReservationFilter,
  ReservationRepositoryPort,
} from "../../../application/ports/out/ReservationRepositoryPort.js";
import { hasTimeOverlap, type ParkingReservation } from "../../../domain/reservation.js";

/** Adaptador secundario en memoria para almacenar y consultar reservas. */
export class InMemoryReservationRepository implements ReservationRepositoryPort {
  private readonly reservations: ParkingReservation[] = [];

  async findConfirmedBySpot(parkingSpotId: number): Promise<ParkingReservation[]> {
    return this.reservations
      .filter((item) => item.parkingSpotId === parkingSpotId && item.status === "CONFIRMADA")
      .map((item) => structuredClone(item));
  }

  async findConfirmedOverlapping(startsAt: Date, endsAt: Date): Promise<ParkingReservation[]> {
    return this.reservations
      .filter(
        (item) =>
          item.status === "CONFIRMADA" &&
          hasTimeOverlap(startsAt, endsAt, new Date(item.startsAt), new Date(item.endsAt)),
      )
      .map((item) => structuredClone(item));
  }

  async save(reservation: ParkingReservation): Promise<ParkingReservation> {
    const copy = structuredClone(reservation);
    this.reservations.push(copy);
    return structuredClone(copy);
  }

  async findAll(filter?: ReservationFilter): Promise<ParkingReservation[]> {
    return this.reservations
      .filter((item) => {
        if (filter?.siteId !== undefined && item.siteId !== filter.siteId) {
          return false;
        }
        if (filter?.parkingSpotId !== undefined && item.parkingSpotId !== filter.parkingSpotId) {
          return false;
        }
        return true;
      })
      .map((item) => structuredClone(item));
  }
}
