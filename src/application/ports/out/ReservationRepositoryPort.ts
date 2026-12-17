import type { ParkingReservation } from "../../../domain/reservation.js";

export interface ReservationFilter {
  siteId?: number;
  parkingSpotId?: number;
}

/** Puerto de salida para persistencia y consulta de reservas de parqueo. */
export interface ReservationRepositoryPort {
  findConfirmedBySpot(parkingSpotId: number): Promise<ParkingReservation[]>;
  findConfirmedOverlapping(startsAt: Date, endsAt: Date): Promise<ParkingReservation[]>;
  save(reservation: ParkingReservation): Promise<ParkingReservation>;
  findAll(filter?: ReservationFilter): Promise<ParkingReservation[]>;
}
