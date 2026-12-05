// =============================================================================
// Facebook SDK Hook
// Loads and initializes Facebook JavaScript SDK for Pages integration
// =============================================================================

import { useEffect, useState, useCallback } from 'react';

declare global {
  interface Window {
    fbAsyncInit: () => void;
    FB: {
      init: (config: {
        appId: string;
        cookie?: boolean;
        xfbml?: boolean;
        version: string;
      }) => void;
      login: (
        callback: (response: FacebookLoginResponse) => void,
        options?: { scope: string; auth_type?: string }
      ) => void;
      logout: (callback?: () => void) => void;
      getLoginStatus: (callback: (response: FacebookLoginResponse) => void) => void;
      api: (
        path: string,
        method: 'get' | 'post' | 'delete',
        params: Record<string, unknown>,
        callback: (response: unknown) => void
      ) => void;
    };
  }
}

interface FacebookLoginResponse {
  status: 'connected' | 'not_authorized' | 'unknown';
  authResponse?: {
    accessToken: string;
    expiresIn: number;
    signedRequest: string;
    userID: string;
  };
}

interface FacebookPage {
  id: string;
  name: string;
  access_token: string;
  category: string;
}

interface UseFacebookSDKReturn {
  isLoaded: boolean;
  isLoading: boolean;
  error: string | null;
  login: () => Promise<{ accessToken: string; pages: FacebookPage[] }>;
}

const FB_APP_ID = process.env.NEXT_PUBLIC_FB_APP_ID;

export function useFacebookSDK(): UseFacebookSDKReturn {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load Facebook SDK
  useEffect(() => {
    if (!FB_APP_ID) {
      setError('Facebook App ID nie jest skonfigurowane');
      return;
    }

    // Already loaded
    if (window.FB) {
      setIsLoaded(true);
      return;
    }

    // SDK init callback
    window.fbAsyncInit = () => {
      window.FB.init({
        appId: FB_APP_ID,
        cookie: true,
        xfbml: false,
        version: 'v18.0',
      });
      setIsLoaded(true);
    };

    // Load SDK script
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/pl_PL/sdk.js';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => setError('Nie udało się załadować Facebook SDK');
    document.body.appendChild(script);

    return () => {
      // Cleanup not needed - SDK stays loaded
    };
  }, []);

  // Login and get pages
  const login = useCallback((): Promise<{ accessToken: string; pages: FacebookPage[] }> => {
    return new Promise((resolve, reject) => {
      if (!window.FB) {
        reject(new Error('Facebook SDK nie jest załadowane'));
        return;
      }

      setIsLoading(true);
      setError(null);

      // Request pages_messaging permission
      window.FB.login(
        (loginResponse) => {
          if (loginResponse.status !== 'connected' || !loginResponse.authResponse) {
            setIsLoading(false);
            setError('Logowanie zostało anulowane');
            reject(new Error('Logowanie anulowane'));
            return;
          }

          const accessToken = loginResponse.authResponse.accessToken;

          // Fetch user's pages
          window.FB.api(
            '/me/accounts',
            'get',
            {
              access_token: accessToken,
              fields: 'id,name,access_token,category',
            },
            (response: unknown) => {
              const pagesResponse = response as { data?: FacebookPage[]; error?: { message: string } };
              setIsLoading(false);

              if (pagesResponse.error) {
                setError(pagesResponse.error.message);
                reject(new Error(pagesResponse.error.message));
                return;
              }

              const pages = pagesResponse.data || [];

              if (pages.length === 0) {
                setError('Nie znaleziono żadnych stron. Upewnij się, że jesteś administratorem strony Facebook.');
                reject(new Error('Brak stron'));
                return;
              }

              resolve({ accessToken, pages });
            }
          );
        },
        {
          scope: 'pages_show_list,pages_manage_metadata,pages_messaging,page_utility_messaging',
        }
      );
    });
  }, []);

  return {
    isLoaded,
    isLoading,
    error,
    login,
  };
}
