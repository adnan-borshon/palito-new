import { Controller, ForbiddenException, Get, Inject, Query, Req } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { IsIn } from 'class-validator';
import type { AuthRequest } from './auth.js';
import { APP_CONFIG, type AppConfig } from './config.js';
import { DatabaseService } from './database.js';

const workspaces = ['care', 'finance', 'operations'] as const;
type Workspace = typeof workspaces[number];

class RevisionQuery {
  @IsIn(workspaces)
  workspace!: Workspace;
}

function fingerprint(values: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(values)).digest('base64url');
}

@Controller('sync')
export class WorkspaceSyncController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('revisions')
  async revisions(@Req() request: AuthRequest, @Query() query: RevisionQuery) {
    const { userId, memberships } = request.principal;
    const { workspace } = query;
    const config = this.config;
    if (workspace === 'operations' && !memberships.some(member => member.role === 'ADMIN')) {
      throw new ForbiddenException();
    }
    if (workspace === 'finance' && !config.FINANCE_SANDBOX_ENABLED) {
      throw new ForbiddenException();
    }

    const topics: { topic: string; subject: string }[] = [{ topic: workspace, subject: workspace === 'operations' ? '*' : userId }];
    const accessScopes: string[] = [];
    if (workspace === 'finance') {
      if (memberships.some(member => member.role === 'VET')) {
        const grants = await this.db.prisma.claimReferralGrant.findMany({
          where: { vetId: userId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
          select: { id: true },
          orderBy: { id: 'asc' },
        });
        accessScopes.push(...grants.map(grant => 'claim:' + grant.id));
      }
      for (const { role, organizationId } of memberships) {
        if (role === 'BANK_STAFF') topics.push({ topic: 'bank', subject: organizationId });
        if (role === 'INSURER_STAFF') topics.push({ topic: 'insurer', subject: organizationId });
      }
    }

    if (workspace === 'care') {
      topics.push({ topic: 'education', subject: '*' });
      if (config.EXTENSIONS_SANDBOX_ENABLED) {
        topics.push({ topic: 'catalog', subject: '*' });
      }
      if (config.AREA_ALERTS_ENABLED || config.PARTNERSHIPS_ENABLED) {
        const area = await this.db.prisma.localArea.findUnique({
          where: { userId },
          select: { area: true, district: true, user: { select: { investor: { select: { status: true } } } } },
        });
        if (area && config.AREA_ALERTS_ENABLED) {
          topics.push({ topic: 'area-warning', subject: area.area }, { topic: 'district-warning', subject: area.district });
          accessScopes.push('area:' + area.area, 'district:' + area.district);
        }
        if (area && config.PARTNERSHIPS_ENABLED && area.user.investor?.status === 'approved') {
          topics.push({ topic: 'partnership-district', subject: area.district });
          accessScopes.push('investor:' + area.district);
        }
      }
      if (memberships.some(member => member.role === 'VET')) {
        const grants = await this.db.prisma.careGrant.findMany({
          where: { revokedAt: null, expiresAt: { gt: new Date() }, appointment: { vetId: userId } },
          select: { id: true },
          orderBy: { id: 'asc' },
        });
        accessScopes.push(...grants.map(grant => 'patient:' + grant.id));
      }
    }

    const rows = await this.db.prisma.workspaceRevision.findMany({
      where: { OR: topics },
      select: { topic: true, subject: true, revision: true },
      orderBy: [{ topic: 'asc' }, { subject: 'asc' }],
    });
    const access = fingerprint([
      userId,
      workspace,
      memberships.map(member => member.role + ':' + member.organizationId).sort(),
      accessScopes,
      config.CALVES_ENABLED, config.VACCINES_ENABLED, config.AREA_ALERTS_ENABLED,
      config.PARTNERSHIPS_ENABLED, config.EXTENSIONS_SANDBOX_ENABLED, config.PUSH_PILOT_ENABLED, config.PUSH_PROVIDER,
      config.AI_ADVISORY_PROVIDER,
      config.CONSULTATION_VIDEO_PROVIDER,
    ]);
    return {
      userId,
      access,
      revision: fingerprint([access, rows.map(row => [row.topic, row.subject, row.revision.toString()])]),
    };
  }
}
