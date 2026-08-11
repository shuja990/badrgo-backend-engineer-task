import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import {
  PG_CHECK_VIOLATION,
  PG_UNIQUE_VIOLATION,
  getPostgresErrorCode,
} from '../database/postgres-error';

/**
 * Single error shape for the whole API.
 *
 * `code` is the stable, machine-readable field the frontend branches on;
 * `message` is for humans and may be reworded freely. Validation problems are
 * listed in `details` so a form can highlight individual fields.
 */
interface ErrorDescription {
  statusCode: number;
  code: string;
  message: string;
  details?: string[];
}

interface ErrorResponseBody extends ErrorDescription {
  path: string;
  timestamp: string;
  /** Extras carried by domain exceptions, such as transactionId. */
  [additionalField: string]: unknown;
}

/** Fallback mapping from HTTP status to an error code. */
const STATUS_CODE_NAMES: Readonly<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'BUSINESS_RULE_VIOLATION',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_ERROR',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    const body = this.buildErrorBody(exception, request.url);

    // Only genuine server faults are logged with a stack trace; expected
    // rejections such as insufficient funds are normal operation, not incidents.
    if (body.statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.url} failed: ${this.describe(exception)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(body.statusCode).json(body);
  }

  private buildErrorBody(exception: unknown, path: string): ErrorResponseBody {
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      return { ...this.fromHttpException(exception), path, timestamp };
    }

    if (exception instanceof QueryFailedError) {
      return { ...this.fromDatabaseError(exception), path, timestamp };
    }

    // Anything unrecognised is a bug. The client gets a generic message; the
    // detail goes to the log, never into the HTTP response.
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      path,
      timestamp,
    };
  }

  private fromHttpException(exception: HttpException): ErrorDescription {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'string') {
      return { statusCode, code: this.codeForStatus(statusCode), message: response };
    }

    // The body's own statusCode is pulled out and discarded so that the value
    // from getStatus() above wins, rather than being overwritten by the copy
    // carried inside a domain exception's payload.
    const {
      message,
      error,
      statusCode: bodyStatusCode,
      ...rest
    } = response as Record<string, unknown>;
    void bodyStatusCode;

    // The global ValidationPipe reports one message per failed constraint.
    const details = Array.isArray(message) ? (message as string[]) : undefined;
    const summary = details
      ? `Request validation failed: ${details.length} problem${details.length === 1 ? '' : 's'}`
      : ((message as string) ?? (error as string) ?? 'Request failed');

    return {
      statusCode,
      code: (rest.code as string) ?? this.codeForStatus(statusCode),
      message: summary,
      ...(details ? { details } : {}),
      // Preserves extras carried by domain exceptions, such as transactionId.
      ...rest,
    };
  }

  /**
   * Translates constraint violations that reached the client without being
   * handled in a service. These indicate the database caught something the
   * application layer should have, so the response stays useful while the
   * underlying SQL is never exposed.
   */
  private fromDatabaseError(exception: QueryFailedError): ErrorDescription {
    const code = getPostgresErrorCode(exception);

    if (code === PG_UNIQUE_VIOLATION) {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'DUPLICATE_RESOURCE',
        message: 'A record with these details already exists',
      };
    }

    if (code === PG_CHECK_VIOLATION) {
      return {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'CONSTRAINT_VIOLATION',
        message: 'The operation was rejected because it would violate a data integrity rule',
      };
    }

    this.logger.error(`Unhandled database error ${code}: ${exception.message}`);
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'DATABASE_ERROR',
      message: 'An unexpected database error occurred',
    };
  }

  private codeForStatus(statusCode: number): string {
    return STATUS_CODE_NAMES[statusCode] ?? 'ERROR';
  }

  private describe(exception: unknown): string {
    return exception instanceof Error ? exception.message : String(exception);
  }
}
