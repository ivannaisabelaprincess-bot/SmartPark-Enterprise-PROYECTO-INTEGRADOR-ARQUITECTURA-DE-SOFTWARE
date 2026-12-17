import type { Pool } from "pg";
import type {
  ParkingSpotFilter,
  ParkingSpotRepositoryPort,
} from "../../../application/ports/out/ParkingSpotRepositoryPort.js";
import type {
  ParkingSpot,
  ParkingSpotStatus,
  VehicleType,
} from "../../../domain/parkingSpot.js";

interface ParkingSpotRow {
  id: number;
  site_id: number;
  site_name: string;
  code: string;
  vehicle_type: VehicleType;
  status: ParkingSpotStatus;
  base_rate: string | number;
  peak_multiplier: string | number;
  peak_window_start: string;
  peak_window_end: string;
  created_by: string;
  created_at: Date | string;
  updated_by: string;
  updated_at: Date | string;
}

function mapSpotRow(row: ParkingSpotRow): ParkingSpot {
  return {
    id: row.id,
    siteId: row.site_id,
    siteName: row.site_name,
    code: row.code,
    vehicleType: row.vehicle_type,
    status: row.status,
    baseRate: Number(row.base_rate),
    peakMultiplier: Number(row.peak_multiplier),
    peakWindowStart: String(row.peak_window_start),
    peakWindowEnd: String(row.peak_window_end),
    audit: {
      createdBy: row.created_by,
      createdAt: new Date(row.created_at).toISOString(),
      updatedBy: row.updated_by,
      updatedAt: new Date(row.updated_at).toISOString(),
    },
  };
}

const BASE_SELECT = `
  SELECT
    p.id,
    p.sede_id AS site_id,
    s.nombre AS site_name,
    p.codigo AS code,
    p.tipo_vehiculo AS vehicle_type,
    p.estado AS status,
    COALESCE(t.tarifa_base, 1.50) AS base_rate,
    COALESCE(t.multiplicador_pico, 1.00) AS peak_multiplier,
    COALESCE(t.franja_inicio::text, '07:00:00') AS peak_window_start,
    COALESCE(t.franja_fin::text, '19:00:00') AS peak_window_end,
    p.creado_por AS created_by,
    p.creado_en AS created_at,
    p.actualizado_por AS updated_by,
    p.actualizado_en AS updated_at
  FROM plazas p
  INNER JOIN sedes s ON s.id = p.sede_id
  LEFT JOIN LATERAL (
    SELECT tarifa_base, multiplicador_pico, franja_inicio, franja_fin
    FROM tarifas_dinamicas
    WHERE sede_id = p.sede_id
    ORDER BY id DESC
    LIMIT 1
  ) t ON true
`;

/** Adaptador secundario PostgreSQL para consultas y estado de plazas. */
export class PostgresParkingSpotRepository implements ParkingSpotRepositoryPort {
  constructor(private readonly pool: Pool) {}

  async findById(id: number): Promise<ParkingSpot | null> {
    const result = await this.pool.query<ParkingSpotRow>(`${BASE_SELECT} WHERE p.id = $1`, [id]);
    const row = result.rows[0];
    return row ? mapSpotRow(row) : null;
  }

  async findAll(filter?: ParkingSpotFilter): Promise<ParkingSpot[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (filter?.siteId !== undefined) {
      values.push(filter.siteId);
      conditions.push(`p.sede_id = $${values.length}`);
    }
    if (filter?.vehicleType !== undefined) {
      values.push(filter.vehicleType);
      conditions.push(`p.tipo_vehiculo = $${values.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await this.pool.query<ParkingSpotRow>(
      `${BASE_SELECT} ${whereClause} ORDER BY p.id ASC`,
      values,
    );
    return result.rows.map(mapSpotRow);
  }

  async markAsReserved(id: number, updatedBy: string, updatedAt: Date): Promise<void> {
    await this.pool.query(
      `UPDATE plazas
       SET estado = 'RESERVADA', actualizado_por = $2, actualizado_en = $3
       WHERE id = $1`,
      [id, updatedBy, updatedAt.toISOString()],
    );
  }
}
