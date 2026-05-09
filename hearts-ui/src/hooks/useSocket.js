import { useState, useEffect } from 'react';
import { getSocket, connectSocket } from '../socket';
import { useAuth } from './useAuth';

export function useSocket() {
  const { token, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState(getSocket());

  useEffect(() => {
    if (isAuthenticated && token) {
      const s = connectSocket(token);
      setSocket(s);

      const onConnect = () => setSocket(s);
      const onDisconnect = () => setSocket(null);

      s.on('connect', onConnect);
      s.on('disconnect', onDisconnect);

      if (s.connected) setSocket(s);

      return () => {
        s.off('connect', onConnect);
        s.off('disconnect', onDisconnect);
      };
    }
  }, [isAuthenticated, token]);

  return socket;
}
