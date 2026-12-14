import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface ErrorPayload {
  statusCode: number;
  error: string;
  message: string | string[];
  timestamp: string;
  path: string;
  requestId?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const requestIdHeader = response.getHeader('X-Request-Id');
    const reqWithId = request as Request & { id?: unknown };
    const requestId =
      typeof requestIdHeader === 'string'
        ? requestIdHeader
        : typeof reqWithId.id === 'string'
          ? reqWithId.id
          : undefined;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      let message: string | string[] = exception.message;
      let error = HttpStatus[status] ?? 'Error';

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const body = exceptionResponse as {
          message?: string | string[];
          error?: string;
        };
        if (body.message !== undefined) {
          message = body.message;
        }
        if (typeof body.error === 'string') {
          error = body.error;
        }
      }

      const payload: ErrorPayload = {
        statusCode: status,
        error,
        message,
        timestamp: new Date().toISOString(),
        path: request.originalUrl ?? request.url,
        ...(requestId ? { requestId } : {}),
      };

      response.status(status).json(payload);
      return;
    }

    this.logger.error(
      exception instanceof Error ? exception.message : 'Unhandled exception',
      exception instanceof Error ? exception.stack : undefined,
    );

    const payload: ErrorPayload = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error',
      timestamp: new Date().toISOString(),
      path: request.originalUrl ?? request.url,
      ...(requestId ? { requestId } : {}),
    };

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(payload);
  }
}
