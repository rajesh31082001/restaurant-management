import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ScanEntryPage } from '@/pages/ScanEntryPage';
import { TableOrderingPage } from '@/pages/TableOrderingPage';

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ScanEntryPage />} />
        <Route path="/t/:token" element={<TableOrderingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
