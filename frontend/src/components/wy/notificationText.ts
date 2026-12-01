import type { IconName } from './icons';
import type { NotificationItem } from '@/lib/notifications';
import type { Language } from '@/lib/i18n/messages';
import { localeFor, timeAgo } from '@/lib/i18n/format';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function notificationInitials(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

export function notificationTime(value: string, t: Translate, language: Language) {
  const date = new Date(value);
  const time = date.getTime();
  if (Number.isNaN(time)) return '';
  const days = Math.round((Date.now() - time) / 86_400_000);
  if (days < 30) return timeAgo(t, date);
  return new Intl.DateTimeFormat(localeFor(language), { day: 'numeric', month: 'short' }).format(date);
}

export function describeNotification(
  item: NotificationItem,
  t: Translate,
): { icon: IconName; text: string } {
  const who = item.actor?.name ?? t('notifMenu.someone');
  const story = `“${item.story?.title ?? t('notifMenu.aStory')}”`;
  const extra =
    item.count > 1
      ? item.count - 1 === 1
        ? t('notifMenu.andOneMore')
        : t('notifMenu.andMore', { count: item.count - 1 })
      : '';
  const commented = item.count > 1 ? t('notifMenu.commentedPlural') : t('notifMenu.commented');
  const supported = item.count > 1 ? t('notifMenu.supportedPlural') : t('notifMenu.supported');

  switch (item.type) {
    case 'FOLLOW':
      return { icon: 'users', text: t('notifMenu.follow', { who }) };
    case 'COMMENT':
      return { icon: 'message', text: t('notifMenu.comment', { who, extra, verb: commented, story }) };
    case 'COMMENT_REPLY':
      return { icon: 'message', text: t('notifMenu.commentReply', { who, story }) };
    case 'COMPANIONSHIP':
      return {
        icon: 'heart',
        text:
          item.entityType === 'STORY'
            ? t('notifMenu.companionStory', { who, extra, verb: supported, story })
            : t('notifMenu.companion', { who, extra, verb: supported }),
      };
    case 'STORY_UPDATE':
      return { icon: 'book', text: t('notifMenu.storyUpdate', { who, story }) };
    case 'MODERATION':
      return { icon: 'shield', text: t('notifMenu.moderation') };
    case 'SYSTEM':
      return { icon: 'bell', text: t('notifMenu.system') };
    default:
      return { icon: 'bell', text: t('notifMenu.default') };
  }
}

export const IMPORTANT_NOTIFICATION_TYPES = new Set([
  'COMMENT',
  'COMMENT_REPLY',
  'STORY_UPDATE',
  'MODERATION',
]);
