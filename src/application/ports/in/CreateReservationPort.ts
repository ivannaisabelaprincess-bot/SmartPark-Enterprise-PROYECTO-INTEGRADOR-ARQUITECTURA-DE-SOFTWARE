import type { ParkingReservation, ReservationCreatedEvent } from "../../../domain/reservation.js";

/** Datos externos recibidos para CU-01 (Reservar espacio de parqueo); aún no están validados. */
export interface CreateReservationInput {
  parkingSpotId: unknown;
  driver: unknown;
  vehiclePlate: unknown;
  vehicleType: unknown;
  startsAt: unknown;
  endsAt: unknown;
}

export interface CreateReservationResult {
  reservation: ParkingReservation;
  domainEvent: ReservationCreatedEvent;
}

export interface CreateReservationPort {
  execute(input: CreateReservationInput): Promise<CreateReservationResult>;
}
