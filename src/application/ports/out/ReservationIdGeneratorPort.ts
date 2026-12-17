/** Puerto de salida para generar identificadores y códigos únicos de reserva. */
export interface ReservationIdGeneratorPort {
  nextId(): string;
  nextCode(spotId: number): string;
}
