import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { ApiException } from '../models/DomainModels';

@Catch()
export class ErrorHandlerMiddleware implements ExceptionFilter {
  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let erro = 'Erro interno no servidor.';
    let detalhes: unknown = undefined;

    if (exception instanceof ApiException) {
      status = exception.statusCode;
      erro = exception.message;
      detalhes = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        erro = body;
      } else if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        erro = String(obj['message'] ?? exception.message);
      }
      if (status === HttpStatus.NOT_FOUND) {
        erro = `Rota não encontrada: ${request.method} ${request.originalUrl}`;
      }
    } else if (exception instanceof Error) {
      erro = exception.message || erro;
    }

    response.status(status).json({
      status,
      erro,
      ...(detalhes !== undefined ? { detalhes } : {}),
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    });
  }
}

@Injectable()
export class HttpLoggerMiddleware implements NestMiddleware {
  public use(req: Request, res: Response, next: NextFunction): void {
    const start = Date.now();
    res.on('finish', () => {
      if (process.env.NODE_ENV !== 'test') {
        const elapsed = Date.now() - start;
        console.log(
          `[API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${elapsed}ms)`,
        );
      }
    });
    next();
  }
}
