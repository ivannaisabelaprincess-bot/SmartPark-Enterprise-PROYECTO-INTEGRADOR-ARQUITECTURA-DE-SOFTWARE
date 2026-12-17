/** Puerto de salida para obtener la fecha y hora actual del sistema de forma determinista en pruebas. */
export interface ClockPort {
  now(): Date;
}
