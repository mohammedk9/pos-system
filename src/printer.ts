import { Capacitor, registerPlugin } from '@capacitor/core';
import { toBase64 } from './escpos';

interface TcpPrinterPlugin {
  print(options: { host: string; port: number; data: string }): Promise<void>;
}

// يطابق @CapacitorPlugin(name = "TcpPrinter") في ملف Java
const TcpPrinter = registerPlugin<TcpPrinterPlugin>('TcpPrinter');

export type Transport = 'android' | 'web';

export const transport = (): Transport => (Capacitor.isNativePlatform() ? 'android' : 'web');

export async function sendToPrinter(host: string, port: number, bytes: Uint8Array): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('الطباعة تعمل داخل تطبيق الأندرويد فقط. في المتصفح المعاينة فقط.');
  }
  await TcpPrinter.print({ host, port, data: toBase64(bytes) });
}