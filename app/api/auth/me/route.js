import { NextResponse } from 'next/server';
import {
  getSessionUser,
  isAdminPasswordLoginConfigured,
  isDemoRoleSwitchEnabled,
  isGoogleOAuthConfigured,
} from '@/lib/auth';

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({
    user,
    googleConfigured: isGoogleOAuthConfigured(),
    adminPasswordLoginConfigured: isAdminPasswordLoginConfigured(),
    demoRoleSwitchEnabled: isDemoRoleSwitchEnabled(),
  });
}

