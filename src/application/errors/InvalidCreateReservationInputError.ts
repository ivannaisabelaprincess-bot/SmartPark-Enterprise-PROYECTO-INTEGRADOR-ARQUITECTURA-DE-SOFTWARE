/** Error de aplicación para datos de entrada ausentes o con formato inválido. */
export class InvalidCreateReservationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCreateReservationInputError";
  }
}
