import { describe, expect, test } from '@jest/globals';
import { workspaceLinks } from '@palito/shared/workspace-navigation';
import {
  classifyActionPresentation,
  classifyCardPresentation,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';

describe('mobile live workspace navigation and presentation', () => {
  test('resolves role metadata and workspace links from live memberships', () => {
    const profile = {
      userId: 'u-1',
      displayName: 'Dr. Vet',
      locale: 'en' as const,
      memberships: [{ role: 'VET' }],
      features: {
        calves: false,
        vaccines: true,
        alerts: true,
        partnerships: false,
        voice: true,
        financeSandbox: false,
      },
    };
    expect(resolveLiveRoleMeta(profile).key).toBe('vet');
    expect(workspaceLinks(profile).map((link) => link.href)).toEqual([
      '/care',
      '/inbox',
    ]);
  });

  test('classifies live cards and actions for native workspace rendering', () => {
    const card = classifyCardPresentation({
      id: 'animal-1',
      title: 'Shapla · LOCAL-1',
      lines: ['ACTIVE · cattle'],
    });
    expect(card.icon).toBe('paw');
    expect(card.statusBadge).toEqual({ label: 'Active', tone: 'success' });

    const action = classifyActionPresentation({
      label: 'Cancel farmer activation',
    });
    expect(action.variant).toBe('danger');
  });
});
