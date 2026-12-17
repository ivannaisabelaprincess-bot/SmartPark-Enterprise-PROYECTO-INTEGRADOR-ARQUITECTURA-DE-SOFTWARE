import type { ReservationCreatedEvent } from "../../../domain/reservation.js";

/** Puerto de salida para publicar eventos de dominio de forma desacoplada. */
export interface DomainEventPublisherPort {
  publish(event: ReservationCreatedEvent): Promise<void>;
}
