import { Router } from "express";
import { ReservationController } from "./ReservationController.js";

export function createReservationRoutes(controller: ReservationController): Router {
  const router = Router();
  router.post("/", controller.create);
  router.get("/", controller.list);
  return router;
}
