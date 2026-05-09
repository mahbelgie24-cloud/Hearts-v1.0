import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { connectSocket } from './socket';

import './index.css';
import './App.css';

import AuthPage from './pages/AuthPage';
import LobbyPage from './pages/LobbyPage';
import RoomPage from './pages/RoomPage';
import GamePage from './pages/GamePage';
import ResultsPage from './pages/ResultsPage';
import ProfilePage from './pages/ProfilePage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ProtectedRoute from './components/ProtectedRoute';

function AppContent() {
  const { isAuthenticated, user } = useAuth();
  const shouldShowAuth = !isAuthenticated || user?.isAnonymous;
  
  return (
    <Routes>
      <Route path="/" element={
        shouldShowAuth
          ? <AuthPage />
          : <Navigate to="/lobby" replace />
      } />
      <Route path="/lobby" element={
        <ProtectedRoute>{user?.requiresPasswordReset ? <Navigate to="/change-password" replace /> : <LobbyPage />}</ProtectedRoute>
      } />
      <Route path="/change-password" element={
        <ProtectedRoute><ChangePasswordPage /></ProtectedRoute>
      } />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/room/:id" element={
        <ProtectedRoute><RoomPage /></ProtectedRoute>
      } />
      <Route path="/game/:id" element={
        <ProtectedRoute><GamePage /></ProtectedRoute>
      } />
      <Route path="/results/:id" element={
        <ProtectedRoute><ResultsPage /></ProtectedRoute>
      } />
      <Route path="/profile/:username" element={<ProfilePage />} />
      {/* Catch-all redirect */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
