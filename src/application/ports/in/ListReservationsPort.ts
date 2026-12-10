import type { ParkingReservation } from "../../../domain/reservation.js";

export interface ListReservationsFilter {
  siteId?: unknown;
  parkingSpotId?: unknown;
}

export interface ListReservationsPort {
  execute(filter?: ListReservationsFilter): Promise<ParkingReservation[]>;
}
