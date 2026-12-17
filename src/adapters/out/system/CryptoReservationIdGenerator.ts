import { randomUUID } from "node:crypto";
import type { ReservationIdGeneratorPort } from "../../../application/ports/out/ReservationIdGeneratorPort.js";

/** Adaptador secundario del sistema para generar UUIDs y códigos de reserva. */
export class CryptoReservationIdGenerator implements ReservationIdGeneratorPort {
  nextId(): string {
    return randomUUID();
  }

  nextCode(spotId: number): string {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    return `SP-${spotId}-${suffix}`;
  }
}
