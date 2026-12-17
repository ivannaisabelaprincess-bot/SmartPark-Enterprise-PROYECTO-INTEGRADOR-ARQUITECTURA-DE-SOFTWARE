import type {
  ParkingSpotFilter,
  ParkingSpotRepositoryPort,
} from "../../../application/ports/out/ParkingSpotRepositoryPort.js";
import { buildInitialAudit } from "../../../domain/audit.js";
import type { ParkingSpot } from "../../../domain/parkingSpot.js";

const SEED_TIMESTAMP = new Date("2026-12-01T00:00:00.000Z");

/** Adaptador secundario en memoria precargado con plazas sintéticas (R-03). */
export class InMemoryParkingSpotRepository implements ParkingSpotRepositoryPort {
  private readonly spots: ParkingSpot[] = [
    {
      id: 1,
      siteId: 1,
      siteName: "Sede Centro",
      code: "A-01",
      vehicleType: "AUTO",
      status: "DISPONIBLE",
      baseRate: 1.5,
      peakMultiplier: 1.5,
      peakWindowStart: "07:00:00",
      peakWindowEnd: "19:00:00",
      audit: buildInitialAudit("system.seed", SEED_TIMESTAMP),
    },
    {
      id: 2,
      siteId: 1,
      siteName: "Sede Centro",
      code: "A-02",
      vehicleType: "AUTO",
      status: "DISPONIBLE",
      baseRate: 1.5,
      peakMultiplier: 1.5,
      peakWindowStart: "07:00:00",
      peakWindowEnd: "19:00:00",
      audit: buildInitialAudit("system.seed", SEED_TIMESTAMP),
    },
    {
      id: 3,
      siteId: 1,
      siteName: "Sede Centro",
      code: "M-01",
      vehicleType: "MOTO",
      status: "DISPONIBLE",
      baseRate: 1.0,
      peakMultiplier: 1.5,
      peakWindowStart: "07:00:00",
      peakWindowEnd: "19:00:00",
      audit: buildInitialAudit("system.seed", SEED_TIMESTAMP),
    },
  ];

  async findById(id: number): Promise<ParkingSpot | null> {
    const found = this.spots.find((spot) => spot.id === id);
    return found ? structuredClone(found) : null;
  }

  async findAll(filter?: ParkingSpotFilter): Promise<ParkingSpot[]> {
    return this.spots
      .filter((spot) => {
        if (filter?.siteId !== undefined && spot.siteId !== filter.siteId) {
          return false;
        }
        if (filter?.vehicleType !== undefined && spot.vehicleType !== filter.vehicleType) {
          return false;
        }
        return true;
      })
      .map((spot) => structuredClone(spot));
  }

  async markAsReserved(id: number, updatedBy: string, updatedAt: Date): Promise<void> {
    const target = this.spots.find((spot) => spot.id === id);
    if (!target) {
      return;
    }
    target.status = "RESERVADA";
    target.audit = {
      ...target.audit,
      updatedBy,
      updatedAt: updatedAt.toISOString(),
    };
  }
}
