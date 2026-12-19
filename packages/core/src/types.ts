/** Роли пользователей. В MVP работают client и admin; moderator — заготовка. */
export type Role = 'client' | 'moderator' | 'admin';

/** Платформы входа. В MVP только telegram. */
export type IdentityProvider = 'telegram' | 'phone' | 'email' | 'vk' | 'apple' | 'google';

/** Где запущен клиент. */
export type PlatformKind = 'telegram' | 'vk' | 'native' | 'web';

/** Ответ /api/me. */
export interface MeResponse {
  userId: string;
  displayName: string | null;
  roles: Role[];
  isNewUser: boolean;
  env: string;
}
