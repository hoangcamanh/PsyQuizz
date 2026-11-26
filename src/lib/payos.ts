import { PayOS } from '@payos/node';

let payosInstance: PayOS | null = null;

export function getPayOS(): PayOS | null {
  if (payosInstance) return payosInstance;

  const clientId = (process.env.PAYOS_CLIENT_ID || '').trim();
  const apiKey = (process.env.PAYOS_API_KEY || '').trim();
  const checksumKey = (process.env.PAYOS_CHECKSUM_KEY || '').trim();

  if (!clientId || !apiKey || !checksumKey) {
    return null;
  }

  payosInstance = new PayOS({
    clientId,
    apiKey,
    checksumKey
  });

  return payosInstance;
}

export function isPayOSConfigured(): boolean {
  return Boolean(
    (process.env.PAYOS_CLIENT_ID || '').trim() &&
      (process.env.PAYOS_API_KEY || '').trim() &&
      (process.env.PAYOS_CHECKSUM_KEY || '').trim()
  );
}
