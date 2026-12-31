import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { invalidRequest } from './common/app-error.js';
import { parseEnv } from './common/env.js';
import { ErrorFilter } from './common/error.filter.js';
import { UserGuard } from './common/user.guard.js';
import { DbModule } from './db/db.module.js';
import { EventsModule } from './events/events.module.js';
import { HoldsModule } from './holds/holds.module.js';
import { MeModule } from './me/me.module.js';
import { WaitlistModule } from './waitlist/waitlist.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate: parseEnv }),
    DbModule,
    EventsModule,
    HoldsModule,
    MeModule,
    WaitlistModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_GUARD, useClass: UserGuard },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        exceptionFactory: (errors) =>
          invalidRequest(
            errors.flatMap((error) => Object.values(error.constraints ?? {})).join('; '),
          ),
      }),
    },
  ],
})
export class AppModule {}
