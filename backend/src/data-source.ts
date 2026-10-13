import 'dotenv/config';
import { DataSource } from 'typeorm';
import { join } from 'path';

// DB_NAME default matches docker-compose.yml and .env.example
export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  username: process.env.DB_USERNAME ?? 'postgres',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'mesh_staging',

  entities: [join(__dirname, '**', '*.entity.{ts,js}')],
  migrations: [join(__dirname, 'migrations', '*.{ts,js}')],

  synchronize: false,
  logging: process.env.NODE_ENV !== 'production',
});
