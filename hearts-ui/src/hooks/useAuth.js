import { useState } from 'react';
import { disconnectSocket } from '../socket';

/**
 * Central auth state hook.
 */
export function useAuth() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('hearts_user');
    try {
      if (saved) return JSON.parse(saved);
      
      // Generate anonymous identity for new device
      const anonymousId = crypto.randomUUID().slice(0, 8);
      const anonymousUser = {
        id: crypto.randomUUID(),
        username: `guest_${anonymousId}`,
        displayName: `Guest ${anonymousId}`,
        isAnonymous: true
      };
      
      // Save it immediately so it persists
      localStorage.setItem('hearts_user', JSON.stringify(anonymousUser));
      return anonymousUser;
    } catch (e) {
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    const savedToken = localStorage.getItem('hearts_token');
    if (savedToken) return savedToken;
    // For anonymous users, we can use their ID as a temporary token 
    // or handle it via a specific anonymous login route.
    return user?.isAnonymous ? `anon_${user.id}` : null;
  });

  const login = (newToken, newUser) => {
    localStorage.setItem('hearts_token', newToken);
    localStorage.setItem('hearts_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const updateSession = (newToken, newUser) => {
    if (newToken) {
      localStorage.setItem('hearts_token', newToken);
      setToken(newToken);
    }
    if (newUser) {
      localStorage.setItem('hearts_user', JSON.stringify(newUser));
      setUser(newUser);
    }
  };

  const logout = () => {
    localStorage.removeItem('hearts_token');
    localStorage.removeItem('hearts_user');
    setToken(null);
    setUser(null);
    disconnectSocket();
  };

  const isAuthenticated = !!token && !!user;

  return {
    token,
    user,
    login,
    updateSession,
    logout,
    isAuthenticated
  };
}
