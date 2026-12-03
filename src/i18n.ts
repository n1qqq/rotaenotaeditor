import en from './locales/en.json';
import zh from './locales/zh-CN.json';
export type Message = keyof typeof en;
export type Translate = (key: Message) => string;
export const translator =
  (locale: string): Translate =>
  (key) =>
    (locale === 'zh-CN' ? zh : en)[key];
