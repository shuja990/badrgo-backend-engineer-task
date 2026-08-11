import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './common/configure-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // Same pipes and filters the end-to-end tests use, so tests exercise the
  // API that actually ships.
  configureApp(app);

  const corsOrigins = configService
    .get<string>('CORS_ORIGINS', 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: corsOrigins });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Badrgo Operations Wallet API')
    .setDescription(
      'Wallet operations for a ride-hailing style platform: users, wallets, ledger ' +
        'transactions with idempotent credit/debit, and daily reporting.',
    )
    .setVersion('1.0')
    .addTag('Users')
    .addTag('Wallets')
    .addTag('Transactions')
    .addTag('Reports')
    .addTag('Health')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig), {
    swaggerOptions: { persistAuthorization: true },
  });

  const port = configService.get<number>('PORT', 4000);
  await app.listen(port, '0.0.0.0');

  console.log(`API listening on http://localhost:${port}`);
  console.log(`Swagger UI available at http://localhost:${port}/docs`);
}

void bootstrap();
