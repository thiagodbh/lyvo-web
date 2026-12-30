// Aparelho de cada cliente no admin: agrupamento para filtro/métrica e chave da mensagem de instalação.
import type { UserRow } from './types';
import { deviceLabel } from '../../services/device';

export type DeviceGroup = 'iphone' | 'android' | 'desktop' | 'unknown';
export const DEVICE_GROUP_LABEL: Record<DeviceGroup, string> = { iphone: 'iPhone', android: 'Android', desktop: 'Computador', unknown: 'Sem dado' };

/** Usa o último CELULAR; sem celular, o último aparelho. */
export function deviceGroup(u: UserRow): DeviceGroup {
  const d = u.mobileDevice || u.device;
  if (!d) return 'unknown';
  if (d.os === 'ios') return 'iphone';
  if (d.os === 'android') return 'android';
  if (['windows', 'mac', 'linux'].includes(d.os)) return 'desktop';
  return 'unknown';
}

/** Variante da mensagem de instalação. */
export type InstallVariant = 'ios' | 'android_chrome' | 'android_samsung' | 'android_other' | 'desktop' | 'unknown';
export const INSTALL_VARIANT_LABEL: Record<InstallVariant, string> = {
  ios: 'iPhone', android_chrome: 'Android · Chrome', android_samsung: 'Android · Samsung Internet',
  android_other: 'Android · outro navegador', desktop: 'Computador', unknown: 'Aparelho desconhecido',
};
export function installVariant(u: UserRow): InstallVariant {
  const d = u.mobileDevice || u.device;
  const g = deviceGroup(u);
  if (g === 'iphone') return 'ios';
  if (g === 'android') return d?.browser === 'samsung' ? 'android_samsung' : d?.browser === 'chrome' ? 'android_chrome' : 'android_other';
  if (g === 'desktop') return 'desktop';
  return 'unknown';
}

export const userDeviceLabel = (u: UserRow) => deviceLabel((u.mobileDevice || u.device) as any);
