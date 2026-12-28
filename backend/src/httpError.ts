export class HttpError extends Error {
  readonly statusCode: number;
  readonly publicMessage: string;
  readonly headers?: Record<string, string>;

  constructor(statusCode: number, publicMessage: string, headers?: Record<string, string>) {
    super(publicMessage);
    this.statusCode = statusCode;
    this.publicMessage = publicMessage;
    this.headers = headers;
  }
}
