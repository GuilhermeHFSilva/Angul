import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { ApiRouter } from './routes/ApiRouter';
import { ErrorHandlerMiddleware } from './middlewares/ErrorHandlerMiddleware';
import { DatabaseConnection } from './config/DatabaseConnection';

export class AppServer {
  private app: INestApplication | null = null;
  private readonly port: number;

  constructor(port = Number(process.env.PORT || 3000)) {
    this.port = port;
  }

  public async createApp(): Promise<INestApplication> {
    if (this.app) return this.app;

    const db = DatabaseConnection.getInstance();
    await db.initialize();

    const app = await NestFactory.create(ApiRouter, {
      logger: process.env.NODE_ENV === 'test' ? false : ['log', 'warn', 'error'],
    });

    app.use(json({ limit: '5mb' }));
    app.use(urlencoded({ extended: true, limit: '5mb' }));

    app.enableCors({
      origin: [
        'http://localhost:4200',
        'http://127.0.0.1:4200',
        'http://localhost:3000',
      ],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: false,
    });

    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ErrorHandlerMiddleware());
    await app.init();

    this.app = app;
    return app;
  }

  public async start(): Promise<void> {
    const app = await this.createApp();
    await app.listen(this.port);
    const db = DatabaseConnection.getInstance();
    console.log(
      `[NestJS] Servidor Tabela de Vida Ecológica rodando em http://localhost:${this.port}/api (driver=${db.getDriver()})`,
    );
  }

  public async stop(): Promise<void> {
    if (this.app) {
      await this.app.close();
      this.app = null;
    }
    await DatabaseConnection.getInstance().close();
  }
}
