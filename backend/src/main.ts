import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // Every request body is validated against its DTO before a controller runs.
  // `forbidNonWhitelisted` rejects unknown fields outright rather than ignoring
  // them, so a typo like `ammount` fails loudly instead of moving zero money.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  // One error shape for every failure, so clients never have to guess.
  app.useGlobalFilters(new AllExceptionsFilter());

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
