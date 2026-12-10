import { buildInitialAudit, type AuditMetadata } from "./audit.js";
import {
  IncompatibleVehicleTypeError,
  isPeakTimeWindow,
  type ParkingSpot,
  type VehicleType,
} from "./parkingSpot.js";

export type ReservationStatus = "CONFIRMADA" | "CADUCADA" | "COMPLETADA" | "CANCELADA";

export interface ReservationDetails {
  parkingSpot: ParkingSpot;
  driver: string;
  vehiclePlate: string;
  vehicleType: VehicleType;
  startsAt: Date;
  endsAt: Date;
  createdAt: Date;
}

export interface ParkingReservation {
  id: string;
  reservationCode: string;
  siteId: number;
  parkingSpotId: number;
  parkingSpotCode: string;
  driver: string;
  vehiclePlate: string;
  vehicleType: VehicleType;
  startsAt: string;
  endsAt: string;
  appliedBaseRate: number;
  appliedMultiplier: number;
  status: ReservationStatus;
  audit: AuditMetadata;
}

export interface ReservationCreatedEvent {
  eventName: "Reserva_Realizada";
  occurredAt: string;
  actor: string;
  payload: {
    reservationId: string;
    reservationCode: string;
    siteId: number;
    parkingSpotId: number;
    parkingSpotCode: string;
    vehiclePlate: string;
    startsAt: string;
    endsAt: string;
  };
}

/** Regla de negocio: la fecha de fin debe ser estrictamente posterior al inicio. */
export class InvalidReservationPeriodError extends Error {
  constructor() {
    super("endsAt debe ser posterior a startsAt.");
    this.name = "InvalidReservationPeriodError";
  }
}

/** Regla de negocio R-01: exclusividad de reserva (sin traslape horario en la misma plaza). */
export class ReservationOverlapError extends Error {
  constructor(
    public readonly parkingSpotCode: string,
    public readonly suggestedAlternatives: ParkingSpot[],
  ) {
    super(
      `La plaza ${parkingSpotCode} ya tiene una reserva confirmada en esa franja horaria (regla R-01).`,
    );
    this.name = "ReservationOverlapError";
  }
}

/** Verifica si dos rangos horarios se solapan (regla R-01). */
export function hasTimeOverlap(
  startsAtA: Date,
  endsAtA: Date,
  startsAtB: Date,
  endsAtB: Date,
): boolean {
  return startsAtA < endsAtB && endsAtA > startsAtB;
}

/** Construye una reserva válida aplicando las reglas de dominio de SmartPark (CU-01). */
export function buildReservation(
  id: string,
  reservationCode: string,
  details: ReservationDetails,
): { reservation: ParkingReservation; event: ReservationCreatedEvent } {
  if (details.startsAt >= details.endsAt) {
    throw new InvalidReservationPeriodError();
  }

  if (details.parkingSpot.vehicleType !== details.vehicleType) {
    throw new IncompatibleVehicleTypeError(
      details.parkingSpot.code,
      details.parkingSpot.vehicleType,
      details.vehicleType,
    );
  }

  const appliedMultiplier = isPeakTimeWindow(
    details.startsAt,
    details.parkingSpot.peakWindowStart,
    details.parkingSpot.peakWindowEnd,
  )
    ? details.parkingSpot.peakMultiplier
    : 1;

  const audit = buildInitialAudit(details.driver, details.createdAt);

  const reservation: ParkingReservation = {
    id,
    reservationCode,
    siteId: details.parkingSpot.siteId,
    parkingSpotId: details.parkingSpot.id,
    parkingSpotCode: details.parkingSpot.code,
    driver: details.driver,
    vehiclePlate: details.vehiclePlate,
    vehicleType: details.vehicleType,
    startsAt: details.startsAt.toISOString(),
    endsAt: details.endsAt.toISOString(),
    appliedBaseRate: details.parkingSpot.baseRate,
    appliedMultiplier,
    status: "CONFIRMADA",
    audit,
  };

  const event: ReservationCreatedEvent = {
    eventName: "Reserva_Realizada",
    occurredAt: audit.createdAt,
    actor: details.driver,
    payload: {
      reservationId: reservation.id,
      reservationCode: reservation.reservationCode,
      siteId: reservation.siteId,
      parkingSpotId: reservation.parkingSpotId,
      parkingSpotCode: reservation.parkingSpotCode,
      vehiclePlate: reservation.vehiclePlate,
      startsAt: reservation.startsAt,
      endsAt: reservation.endsAt,
    },
  };

  return { reservation, event };
}
