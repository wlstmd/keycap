import { api } from './api.js';

const KEY = 'keycap-premium-unlocked';

export function isPremiumUnlocked() {
  return localStorage.getItem(KEY) === '1';
}

// 코드 1개 = 펀딩 리워드로 전달되는 1회용 잠금해제 코드.
// 서버가 원자적인 UPDATE ... WHERE redeemed_at IS NULL 로 중복 사용을 막는다.
export async function redeemCode(code, name) {
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, message: '코드를 입력해주세요' };

  try {
    const { ok } = await api('redeem', { code: trimmed, name: (name || '').trim().slice(0, 12) });

    if (!ok) {
      return { ok: false, message: '유효하지 않거나 이미 사용된 코드예요' };
    }

    localStorage.setItem(KEY, '1');
    return { ok: true, message: '프리미엄 캐릭터·스위치가 해제됐어요!' };
  } catch {
    return { ok: false, message: '해제에 실패했어요, 다시 시도해주세요' };
  }
}
