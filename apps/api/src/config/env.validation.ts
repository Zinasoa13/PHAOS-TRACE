import { plainToInstance, Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, validateSync } from 'class-validator';

enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  PORT: number = 3000;

  @IsString()
  POSTGRES_HOST = 'localhost';

  @Type(() => Number)
  @IsNumber()
  POSTGRES_PORT = 5432;

  @IsString()
  POSTGRES_USER = 'phaos_admin';

  @IsString()
  POSTGRES_PASSWORD = 'admin123**';

  @IsString()
  POSTGRES_DB = 'phaos_trace_db';

  @IsString()
  REDIS_HOST = 'localhost';

  @Type(() => Number)
  @IsNumber()
  REDIS_PORT = 6379;

  @IsString()
  @IsOptional()
  REDIS_PASSWORD?: string;

  @IsString()
  JWT_ACCESS_SECRET = 'phaos_access_secret_token_secure_key_2026_trace';

  @IsString()
  JWT_ACCESS_EXPIRES_IN = '15m';

  @IsString()
  JWT_REFRESH_SECRET = 'phaos_refresh_secret_token_secure_key_2026_trace';

  @IsString()
  JWT_REFRESH_EXPIRES_IN = '7d';

  @IsString()
  SUPER_ADMIN_USERNAME = 'superadmin';

  @IsString()
  SUPER_ADMIN_EMAIL = 'admin@phaos-trace.org';

  @IsString()
  SUPER_ADMIN_PASSWORD = 'PhaosAdmin2026!Secure';
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(`Erreur de validation de la configuration : ${errors.toString()}`);
  }
  return validatedConfig;
}
