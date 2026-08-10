import { config as loadEnvFile } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildDatabaseOptions } from './database.config';

// The TypeORM CLI runs outside the Nest application context, so it has no
// ConfigModule to read from — load the .env file manually before building
// the DataSource used by `npm run migration:run`.
loadEnvFile();

export default new DataSource(buildDatabaseOptions(process.env));
