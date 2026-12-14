// Tracks recent OTP / incoming-call notification message IDs per Telegram user
// and temporary waiting notices per (telegramId, number) for auto-cleanup.
const userMessageMap = new Map();
const waitingNoticeMap = new Map();

const trackUserBotMessage = (telegramId, messageId) => {
  if (!telegramId || !messageId) return;
  const key = String(telegramId);
  const list = userMessageMap.get(key) || [];
  list.push(messageId);
  if (list.length > 50) {
    list.splice(0, list.length - 50);
  }
  userMessageMap.set(key, list);
};

const clearUserBotMessages = async (telegram, telegramId) => {
  if (!telegram || !telegramId) return;
  const key = String(telegramId);
  const list = userMessageMap.get(key);
  if (!list || list.length === 0) return;

  userMessageMap.delete(key);
  await Promise.allSettled(
    list.map((msgId) => telegram.deleteMessage(key, msgId).catch(() => {}))
  );
};

const _waitingKey = (telegramId, number) => {
  const digits = String(number || '').replace(/\D/g, '');
  return `${telegramId}:${digits}`;
};

const trackWaitingNotice = (telegramId, number, messageId) => {
  if (!telegramId || !number || !messageId) return;
  const key = _waitingKey(telegramId, number);
  const list = waitingNoticeMap.get(key) || [];
  list.push(messageId);
  waitingNoticeMap.set(key, list);
};

const consumeWaitingNotice = async (telegram, telegramId, number) => {
  if (!telegram || !telegramId || !number) return;
  const key = _waitingKey(telegramId, number);
  const list = waitingNoticeMap.get(key);
  if (!list || list.length === 0) return;

  waitingNoticeMap.delete(key);
  await Promise.allSettled(
    list.map((msgId) => telegram.deleteMessage(String(telegramId), msgId).catch(() => {}))
  );
};

module.exports = {
  trackUserBotMessage,
  clearUserBotMessages,
  trackWaitingNotice,
  consumeWaitingNotice,
};
