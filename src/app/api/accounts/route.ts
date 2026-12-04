import { NextRequest, NextResponse } from 'next/server';
import {
  bindCloudAccount,
  getAccountsMap,
  getAiUsage,
  getEntitlement,
  isEntitlementActive,
  normalizeAnonymousKey,
  unlinkCloudAccount
} from '@/lib/cloudStore';
import { hashAccountPassword, verifyAccountPassword } from '@/lib/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = await checkRateLimit({ key: `accounts:${ip}`, limit: 15, windowSeconds: 60 });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { action, username, password, anonymousKey } = body;
    const cleanUser = String(username || '').trim().toLowerCase();

    if (action === 'unlink') {
      const rawPwd = String(password || '');
      const normKey = normalizeAnonymousKey(String(anonymousKey || ''));
      if (!cleanUser || !normKey || !rawPwd) {
        return NextResponse.json(
          { success: false, message: 'Vui lòng nhập mật khẩu để xác nhận hủy liên kết.' },
          { status: 400 }
        );
      }

      const accounts = await getAccountsMap();
      const account = accounts[cleanUser];
      if (!account || normalizeAnonymousKey(account.key) !== normKey) {
        return NextResponse.json(
          { success: false, message: 'Không tìm thấy liên kết tài khoản hợp lệ.' },
          { status: 404 }
        );
      }

      if (!verifyAccountPassword(rawPwd, account.passwordHash)) {
        return NextResponse.json(
          { success: false, message: 'Mật khẩu xác nhận không chính xác.' },
          { status: 401 }
        );
      }

      await unlinkCloudAccount(cleanUser, normKey);
      return NextResponse.json({ success: true });
    }

    if (cleanUser.length < 3 || !/^[a-zA-Z0-9_]+$/.test(cleanUser)) {
      return NextResponse.json(
        { success: false, message: 'Tên đăng nhập phải từ 3 ký tự và chỉ gồm chữ, số, gạch dưới (_).' },
        { status: 400 }
      );
    }

    if (cleanUser === 'admin') {
      return NextResponse.json(
        { success: false, message: 'Tên đăng nhập này thuộc quyền quản trị hệ thống.' },
        { status: 403 }
      );
    }

    const rawPassword = String(password || '');
    if (rawPassword.length < 6 && action === 'bind') {
      return NextResponse.json(
        { success: false, message: 'Mật khẩu phải có ít nhất 6 ký tự.' },
        { status: 400 }
      );
    }

    const accounts = await getAccountsMap();

    if (action === 'bind') {
      const normKey = normalizeAnonymousKey(String(anonymousKey || ''));
      if (!normKey || normKey === 'PQ-LOADING') {
        return NextResponse.json({ success: false, message: 'Khóa ẩn danh không hợp lệ.' }, { status: 400 });
      }

      if (accounts[cleanUser] && accounts[cleanUser].key !== normKey) {
        return NextResponse.json(
          { success: false, message: 'Tên đăng nhập này đã được sử dụng. Vui lòng chọn tên khác.' },
          { status: 409 }
        );
      }

      await bindCloudAccount({
        username: cleanUser,
        passwordHash: hashAccountPassword(rawPassword),
        key: normKey,
        createdAt: new Date().toISOString()
      });

      return NextResponse.json({
        success: true,
        message: `Đã liên kết tài khoản @${cleanUser} vào mã ${normKey} thành công!`,
        anonymousKey: normKey
      });
    }

    if (action === 'login') {
      const account = accounts[cleanUser];
      if (!account || !verifyAccountPassword(rawPassword, account.passwordHash)) {
        return NextResponse.json(
          { success: false, message: 'Tên đăng nhập hoặc mật khẩu không chính xác.' },
          { status: 401 }
        );
      }

      const [entitlement, aiQuestionsUsed] = await Promise.all([
        getEntitlement(account.key),
        getAiUsage(account.key)
      ]);

      return NextResponse.json({
        success: true,
        message: `Đăng nhập thành công! Đã đồng bộ mã ${account.key}.`,
        username: account.username,
        anonymousKey: account.key,
        isPlus: isEntitlementActive(entitlement),
        aiQuestionsUsed
      });
    }

    return NextResponse.json({ success: false, message: 'Hành động không hợp lệ.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, message: msg }, { status: 500 });
  }
}
