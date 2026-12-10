import type { RequestHandler, Response } from "express";
import {
  IncompatibleVehicleTypeError,
  ParkingSpotNotFoundError,
} from "../../../domain/parkingSpot.js";
import {
  InvalidReservationPeriodError,
  ReservationOverlapError,
} from "../../../domain/reservation.js";
import { InvalidCreateReservationInputError } from "../../../application/errors/InvalidCreateReservationInputError.js";
import type {
  CreateReservationInput,
  CreateReservationPort,
} from "../../../application/ports/in/CreateReservationPort.js";
import type { ListAvailableSpotsPort } from "../../../application/ports/in/ListAvailableSpotsPort.js";
import type { ListReservationsPort } from "../../../application/ports/in/ListReservationsPort.js";

function toCreateReservationInput(body: unknown): CreateReservationInput {
  const data =
    typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};

  return {
    parkingSpotId: data.parkingSpotId,
    driver: data.driver,
    vehiclePlate: data.vehiclePlate,
    vehicleType: data.vehicleType,
    startsAt: data.startsAt,
    endsAt: data.endsAt,
  };
}

function sendError(error: unknown, response: Response): void {
  if (
    error instanceof InvalidCreateReservationInputError ||
    error instanceof InvalidReservationPeriodError ||
    error instanceof IncompatibleVehicleTypeError
  ) {
    response.status(400).json({ error: error.name, message: error.message });
    return;
  }

  if (error instanceof ParkingSpotNotFoundError) {
    response.status(404).json({ error: error.name, message: error.message });
    return;
  }

  if (error instanceof ReservationOverlapError) {
    response.status(409).json({
      error: error.name,
      message: error.message,
      suggestedAlternatives: error.suggestedAlternatives,
    });
    return;
  }

  console.error(error);
  response.status(500).json({ error: "InternalServerError", message: "Error interno del servidor." });
}

export class ReservationController {
  constructor(
    private readonly createReservation: CreateReservationPort,
    private readonly listReservations: ListReservationsPort,
    private readonly listAvailableSpots: ListAvailableSpotsPort,
  ) {}

  readonly create: RequestHandler = async (request, response) => {
    try {
      const result = await this.createReservation.execute(
        toCreateReservationInput(request.body),
      );
      response.status(201).json(result);
    } catch (error) {
      sendError(error, response);
    }
  };

  readonly list: RequestHandler = async (request, response) => {
    try {
      const reservations = await this.listReservations.execute({
        siteId: request.query.siteId,
        parkingSpotId: request.query.parkingSpotId,
      });
      response.status(200).json({ total: reservations.length, reservations });
    } catch (error) {
      sendError(error, response);
    }
  };

  readonly listSpots: RequestHandler = async (request, response) => {
    try {
      const parkingSpots = await this.listAvailableSpots.execute({
        siteId: request.query.siteId,
        vehicleType: request.query.vehicleType,
        startsAt: request.query.startsAt,
        endsAt: request.query.endsAt,
      });
      response.status(200).json({ total: parkingSpots.length, parkingSpots });
    } catch (error) {
      sendError(error, response);
    }
  };
}
