import type { DomainEventPublisherPort } from "../../../application/ports/out/DomainEventPublisherPort.js";
import type { ReservationCreatedEvent } from "../../../domain/reservation.js";

/** Adaptador secundario en memoria para publicar y consultar eventos de dominio en pruebas. */
export class InMemoryDomainEventPublisher implements DomainEventPublisherPort {
  private readonly publishedEvents: ReservationCreatedEvent[] = [];

  async publish(event: ReservationCreatedEvent): Promise<void> {
    this.publishedEvents.push(structuredClone(event));
  }

  getPublishedEvents(): ReservationCreatedEvent[] {
    return this.publishedEvents.map((event) => structuredClone(event));
  }
}
