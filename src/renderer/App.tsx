import React from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppStateProvider } from './context/AppStateContext'
import MenuView from './views/MenuView'
import SettingsView from './views/SettingsView'

const App: React.FC = () => {
  return (
    <AppStateProvider>
      <HashRouter>
        <Routes>
          <Route path="/menu" element={<MenuView />} />
          <Route path="/settings" element={<SettingsView />} />
          <Route path="*" element={<Navigate to="/menu" replace />} />
        </Routes>
      </HashRouter>
    </AppStateProvider>
  )
}

export default App
