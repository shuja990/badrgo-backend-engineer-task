import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';

/**
 * Applies the global pipes and filters that define the API's behaviour.
 *
 * Shared by `main.ts` and the end-to-end tests on purpose: if the tests built
 * their own app without these, they would be exercising a different API than
 * the one that ships, and validation or error-shape regressions would pass.
 */
export function configureApp(app: INestApplication): INestApplication {
  // Every request body is validated against its DTO before a controller runs.
  // `forbidNonWhitelisted` rejects unknown fields outright rather than stripping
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

  return app;
}
