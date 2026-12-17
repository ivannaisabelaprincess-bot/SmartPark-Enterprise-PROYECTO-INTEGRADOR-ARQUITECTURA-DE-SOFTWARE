import type { Pool } from "pg";
import type {
  ReservationFilter,
  ReservationRepositoryPort,
} from "../../../application/ports/out/ReservationRepositoryPort.js";
import type { VehicleType } from "../../../domain/parkingSpot.js";
import {
  ReservationOverlapError,
  type ParkingReservation,
  type ReservationStatus,
} from "../../../domain/reservation.js";

interface ReservationRow {
  id: string;
  reservation_code: string;
  site_id: number;
  parking_spot_id: number;
  parking_spot_code: string;
  driver: string;
  vehicle_plate: string;
  vehicle_type: VehicleType;
  starts_at: Date | string;
  ends_at: Date | string;
  applied_base_rate: string | number;
  applied_multiplier: string | number;
  status: ReservationStatus;
  created_by: string;
  created_at: Date | string;
  updated_by: string;
  updated_at: Date | string;
}

function mapReservationRow(row: ReservationRow): ParkingReservation {
  return {
    id: row.id,
    reservationCode: row.reservation_code,
    siteId: row.site_id,
    parkingSpotId: row.parking_spot_id,
    parkingSpotCode: row.parking_spot_code,
    driver: row.driver,
    vehiclePlate: row.vehicle_plate,
    vehicleType: row.vehicle_type,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    appliedBaseRate: Number(row.applied_base_rate),
    appliedMultiplier: Number(row.applied_multiplier),
    status: row.status,
    audit: {
      createdBy: row.created_by,
      createdAt: new Date(row.created_at).toISOString(),
      updatedBy: row.updated_by,
      updatedAt: new Date(row.updated_at).toISOString(),
    },
  };
}

const SELECT_RESERVATION = `
  SELECT
    id,
    codigo_reserva AS reservation_code,
    sede_id AS site_id,
    plaza_id AS parking_spot_id,
    codigo_plaza AS parking_spot_code,
    conductor AS driver,
    placa_vehiculo AS vehicle_plate,
    tipo_vehiculo AS vehicle_type,
    hora_inicio AS starts_at,
    hora_fin AS ends_at,
    tarifa_base_aplicada AS applied_base_rate,
    multiplicador_aplicado AS applied_multiplier,
    estado AS status,
    creado_por AS created_by,
    creado_en AS created_at,
    actualizado_por AS updated_by,
    actualizado_en AS updated_at
  FROM reservas
`;

/**
 * Adaptador secundario PostgreSQL para reservas.
 * Aplica bloqueo pesimista granular por plaza (SELECT ... FOR UPDATE) en save()
 * para garantizar R-01 / QA-02 bajo concurrencia extrema.
 */
export class PostgresReservationRepository implements ReservationRepositoryPort {
  constructor(private readonly pool: Pool) {}

  async findConfirmedBySpot(parkingSpotId: number): Promise<ParkingReservation[]> {
    const result = await this.pool.query<ReservationRow>(
      `${SELECT_RESERVATION}
       WHERE plaza_id = $1 AND estado = 'CONFIRMADA'
       ORDER BY hora_inicio ASC`,
      [parkingSpotId],
    );
    return result.rows.map(mapReservationRow);
  }

  async findConfirmedOverlapping(startsAt: Date, endsAt: Date): Promise<ParkingReservation[]> {
    const result = await this.pool.query<ReservationRow>(
      `${SELECT_RESERVATION}
       WHERE estado = 'CONFIRMADA'
         AND hora_inicio < $2
         AND hora_fin > $1`,
      [startsAt.toISOString(), endsAt.toISOString()],
    );
    return result.rows.map(mapReservationRow);
  }

  async save(reservation: ParkingReservation): Promise<ParkingReservation> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      // Bloqueo granular por fila de plaza para serializar solicitudes concurrentes (QA-02 / R-01)
      await client.query("SELECT id FROM plazas WHERE id = $1 FOR UPDATE", [
        reservation.parkingSpotId,
      ]);

      const overlapCheck = await client.query<{ id: string }>(
        `SELECT id FROM reservas
         WHERE plaza_id = $1
           AND estado = 'CONFIRMADA'
           AND hora_inicio < $3
           AND hora_fin > $2
         LIMIT 1`,
        [reservation.parkingSpotId, reservation.startsAt, reservation.endsAt],
      );

      if (overlapCheck.rows.length > 0) {
        throw new ReservationOverlapError(reservation.parkingSpotCode, []);
      }

      const inserted = await client.query<ReservationRow>(
        `INSERT INTO reservas (
          id, codigo_reserva, sede_id, plaza_id, codigo_plaza, conductor,
          placa_vehiculo, tipo_vehiculo, hora_inicio, hora_fin,
          tarifa_base_aplicada, multiplicador_aplicado, estado,
          creado_por, creado_en, actualizado_por, actualizado_en
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10,
          $11, $12, $13,
          $14, $15, $16, $17
        )
        RETURNING
          id, codigo_reserva AS reservation_code, sede_id AS site_id,
          plaza_id AS parking_spot_id, codigo_plaza AS parking_spot_code,
          conductor AS driver, placa_vehiculo AS vehicle_plate,
          tipo_vehiculo AS vehicle_type, hora_inicio AS starts_at,
          hora_fin AS ends_at, tarifa_base_aplicada AS applied_base_rate,
          multiplicador_aplicado AS applied_multiplier, estado AS status,
          creado_por AS created_by, creado_en AS created_at,
          actualizado_por AS updated_by, actualizado_en AS updated_at`,
        [
          reservation.id,
          reservation.reservationCode,
          reservation.siteId,
          reservation.parkingSpotId,
          reservation.parkingSpotCode,
          reservation.driver,
          reservation.vehiclePlate,
          reservation.vehicleType,
          reservation.startsAt,
          reservation.endsAt,
          reservation.appliedBaseRate,
          reservation.appliedMultiplier,
          reservation.status,
          reservation.audit.createdBy,
          reservation.audit.createdAt,
          reservation.audit.updatedBy,
          reservation.audit.updatedAt,
        ],
      );

      await client.query("COMMIT");
      return mapReservationRow(inserted.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async findAll(filter?: ReservationFilter): Promise<ParkingReservation[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (filter?.siteId !== undefined) {
      values.push(filter.siteId);
      conditions.push(`sede_id = $${values.length}`);
    }
    if (filter?.parkingSpotId !== undefined) {
      values.push(filter.parkingSpotId);
      conditions.push(`plaza_id = $${values.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await this.pool.query<ReservationRow>(
      `${SELECT_RESERVATION} ${whereClause} ORDER BY creado_en DESC`,
      values,
    );
    return result.rows.map(mapReservationRow);
  }
}
