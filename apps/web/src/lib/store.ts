// =============================================================================
// Zustand Store
// Minimal client state management
// =============================================================================

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AppState {
  // Theme
  colorScheme: 'light' | 'dark';
  toggleColorScheme: () => void;

  // Sidebar (mobile)
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  closeSidebar: () => void;

  // User session (cached for quick access)
  user: {
    id: string;
    email: string;
  } | null;
  tenant: {
    id: string;
    name: string;
    fb_connected: boolean;
  } | null;
  setUser: (user: AppState['user']) => void;
  setTenant: (tenant: AppState['tenant']) => void;
  clearSession: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      // Theme
      colorScheme: 'light',
      toggleColorScheme: () =>
        set((state) => ({
          colorScheme: state.colorScheme === 'light' ? 'dark' : 'light',
        })),

      // Sidebar
      sidebarOpen: false,
      toggleSidebar: () =>
        set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      closeSidebar: () => set({ sidebarOpen: false }),

      // Session
      user: null,
      tenant: null,
      setUser: (user) => set({ user }),
      setTenant: (tenant) => set({ tenant }),
      clearSession: () => set({ user: null, tenant: null }),
    }),
    {
      name: 'slotbot-app-storage',
      partialize: (state) => ({
        colorScheme: state.colorScheme,
      }),
    }
  )
);
