import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/nunito';
import '@fontsource-variable/fredoka';
import './index.css';
import App from './App';
import { AuthProvider } from '@/hooks/useAuth';
import { RewardFxProvider } from '@/components/game/RewardFx';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError } from '@/types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Own data only changes through the player's own actions, and every action refreshes the screen (see useKeyedMutation),
      // so there is no need to refetch on every page change. Calls that must stay fresh set their own staleTime.
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Don't hammer the backend for answers that are definitive (forbidden, not found, …).
      retry: (count, err) => !(err instanceof ApiError) && count < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
          <AuthProvider>
            <RewardFxProvider>
              <App />
            </RewardFxProvider>
          </AuthProvider>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
