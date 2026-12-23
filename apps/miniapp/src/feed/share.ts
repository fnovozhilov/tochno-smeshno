import type { ContentCard } from '@ts/core';
import { api } from '../api/client';
import { platform } from '../platform';

/**
 * «Поделиться»: сервер готовит сообщение с картинкой, Telegram показывает окно выбора чата.
 * Старые версии Telegram (до Bot API 8.0) или ошибка подготовки — запасной вариант: ссылка с текстом.
 */
export async function shareCard(card: ContentCard): Promise<'sent' | 'cancelled' | 'fallback' | 'error'> {
  let prep;
  try {
    prep = await api.sharePrepare(card.id);
  } catch {
    return 'error';
  }
  if (prep.preparedMessageId) {
    const sent = await platform.shareMessage(prep.preparedMessageId);
    if (sent !== null) {
      api.shareResult(prep.shareId, sent);
      return sent ? 'sent' : 'cancelled';
    }
  }
  api.shareResult(prep.shareId, null);
  platform.openLink(prep.fallbackUrl);
  return 'fallback';
}

/** «Пригласить друга»: сообщение с картинкой-приглашением и кнопкой «Открыть». */
export async function inviteFriend(): Promise<'sent' | 'cancelled' | 'fallback' | 'error'> {
  let prep;
  try {
    prep = await api.invitePrepare();
  } catch {
    return 'error';
  }
  if (prep.preparedMessageId) {
    const sent = await platform.shareMessage(prep.preparedMessageId);
    if (sent !== null) {
      api.inviteResult(sent);
      return sent ? 'sent' : 'cancelled';
    }
  }
  api.inviteResult(null);
  platform.openLink(prep.fallbackUrl);
  return 'fallback';
}
