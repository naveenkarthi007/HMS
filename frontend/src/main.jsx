import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast, { Toaster } from 'react-hot-toast';
import '@fontsource-variable/inter';
import './styles/index.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { PlatformViewProvider } from './context/PlatformViewContext';
import { getErrorMessage } from './api/client';
import LiveUpdates from './live/LiveUpdates';

// Older versions kept a session marker, the platform-view organisation and the sidebar state in
// localStorage. Nothing is stored in the browser any more; remove what those versions left behind.
try {
  ['hms.session', 'hms.viewOrg', 'hms.sidebar.collapsed'].forEach((key) => window.localStorage.removeItem(key));
} catch {
  /* storage unavailable (private mode / blocked): nothing to clean */
}

const isUnauthorized = (error) => error?.response?.status === 401;

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (isUnauthorized(error) || query.meta?.silent) return;
      toast.error(getErrorMessage(error), { id: `query-${query.queryHash}` });
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (isUnauthorized(error) || mutation.meta?.silent) return;
      toast.error(getErrorMessage(error));
    },
  }),
  // In-memory cache only (nothing is persisted). Data is re-fetched every time a screen mounts and
  // when the window regains focus or the network comes back, so stale data is never kept around.
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: 2 * 60 * 1000,
      refetchOnMount: true,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      // Retry network failures, timeouts and 5xx (with backoff); never 4xx such as 401/403/429.
      retry: (failureCount, error) => {
        const status = error?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: { retry: false },
  },
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter basename="/hostel">
      <QueryClientProvider client={queryClient}>
        <PlatformViewProvider>
          <AuthProvider>
            <LiveUpdates />
            <App />
            <Toaster
              position="top-center"
              containerStyle={{
                top: 24,
              }}
              toastOptions={{
                duration: 4000,
                className: '!rounded-xl !text-sm !shadow-soft-lg !font-medium',
                style: {
                  background: '#ffffff',
                  color: '#111827',
                  border: '1px solid #e5e7eb',
                  padding: '10px 18px',
                },
              }}
            />
          </AuthProvider>
        </PlatformViewProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </StrictMode>,
);
