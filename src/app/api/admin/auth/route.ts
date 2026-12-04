import { NextRequest, NextResponse } from 'next/server';
import { getSystemReadiness } from '@/lib/cloudStore';
import {
  extractBearerToken,
  isAdminPinConfigured,
  signAdminToken,
  verifyAdminPinServer,
  verifyAdminToken
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!verifyAdminToken(token)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    readiness: getSystemReadiness()
  });
}

export async function POST(req: NextRequest) {
  try {
    if (!isAdminPinConfigured()) {
      return NextResponse.json(
        {
          authenticated: false,
          error: 'ADMIN_PIN chưa được cấu hình trên máy chủ.'
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const pin = String(body?.pin || '');

    if (!verifyAdminPinServer(pin)) {
      return NextResponse.json(
        { authenticated: false, error: 'Mật mã quản trị viên không chính xác.' },
        { status: 401 }
      );
    }

    const token = signAdminToken();
    return NextResponse.json({
      authenticated: true,
      token,
      readiness: getSystemReadiness()
    });
  } catch {
    return NextResponse.json({ authenticated: false, error: 'Bad request' }, { status: 400 });
  }
}
