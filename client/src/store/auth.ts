import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User } from '../lib/database';
import { AuthService } from '../lib/auth';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  
  // Actions
  login: (email: string, pin: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
  checkAuth: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      login: async (email: string, pin: string) => {
        set({ isLoading: true, error: null });

        try {
          const auth = AuthService.getInstance();
          const result = await auth.login(email, pin);

          if (result.success && result.user) {
            set({
              user: result.user,
              isAuthenticated: true,
              isLoading: false,
              error: null
            });
            return true;
          } else {
            set({
              isAuthenticated: false,
              isLoading: false,
              error: result.error || 'Falha no login'
            });
            return false;
          }
        } catch (error) {
          set({
            isAuthenticated: false,
            isLoading: false,
            error: 'Erro interno do sistema'
          });
          return false;
        }
      },

      logout: async () => {
        const auth = AuthService.getInstance();
        await auth.logout();
        
        set({
          user: null,
          isAuthenticated: false,
          error: null
        });
      },

      clearError: () => {
        set({ error: null });
      },

      checkAuth: async () => {
        set({ isLoading: true });

        try {
          const auth = AuthService.getInstance();
          const user = await auth.getCurrentUser();

          if (user) {
            set({
              user,
              isAuthenticated: true,
              isLoading: false
            });
          } else {
            set({
              user: null,
              isAuthenticated: false,
              isLoading: false
            });
          }
        } catch (error) {
          set({
            user: null,
            isAuthenticated: false,
            isLoading: false,
            error: 'Erro ao verificar autenticação'
          });
        }
      },

      hasPermission: (permission: string) => {
        const { user } = get();
        if (!user) return false;
        if (user.role === 'admin') return true;
        return user.permissions.includes(permission) || user.permissions.includes('*');
      }
    }),
    {
      name: 'sgeos-auth-storage',
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated
      })
    }
  )
);
