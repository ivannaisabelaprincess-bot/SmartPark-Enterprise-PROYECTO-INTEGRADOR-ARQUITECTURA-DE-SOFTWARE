import { Router } from "express";
import { ReservationController } from "./ReservationController.js";

export function createParkingSpotRoutes(controller: ReservationController): Router {
  const router = Router();
  router.get("/", controller.listSpots);
  return router;
}
