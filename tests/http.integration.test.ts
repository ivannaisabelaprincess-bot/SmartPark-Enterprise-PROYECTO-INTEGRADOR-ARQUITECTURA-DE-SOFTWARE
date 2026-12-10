import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("HTTP Adapter - Primer Flujo SmartPark (CU-01)", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp({ storageDriver: "memory" });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const address = server.address();
        if (address && typeof address === "object") {
          baseUrl = `http://127.0.0.1:${address.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("GET /health responde 200 con metadata hexagonal", async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = (await response.json()) as { status: string; architecture: string };

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.architecture).toBe("hexagonal");
  });

  it("ejecuta el flujo completo: consultar plazas, crear reserva, bloquear traslape (409) y listar", async () => {
    const spotsRes = await fetch(`${baseUrl}/api/parking-spots?vehicleType=AUTO`);
    const spotsBody = (await spotsRes.json()) as { total: number; parkingSpots: Array<{ code: string }> };
    expect(spotsRes.status).toBe(200);
    expect(spotsBody.total).toBe(2);

    const createRes = await fetch(`${baseUrl}/api/reservations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parkingSpotId: 1,
        driver: "ivanna.demo",
        vehiclePlate: "MBA-2026",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T14:00:00Z",
        endsAt: "2026-12-10T16:00:00Z",
      }),
    });
    const createdBody = (await createRes.json()) as {
      reservation: { id: string; audit: { createdBy: string; createdAt: string } };
      domainEvent: { eventName: string };
    };
    expect(createRes.status).toBe(201);
    expect(createdBody.reservation.audit.createdBy).toBe("ivanna.demo");
    expect(createdBody.domainEvent.eventName).toBe("Reserva_Realizada");

    // Intento con traslape horario -> 409 Conflict con alternativas
    const conflictRes = await fetch(`${baseUrl}/api/reservations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parkingSpotId: 1,
        driver: "otro.conductor",
        vehiclePlate: "ABC-0001",
        vehicleType: "AUTO",
        startsAt: "2026-12-10T15:00:00Z",
        endsAt: "2026-12-10T17:00:00Z",
      }),
    });
    const conflictBody = (await conflictRes.json()) as {
      error: string;
      suggestedAlternatives: Array<{ code: string }>;
    };
    expect(conflictRes.status).toBe(409);
    expect(conflictBody.error).toBe("ReservationOverlapError");
    expect(conflictBody.suggestedAlternatives.map((s) => s.code)).toEqual(["A-02"]);

    // Listar reservas creadas
    const listRes = await fetch(`${baseUrl}/api/reservations`);
    const listBody = (await listRes.json()) as { total: number };
    expect(listRes.status).toBe(200);
    expect(listBody.total).toBe(1);
  });
});
