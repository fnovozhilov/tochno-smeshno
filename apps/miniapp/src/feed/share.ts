import type { ContentCard } from '@ts/core';
import { api } from '../api/client';
import { platform } from '../platform';

/**
 * «Поделиться»: сервер готовит сообщение.
 * VK — окно «Поделиться» (VKWebAppShare): текст анекдота и ссылка уходят в личку от имени пользователя.
 * Telegram — подготовленное сообщение с картинкой; старые версии — запасная ссылка с текстом.
 * Пересылка засчитывается только после подтверждения платформы; отмена тоже пишется в журнал.
 */
export async function shareCard(card: ContentCard): Promise<'sent' | 'cancelled' | 'fallback' | 'error'> {
  let prep;
  try {
    prep = await api.sharePrepare(card.id);
  } catch {
    return 'error';
  }
  if (prep.vkShare && platform.shareLink) {
    const sent = await platform.shareLink(prep.vkShare.link, prep.vkShare.text);
    if (sent !== null) {
      api.shareResult(prep.shareId, sent);
      return sent ? 'sent' : 'cancelled';
    }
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

/** «Пригласить друга»: VK — ссылка и текст в личку; Telegram — картинка-приглашение с кнопкой. */
export async function inviteFriend(): Promise<'sent' | 'cancelled' | 'fallback' | 'error'> {
  let prep;
  try {
    prep = await api.invitePrepare();
  } catch {
    return 'error';
  }
  if (prep.vkShare && platform.shareLink) {
    const sent = await platform.shareLink(prep.vkShare.link, prep.vkShare.text);
    if (sent !== null) {
      api.inviteResult(sent);
      return sent ? 'sent' : 'cancelled';
    }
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