import type { AuditMetadata } from "./audit.js";

export type VehicleType = "AUTO" | "MOTO";
export type ParkingSpotStatus = "DISPONIBLE" | "RESERVADA" | "OCUPADA";

export interface ParkingSpot {
  id: number;
  siteId: number;
  siteName: string;
  code: string;
  vehicleType: VehicleType;
  status: ParkingSpotStatus;
  baseRate: number;
  peakMultiplier: number;
  peakWindowStart: string;
  peakWindowEnd: string;
  audit: AuditMetadata;
}

export class ParkingSpotNotFoundError extends Error {
  constructor(parkingSpotId: number) {
    super(`La plaza de parqueo ${parkingSpotId} no existe.`);
    this.name = "ParkingSpotNotFoundError";
  }
}

export class IncompatibleVehicleTypeError extends Error {
  constructor(spotCode: string, expected: VehicleType, received: VehicleType) {
    super(
      `La plaza ${spotCode} es exclusiva para ${expected} y no admite vehículos tipo ${received}.`,
    );
    this.name = "IncompatibleVehicleTypeError";
  }
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

function parseTimeToSeconds(time: string): number | null {
  const match = TIME_PATTERN.exec(time.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? "0");
  return hours * 3600 + minutes * 60 + seconds;
}

/** Determina si la hora de inicio cae en la franja pico configurada para la sede. */
export function isPeakTimeWindow(
  date: Date,
  peakWindowStart: string,
  peakWindowEnd: string,
): boolean {
  const startSeconds = parseTimeToSeconds(peakWindowStart);
  const endSeconds = parseTimeToSeconds(peakWindowEnd);
  if (startSeconds === null || endSeconds === null) {
    return false;
  }

  const currentSeconds =
    date.getUTCHours() * 3600 + date.getUTCMinutes() * 60 + date.getUTCSeconds();
  return currentSeconds >= startSeconds && currentSeconds <= endSeconds;
}
