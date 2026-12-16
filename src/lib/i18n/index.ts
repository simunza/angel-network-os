import en from "@/messages/en.json";

type Messages = typeof en;

type DotPaths<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends Record<string, unknown>
    ? DotPaths<T[K], `${Prefix}${K}.`>
    : `${Prefix}${K}`;
}[keyof T & string];

export type MessageKey = DotPaths<Messages>;

const dictionaries: Record<string, Messages> = {
  en,
};

export function t(
  key: MessageKey,
  params?: Record<string, string | number>,
  locale = "en"
): string {
  const dict = dictionaries[locale] ?? dictionaries.en;
  const parts = key.split(".");
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  if (typeof current !== "string") return key;
  if (!params) return current;
  return current.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`
  );
}
