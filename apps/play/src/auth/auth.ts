/** Everything the site does with Supabase logins goes through here. */

import type { Provider, SupabaseClient, User } from '@supabase/supabase-js';

import { accountCopy } from '../copy/account.js';
import { rememberPendingLink } from './redirect-error.js';

export type OAuthProvider = 'google' | 'discord';

export interface AuthUser {
  id: string;
  email: string | null;
  isAnonymous: boolean;
  createdAt?: string | null;
}

export interface AuthApi {
  currentUser(): Promise<AuthUser | null>;
  /** A real account with no login, so their games are saved. */
  continueAsGuest(): Promise<AuthUser>;
  ensureAnonymousSession(): Promise<AuthUser | null>;
  onChange(callback: (user: AuthUser | null) => void): () => void;
  signInWithEmail(email: string, password: string): Promise<void>;
  signUpWithEmail(email: string, password: string): Promise<void>;
  signInWithProvider(provider: OAuthProvider): Promise<void>;
  /** Keeps the same account, so all of their games stay. */
  linkEmail(email: string, password: string): Promise<{ pendingConfirmation: boolean }>;
  /** Keeps the same account, so all of their games stay. */
  linkWithProvider(provider: OAuthProvider): Promise<void>;
  resetPassword(email: string): Promise<void>;
  /** Signs them in to the account with that email, in place of the guest one. */
  verifyResetCode(email: string, code: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  signOut(): Promise<void>;
}

/** The page they were on, without the extra parts of the address. */
function appReturnUrl(): string {
  const { origin, pathname } = window.location;
  return origin + pathname;
}

function toAuthUser(user: User | null | undefined): AuthUser | null {
  return user
    ? {
        id: user.id,
        email: user.email ?? null,
        isAnonymous: user.is_anonymous ?? false,
        createdAt: user.created_at ?? null,
      }
    : null;
}

export function createAuth(client: SupabaseClient): AuthApi {
  return {
    async currentUser() {
      const { data } = await client.auth.getUser();
      return toAuthUser(data.user);
    },

    async continueAsGuest() {
      const { data, error } = await client.auth.signInAnonymously();
      if (error || !data.user) {
        throw new Error(error?.message ?? accountCopy.anonymousSignInFailedFallback);
      }
      return toAuthUser(data.user)!;
    },

    async ensureAnonymousSession() {
      const { data } = await client.auth.getUser();
      if (data.user) return toAuthUser(data.user);
      const { data: anon, error } = await client.auth.signInAnonymously();
      if (error) {
        // eslint-disable-next-line no-console -- best-effort diagnostic: the caller treats null as "no session" and the app runs signed out.
        console.warn(`anonymous sign-in unavailable: ${error.message}`);
        return null;
      }
      return toAuthUser(anon.user);
    },

    onChange(callback) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        callback(toAuthUser(session?.user));
      });
      return () => data.subscription.unsubscribe();
    },

    async signInWithEmail(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
    },

    async signUpWithEmail(email, password) {
      const { error } = await client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: appReturnUrl() },
      });
      if (error) throw new Error(error.message);
    },

    async signInWithProvider(provider) {
      const { error } = await client.auth.signInWithOAuth({
        provider: provider as Provider,
        options: { redirectTo: appReturnUrl() },
      });
      if (error) throw new Error(error.message);
    },

    async linkEmail(email, password) {
      const { data, error } = await client.auth.updateUser(
        { email, password },
        { emailRedirectTo: appReturnUrl() },
      );
      if (error) throw new Error(error.message);
      // They stay a guest until they click the link in the email.
      const user = data?.user;
      return {
        pendingConfirmation: !user || user.is_anonymous === true || Boolean(user.new_email),
      };
    },

    async linkWithProvider(provider) {
      // If that login already belongs to an account, we come back and sign in to it instead.
      rememberPendingLink(provider);
      const { error } = await client.auth.linkIdentity({
        provider: provider as Provider,
        options: { redirectTo: appReturnUrl() },
      });
      if (error) throw new Error(error.message);
    },

    async resetPassword(email) {
      // A code and not a link, so they can stay in this tab.
      const { error } = await client.auth.resetPasswordForEmail(email);
      if (error) throw new Error(error.message);
    },

    async verifyResetCode(email, code) {
      const { error } = await client.auth.verifyOtp({ email, token: code, type: 'recovery' });
      if (error) throw new Error(error.message);
    },

    async updatePassword(password) {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw new Error(error.message);
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },
  };
}
