import { Icon } from './Icons.tsx';

export function Avatar({ name, large }: { name: string; large?: boolean }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? '') + (words.length > 1 ? words.at(-1)![0] : '')).toUpperCase();
  return <span className={large ? 'avatar large' : 'avatar'} aria-hidden="true">{initials || <Icon name="user" />}</span>;
}
