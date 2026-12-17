import type { ClockPort } from "../../../application/ports/out/ClockPort.js";

/** Adaptador secundario del reloj del sistema. */
export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }
}
