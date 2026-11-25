import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import * as path from 'path';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TestApiController } from './modules/dolibarr/infrastructure/test-api.controller';
import { DolibarrApiClient } from './modules/dolibarr/infrastructure/dolibarr-api.client';

import { appConfig, databaseConfig, redisConfig, jwtConfig, superAdminConfig } from './config/configuration';
import { validate } from './config/env.validation';

import { DatabaseModule } from './database/database.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { SecurityModule } from './infrastructure/security/security.module';
import { AuditModule } from './modules/audit/audit.module';
import { RolesModule } from './modules/identity/roles/roles.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { SessionsModule } from './modules/identity/sessions/sessions.module';
import { UsersModule } from './modules/identity/users/users.module';
import { AuthModule } from './modules/identity/auth/auth.module';

@Module({
  imports: [
    CommonModule,
    // Configuration centralisée avec validation
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig, redisConfig, jwtConfig, superAdminConfig],
      validate,
      envFilePath: [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), 'apps/api/.env'),
      ],
    }),

    // Modules d'infrastructure globale
    DatabaseModule,
    RedisModule,
    SecurityModule,
    AuditModule,

    // Modules métier d'identité, organisations et abonnements
    RolesModule,
    OrganizationsModule,
    SubscriptionsModule,
    SessionsModule,
    UsersModule,
    AuthModule,

    // Modules existants préservés
    HttpModule,
  ],
  controllers: [AppController, TestApiController],
  providers: [AppService, DolibarrApiClient],
})
export class AppModule {}
