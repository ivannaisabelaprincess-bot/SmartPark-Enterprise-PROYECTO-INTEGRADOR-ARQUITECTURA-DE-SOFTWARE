import type { ParkingSpot } from "../../../domain/parkingSpot.js";

export interface ListAvailableSpotsQuery {
  siteId?: unknown;
  vehicleType?: unknown;
  startsAt?: unknown;
  endsAt?: unknown;
}

export interface ListAvailableSpotsPort {
  execute(query?: ListAvailableSpotsQuery): Promise<ParkingSpot[]>;
}
