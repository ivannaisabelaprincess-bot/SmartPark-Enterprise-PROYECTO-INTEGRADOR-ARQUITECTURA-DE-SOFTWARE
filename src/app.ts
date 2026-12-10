import express from "express";
import { createParkingSpotRoutes } from "./adapters/in/http/parkingSpotRoutes.js";
import { createReservationRoutes } from "./adapters/in/http/reservationRoutes.js";
import {
  createReservationController,
  type BootstrapOptions,
} from "./bootstrap/createReservationController.js";

export function createApp(options: BootstrapOptions = {}) {
  const app = express();
  const controller = createReservationController(options);

  app.use(express.json());
  app.get("/health", (_request, response) => {
    response.status(200).json({
      status: "ok",
      architecture: "hexagonal",
      service: "SmartPark Enterprise API",
    });
  });

  app.use("/api/reservations", createReservationRoutes(controller));
  app.use("/api/parking-spots", createParkingSpotRoutes(controller));

  return app;
}
