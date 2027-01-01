import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Logger } from 'pino';
import { CareService } from './care/care.service.js';
import { CareController } from './care/care.controller.js';
import { ConsultationVideoController, ConsultationVideoService } from './care/consultation-video.js';
import { HealthController } from './health/health.controller.js';
import { TtsController } from './platform/tts.controller.js';
import { APP_CONFIG, type AppConfig } from './platform/config.js';
import { APP_LOGGER } from './platform/logger.js';
import { DatabaseService } from './platform/database.js';
import { WorkspaceSyncController } from './platform/workspace-sync.js';
import { DisabledIdentityVerifier, FirebaseVerifier, IDENTITY_VERIFIER, IdentityGuard } from './platform/auth.js';

import { FirebaseIdentity } from './identity/firebase.js';
import { Accounts } from './identity/accounts.js';
import { Sessions } from './identity/sessions.js';
import { Staff } from './identity/staff.js';
import { StaffController } from './identity/staff.controller.js';
import { IdentityController } from './identity/identity.controller.js';
import { FarmerActivation, FarmerActivationController } from './identity/farmer-activation.js';
import { OtpDeliveryService } from './identity/otp-delivery.js';
import { FreeOtpService } from './identity/free-otp.service.js';
import { FreeOtpController } from './identity/free-otp.controller.js';
import { OutboxWorkerService } from './ops/outbox.worker.js';
import { OpsService } from './ops/ops.service.js';
import { OpsController } from './ops/ops.controller.js';
import { FinanceService } from './finance/finance.service.js';
import { FinanceController } from './finance/finance.controller.js';
import { ExtensionsService } from './extensions/extensions.service.js';
import { ExtensionsController } from './extensions/extensions.controller.js';
import { AiChatService } from './extensions/ai-chat.service.js';
import { AiChatController } from './extensions/ai-chat.controller.js';
import { VoiceTranscribeService } from './extensions/voice-transcribe.service.js';
import { VoiceTranscribeController } from './extensions/voice-transcribe.controller.js';

@Module({})
export class AppModule {
  static register(config: AppConfig, logger: Logger): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        HealthController,
        TtsController,
        IdentityController,
        FreeOtpController,
        FarmerActivationController,
        WorkspaceSyncController,
        StaffController,
        CareController,
        ConsultationVideoController,
        OpsController,
        FinanceController,
        ExtensionsController,
        AiChatController,
        VoiceTranscribeController,
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_LOGGER, useValue: logger },
        DatabaseService,
        FirebaseIdentity,
        Accounts,
        OtpDeliveryService,
        FreeOtpService,
        FarmerActivation,
        Sessions,
        Staff,
        CareService,
        ConsultationVideoService,
        OutboxWorkerService,
        OpsService,
        FinanceService,
        ExtensionsService,
        AiChatService,
        VoiceTranscribeService,
        {
          provide: IDENTITY_VERIFIER,
          useClass:
            config.AUTH_MODE === 'disabled'
              ? DisabledIdentityVerifier
              : FirebaseVerifier,
        },
        { provide: APP_GUARD, useClass: IdentityGuard },
      ],
      exports: [DatabaseService, OutboxWorkerService],
    };
  }
}
