import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface User {
  id: string;
  username: string | null;
  display_name: string;
  is_guest: boolean;
  avatar_seed: string;
  xp: number;
}

interface AuthState {
  access: string | null;
  refresh: string | null;
  user: User | null;
  set: (p: { access_token: string; refresh_token: string; user: User }) => void;
  clear: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      access: null,
      refresh: null,
      user: null,
      set: (p) => set({ access: p.access_token, refresh: p.refresh_token, user: p.user }),
      clear: () => set({ access: null, refresh: null, user: null }),
    }),
    { name: "shenanigans-auth" },
  ),
);
