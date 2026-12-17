import type { ParkingSpot, VehicleType } from "../../../domain/parkingSpot.js";

export interface ParkingSpotFilter {
  siteId?: number;
  vehicleType?: VehicleType;
}

/** Puerto de salida para consultar y actualizar el estado de plazas de parqueo. */
export interface ParkingSpotRepositoryPort {
  findById(id: number): Promise<ParkingSpot | null>;
  findAll(filter?: ParkingSpotFilter): Promise<ParkingSpot[]>;
  markAsReserved(id: number, updatedBy: string, updatedAt: Date): Promise<void>;
}
