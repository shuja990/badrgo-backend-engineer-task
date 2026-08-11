import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDatabaseOptions } from './config/database.config';
import { envValidationSchema } from './config/env.validation';
import { HealthController } from './health/health.controller';
import { UsersModule } from './users/users.module';
import { WalletsModule } from './wallets/wallets.module';
import { TransactionsModule } from './transactions/transactions.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        ...buildDatabaseOptions(process.env),
        // Applying migrations on boot keeps `docker compose up` a single step.
        // Disabled by default for local runs so migrations stay an explicit act.
        migrationsRun: configService.get<boolean>('DATABASE_RUN_MIGRATIONS_ON_BOOT') ?? false,
      }),
    }),
    UsersModule,
    WalletsModule,
    TransactionsModule,
    ReportsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
