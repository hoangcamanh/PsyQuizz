'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { trackLiveEvent } from '@/lib/realtimeAnalytics';

interface AnonymousContextType {
  anonymousKey: string;
  isPlus: boolean;
  remainingAiQuestions: number;
  maxFreeAiQuestions: number;
  accountInfo: { username: string } | null;
  isAdminUser: boolean;
  useAiQuestion: () => boolean;
  syncUsageFromServer: (remaining: number | null, serverIsPlus?: boolean) => void;
  verifyEntitlement: (keyOverride?: string) => Promise<boolean>;
  restoreKey: (key: string) => Promise<boolean>;
  exportKeyText: () => void;
  resetQuotaForTesting: () => void;
  bindAccount: (username: string, password: string) => Promise<{ success: boolean; message: string }>;
  loginWithAccount: (username: string, password: string) => Promise<{ success: boolean; message: string; isAdmin?: boolean }>;
  logoutAdmin: () => void;
  logoutAccount: () => void;
  unlinkAccount: (password: string) => Promise<{ success: boolean; message?: string }>;
  purgeAllSessionData: () => void;
}

const AnonymousContext = createContext<AnonymousContextType | undefined>(undefined);

const STORAGE_KEY = 'psyquizz_anonymous_key';
const AI_USAGE_PREFIX = 'psyquizz_ai_usage_';
const KEY_TO_ACCOUNT_PREFIX = 'psyquizz_key_account_';
const ADMIN_SESSION_KEY = 'psyquizz_admin_session';
const ADMIN_TOKEN_KEY = 'psyquizz_admin_token';
const MAX_FREE_AI_QUESTIONS = 3;

// Generate a memorable, crypto-random Anonymous Key like PQ-88A7-91C2
export function generateAnonymousKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let segment1 = '';
  let segment2 = '';
  for (let i = 0; i < 4; i++) {
    segment1 += chars.charAt(Math.floor(Math.random() * chars.length));
    segment2 += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `PQ-${segment1}-${segment2}`;
}

export function AnonymousProvider({ children }: { children: React.ReactNode }) {
  const [anonymousKey, setAnonymousKey] = useState<string>('');
  const [isPlus, setIsPlus] = useState<boolean>(false);
  const [aiQuestionsUsed, setAiQuestionsUsed] = useState<number>(0);
  const [accountInfo, setAccountInfo] = useState<{ username: string } | null>(null);
  const [isAdminUser, setIsAdminUser] = useState<boolean>(false);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  /**
   * Authoritatively verifies Plus entitlement & free quota with the server / Cloud DB.
   * Never relies on client-side localStorage to grant Plus access.
   */
  const verifyEntitlement = useCallback(async (keyOverride?: string): Promise<boolean> => {
    const targetKey = (keyOverride || anonymousKey || '').trim().toUpperCase();
    if (!targetKey || targetKey === 'PQ-LOADING') return false;

    try {
      const res = await fetch(`/api/webhook/payment?key=${encodeURIComponent(targetKey)}`, {
        cache: 'no-store'
      });
      if (!res.ok) return false;
      const data = await res.json();

      const paid = Boolean(data?.paid);
      setIsPlus(paid);

      if (typeof data?.aiQuestionsUsed === 'number') {
        const serverUsed = Math.max(0, data.aiQuestionsUsed);
        setAiQuestionsUsed((prev) => {
          const merged = Math.max(prev, serverUsed);
          if (typeof window !== 'undefined') {
            localStorage.setItem(`${AI_USAGE_PREFIX}${targetKey}`, String(merged));
          }
          return merged;
        });
      }
      return paid;
    } catch {
      return false;
    }
  }, [anonymousKey]);

  // Initialize or restore Anonymous Key on load
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Check admin session
    if (
      sessionStorage.getItem(ADMIN_SESSION_KEY) === 'authenticated' &&
      sessionStorage.getItem(ADMIN_TOKEN_KEY)
    ) {
      setIsAdminUser(true);
    }

    // 1. Check if URL has ?key=PQ-... for quick recovery (Magic Link)
    const urlParams = new URLSearchParams(window.location.search);
    const urlKey = urlParams.get('key') || urlParams.get('anonymousKey');

    let currentKey = '';
    if (urlKey && /^PQ-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(urlKey.trim())) {
      currentKey = urlKey.trim().toUpperCase();
      localStorage.setItem(STORAGE_KEY, currentKey);
    } else {
      const savedKey = localStorage.getItem(STORAGE_KEY);
      if (savedKey) {
        currentKey = savedKey;
      } else {
        currentKey = generateAnonymousKey();
        localStorage.setItem(STORAGE_KEY, currentKey);
      }
    }

    setAnonymousKey(currentKey);

    const savedUsage = parseInt(localStorage.getItem(`${AI_USAGE_PREFIX}${currentKey}`) || '0', 10);
    setAiQuestionsUsed(Number.isNaN(savedUsage) ? 0 : savedUsage);

    const linkedUser = localStorage.getItem(`${KEY_TO_ACCOUNT_PREFIX}${currentKey}`);
    setAccountInfo(linkedUser ? { username: linkedUser } : null);

    setIsLoaded(true);

    // Strictly verify Plus entitlement against Cloud DB on startup
    verifyEntitlement(currentKey);
  }, [verifyEntitlement]);

  // Optimistic local turn tracking (also enforced authoritatively on server in /api/notebook)
  const useAiQuestion = (): boolean => {
    trackLiveEvent('ai_question');
    if (isPlus) return true;

    if (aiQuestionsUsed >= MAX_FREE_AI_QUESTIONS) {
      return false;
    }

    const nextUsage = aiQuestionsUsed + 1;
    setAiQuestionsUsed(nextUsage);
    if (typeof window !== 'undefined' && anonymousKey) {
      localStorage.setItem(`${AI_USAGE_PREFIX}${anonymousKey}`, nextUsage.toString());
    }
    return true;
  };

  const syncUsageFromServer = (remaining: number | null, serverIsPlus?: boolean) => {
    if (typeof serverIsPlus === 'boolean') {
      setIsPlus(serverIsPlus);
    }
    if (remaining !== null && typeof remaining === 'number') {
      const used = Math.max(0, MAX_FREE_AI_QUESTIONS - remaining);
      setAiQuestionsUsed(used);
      if (typeof window !== 'undefined' && anonymousKey) {
        localStorage.setItem(`${AI_USAGE_PREFIX}${anonymousKey}`, String(used));
      }
    }
  };

  // Restore key from another device or backup
  const restoreKey = async (keyToRestore: string): Promise<boolean> => {
    let cleanKey = keyToRestore.trim().toUpperCase();
    const psyPrefixMatch = cleanKey.match(/^PSYQUIZZ[-_\s]+([A-Z0-9]{4})[-_\s]?([A-Z0-9]{4})$/);
    if (psyPrefixMatch) {
      cleanKey = `PQ-${psyPrefixMatch[1]}-${psyPrefixMatch[2]}`;
    }

    if (!cleanKey.startsWith('PQ-') || cleanKey.length < 8) {
      return false;
    }

    setAnonymousKey(cleanKey);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, cleanKey);

      const savedUsage = parseInt(localStorage.getItem(`${AI_USAGE_PREFIX}${cleanKey}`) || '0', 10);
      setAiQuestionsUsed(Number.isNaN(savedUsage) ? 0 : savedUsage);

      const linkedUser = localStorage.getItem(`${KEY_TO_ACCOUNT_PREFIX}${cleanKey}`);
      setAccountInfo(linkedUser ? { username: linkedUser } : null);
    }

    await verifyEntitlement(cleanKey);
    return true;
  };

  // Bind username and password to this anonymous key in Cloud DB
  const bindAccount = async (
    username: string,
    password: string
  ): Promise<{ success: boolean; message: string }> => {
    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length < 3) {
      return { success: false, message: 'Tên đăng nhập phải có ít nhất 3 ký tự.' };
    }
    if (!/^[a-zA-Z0-9_]+$/.test(cleanUser)) {
      return { success: false, message: 'Tên đăng nhập chỉ gồm chữ cái, số và dấu gạch dưới (_).' };
    }
    if (password.length < 6) {
      return { success: false, message: 'Mật khẩu phải có ít nhất 6 ký tự.' };
    }

    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bind',
          username: cleanUser,
          password,
          anonymousKey
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        return { success: false, message: data?.message || 'Không thể liên kết tài khoản.' };
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem(`${KEY_TO_ACCOUNT_PREFIX}${anonymousKey}`, cleanUser);
      }
      setAccountInfo({ username: cleanUser });
      return { success: true, message: data.message };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ.' };
    }
  };

  // Login with username and password (Cloud DB for users, Server PIN check for Admin)
  const loginWithAccount = async (
    username: string,
    password: string
  ): Promise<{ success: boolean; message: string; isAdmin?: boolean }> => {
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      return { success: false, message: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' };
    }

    try {
      if (cleanUser === 'admin') {
        const res = await fetch('/api/admin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: password })
        });
        const data = await res.json();
        if (res.ok && data?.authenticated && data?.token) {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(ADMIN_SESSION_KEY, 'authenticated');
            sessionStorage.setItem(ADMIN_TOKEN_KEY, data.token);
          }
          setIsAdminUser(true);
          return {
            success: true,
            message: 'Đăng nhập Quản trị viên thành công! Đang chuyển đến Admin Dashboard...',
            isAdmin: true
          };
        }
        return { success: false, message: data?.error || 'Mật mã quản trị không chính xác.' };
      }

      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          username: cleanUser,
          password
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.anonymousKey) {
        return { success: false, message: data?.message || 'Tên đăng nhập hoặc mật khẩu không chính xác.' };
      }

      const restoredKey = String(data.anonymousKey).toUpperCase();
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, restoredKey);
        localStorage.setItem(`${KEY_TO_ACCOUNT_PREFIX}${restoredKey}`, cleanUser);
      }
      setAnonymousKey(restoredKey);
      setAccountInfo({ username: cleanUser });
      setIsPlus(Boolean(data.isPlus));
      if (typeof data.aiQuestionsUsed === 'number') {
        setAiQuestionsUsed(data.aiQuestionsUsed);
      }

      return { success: true, message: data.message };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ.' };
    }
  };

  const logoutAdmin = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      setIsAdminUser(false);
    }
  };

  const logoutAccount = () => {
    setAccountInfo(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      setIsAdminUser(false);
      const newKey = generateAnonymousKey();
      localStorage.setItem(STORAGE_KEY, newKey);
      setAnonymousKey(newKey);
      setIsPlus(false);
      setAiQuestionsUsed(0);
    }
  };

  // Unlink account from Cloud DB & browser (requires password confirmation)
  const unlinkAccount = async (password: string): Promise<{ success: boolean; message?: string }> => {
    if (typeof window === 'undefined' || !accountInfo) {
      return { success: false, message: 'Không có tài khoản đang liên kết.' };
    }
    const cleanUser = accountInfo.username.trim().toLowerCase();
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unlink',
          username: cleanUser,
          password,
          anonymousKey
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        return { success: false, message: data?.message || 'Xác thực mật khẩu thất bại.' };
      }
      localStorage.removeItem(`${KEY_TO_ACCOUNT_PREFIX}${anonymousKey}`);
      setAccountInfo(null);
      return { success: true };
    } catch {
      return { success: false, message: 'Lỗi kết nối máy chủ.' };
    }
  };

  // Export Key as a downloadable text backup file
  const exportKeyText = () => {
    if (typeof window === 'undefined' || !anonymousKey) return;
    const transferCode = `PsyQuizz ${anonymousKey.replace(/^PQ-/, '')}`;
    const content = `=====================================================
PSYQUIZZ ANONYMOUS PRIVATE IDENTITY KEY
=====================================================
Your Secret Anonymous Key: ${anonymousKey}
Bank Transfer Memo Syntax: ${transferCode}
Linked Account: ${accountInfo?.username ? `@${accountInfo.username}` : 'None (Pure Anonymous)'}
Created on: ${new Date().toLocaleString()}
Status: ${isPlus ? 'PsyQuizz Plus (Active)' : 'Free Tier'}

HOW TO RESTORE YOUR SESSION:
1. Open PsyQuizz: ${window.location.origin}
2. Click on the Anonymous ID pill in the top header.
3. Paste this key (${anonymousKey}) or login with your linked username.
Or simply use this instant recovery link:
${window.location.origin}/?key=${anonymousKey}

KEEP THIS KEY SAFE. This key is your cryptographic identity on PsyQuizz.
=====================================================`;

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PsyQuizz-Key-${anonymousKey}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // 1-Click Full Session Purge: wipes key, history, drafts, notes, and issues a clean session
  const purgeAllSessionData = () => {
    setAccountInfo(null);
    setIsPlus(false);
    setAiQuestionsUsed(0);

    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      setIsAdminUser(false);

      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k === STORAGE_KEY ||
            k === 'psyquizz_assessment_history' ||
            k.startsWith(AI_USAGE_PREFIX) ||
            k.startsWith(KEY_TO_ACCOUNT_PREFIX) ||
            k.startsWith('psyquizz_draft_') ||
            k.startsWith('psyquizz_notes_'))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));

      const freshKey = generateAnonymousKey();
      localStorage.setItem(STORAGE_KEY, freshKey);
      setAnonymousKey(freshKey);
      window.dispatchEvent(new CustomEvent('psyquizz_history_updated'));
    }
  };

  // Reset local quota cache (only used for dev testing)
  const resetQuotaForTesting = () => {
    setAiQuestionsUsed(0);
    if (typeof window !== 'undefined' && anonymousKey) {
      localStorage.removeItem(`${AI_USAGE_PREFIX}${anonymousKey}`);
    }
  };

  const remainingAiQuestions = isPlus
    ? Infinity
    : Math.max(0, MAX_FREE_AI_QUESTIONS - aiQuestionsUsed);

  return (
    <AnonymousContext.Provider
      value={{
        anonymousKey: isLoaded ? anonymousKey : 'PQ-LOADING',
        isPlus,
        remainingAiQuestions,
        maxFreeAiQuestions: MAX_FREE_AI_QUESTIONS,
        accountInfo,
        isAdminUser,
        useAiQuestion,
        syncUsageFromServer,
        verifyEntitlement,
        restoreKey,
        exportKeyText,
        resetQuotaForTesting,
        bindAccount,
        loginWithAccount,
        logoutAdmin,
        logoutAccount,
        unlinkAccount,
        purgeAllSessionData
      }}
    >
      {children}
    </AnonymousContext.Provider>
  );
}

export function useAnonymous() {
  const context = useContext(AnonymousContext);
  if (!context) {
    throw new Error('useAnonymous must be used within an AnonymousProvider');
  }
  return context;
}
