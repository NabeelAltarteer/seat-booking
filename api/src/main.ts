import 'reflect-metadata';
import { hostname } from 'node:os';
import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import type { Env } from './common/env.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: new ConsoleLogger({ json: true }),
});
app.disable('x-powered-by');
app.enableShutdownHooks();

// Shows which API instance answered. The tests use it to prove both took part.
app.use((_request: Request, response: Response, next: NextFunction) => {
  response.setHeader('X-Instance', hostname());
  next();
});

const swagger = new DocumentBuilder().setTitle('Seat booking').build();
SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swagger));

await app.listen(app.get<ConfigService<Env, true>>(ConfigService).get('PORT'));
