import { tokenCache as secureTokenCache } from "@clerk/expo/token-cache";
import type { TokenCache } from "@clerk/expo";
import { Platform } from "react-native";

const webTokenCache: TokenCache = {
  async getToken(key) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  async saveToken(key, token) {
    globalThis.localStorage?.setItem(key, token);
  },
  async clearToken(key) {
    globalThis.localStorage?.removeItem(key);
  },
};

/**
 * Native sessions are stored with Clerk's SecureStore cache (iOS Keychain / Android Keystore).
 * The official cache is absent on web, where the session lives in localStorage.
 */
export const tokenCache: TokenCache = Platform.OS === "web" || !secureTokenCache ? webTokenCache : secureTokenCache;
