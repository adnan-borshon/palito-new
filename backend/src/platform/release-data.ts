import type { PrismaClient } from '../generated/prisma/client.js';
import { ConfigurationError } from './config.js';

// One read-only snapshot. Never return names, contact details or record identifiers.
// The financial and commerce tables below have only sandbox writers through migration 22.
// Revisit these predicates with the first migration that allows live provider records.
export async function assertReleaseData(db: Pick<PrismaClient, '$queryRaw'>): Promise<void> {
  const [flags] = await db.$queryRaw<Array<Record<string, boolean>>>`
    SELECT
      EXISTS (
        SELECT 1 FROM palito.users WHERE
          firebase_uid LIKE 'synthetic-m2-%' OR firebase_uid LIKE 'palito-local-%'
          OR id BETWEEN '10000000-0000-4000-8000-000000000001' AND '10000000-0000-4000-8000-000000000004'
          OR id BETWEEN 'a0110000-0000-4000-8000-000000000001' AND 'a0110000-0000-4000-8000-000000000002'
          OR id BETWEEN 'a0110000-0000-4000-8000-000000000010' AND 'a0110000-0000-4000-8000-000000000013'
      ) AS sample_accounts,
      EXISTS (
        SELECT 1 FROM palito.organizations WHERE id = '40000000-0000-4000-8000-000000000001'
          OR id BETWEEN 'a0110000-0000-4000-8000-000000000020' AND 'a0110000-0000-4000-8000-000000000023'
        UNION ALL
        SELECT 1 FROM palito.farms WHERE
          id BETWEEN '20000000-0000-4000-8000-000000000001' AND '20000000-0000-4000-8000-000000000002'
          OR id BETWEEN 'a0110000-0000-4000-8000-000000000030' AND 'a0110000-0000-4000-8000-000000000031'
        UNION ALL
        SELECT 1 FROM palito.animals WHERE
          id BETWEEN '30000000-0000-4000-8000-000000000001' AND '30000000-0000-4000-8000-000000000002'
          OR id BETWEEN 'a0110000-0000-4000-8000-000000000040' AND 'a0110000-0000-4000-8000-000000000041'
      ) AS sample_records,
      EXISTS (
        SELECT 1 FROM palito.users WHERE status = 'ACTIVE' AND firebase_uid IS NULL
      ) AS unlinked_active_accounts,
      EXISTS (
        SELECT 1 FROM palito.ledger_accounts
        UNION ALL SELECT 1 FROM palito.payment_intents
        UNION ALL SELECT 1 FROM palito.provider_events
        UNION ALL SELECT 1 FROM palito.loan_quotes
        UNION ALL SELECT 1 FROM palito.insurance_policies
      ) AS sandbox_finance,
      EXISTS (
        SELECT 1 FROM palito.products
        UNION ALL SELECT 1 FROM palito.orders
      ) AS sandbox_commerce,
      EXISTS (
        SELECT 1 FROM palito.devices WHERE telemetry_protocol = 'sandbox'
        UNION ALL SELECT 1 FROM palito.ai_requests WHERE model_id = 'sandbox-vet-triage-v1'
        UNION ALL SELECT 1 FROM palito.consultation_call_sessions WHERE provider = 'SANDBOX_WEBRTC'
      ) AS simulated_services
  `;
  if (!flags) throw new ConfigurationError('Release data check returned no result');
  const blockers = Object.keys(flags).filter(key => flags[key] !== false);
  if (blockers.length) throw new ConfigurationError(`Release data check failed for ${blockers.join(', ')}`);
}
